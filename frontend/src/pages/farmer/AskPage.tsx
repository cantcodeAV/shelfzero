import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChoiceTile } from '../../components/farm/Steps';
import { Button, EmptyState, Icon, Listen, PageHeader, SkeletonCard, ToastBanner, buttonClass } from '../../components/ui';
import type { IconName } from '../../components/ui';
import { cropsApi, useMyCrops, type CropView } from '../../lib/crops';
import { placeName } from '../../lib/places';
import { l3, useWords, type L3, type Words } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { CropType } from '../../types/shelfzero';

const QUESTIONS: { id: string; icon: IconName; text: L3 }[] = [
  { id: 'attention_first', icon: 'clock', text: l3('Which crop should I sell first?', 'कोणते पीक आधी विकू?', 'कौन सी फसल पहले बेचूँ?') },
  { id: 'suitable_buyer', icon: 'store', text: l3('Who pays the most?', 'जास्त पैसे कोण देतो?', 'सबसे ज़्यादा कौन देता है?') },
  { id: 'sell_or_store', icon: 'scale', text: l3('Sell today or keep it?', 'आज विकू की ठेवू?', 'आज बेचूँ या रखूँ?') },
  { id: 'share_vehicle', icon: 'truck', text: l3('Is there a truck I can share?', 'वाटून घ्यायला ट्रक आहे का?', 'क्या साझा ट्रक है?') },
  { id: 'compatible_storage', icon: 'warehouse', text: l3('Where can I keep it cold?', 'थंड कुठे ठेवू?', 'ठंडा कहाँ रखूँ?') },
  { id: 'surplus_recovery', icon: 'heart', text: l3('It is about to spoil. What now?', 'पीक खराब होणार. काय करू?', 'फसल खराब होने वाली है। क्या करूँ?') },
  { id: 'highway_closure', icon: 'route', text: l3('What if the road is closed?', 'रस्ता बंद असेल तर?', 'रास्ता बंद हो तो?') },
];

interface Answer {
  text: string;
  go?: { to: string; label: string };
  raw?: Record<string, any>;
}

/** Answers in plain words, worked out from the same numbers the other pages show. */
async function answer(t: Words, type: string, c: CropView | null, crops: CropView[]): Promise<Answer> {
  const { w, money, cropWeight, timeLeft, dayTime, num } = t;
  const nothing: Answer = { text: w(l3('You have no crop waiting. Add your harvest first.', 'सध्या पीक नाही. आधी तुमचे पीक जोडा.', 'अभी कोई फसल नहीं है। पहले अपनी फसल जोड़ें।')), go: { to: '/add', label: w(l3('Add a harvest', 'नवीन पीक जोडा', 'नई फसल जोड़ें')) } };
  if (type === 'unsupported_query')
    return { text: w(l3('I do not know this one. Tap a question below, or call your farmer company.', 'याचे उत्तर माझ्याकडे नाही. खालील प्रश्न निवडा किंवा शेतकरी कंपनीला फोन करा.', 'इसका जवाब मेरे पास नहीं है। नीचे का सवाल चुनें या किसान कंपनी को फ़ोन करें।')) };
  if (!c) return nothing;
  const what = cropWeight(c.crop, c.undecided_q);
  if (type === 'attention_first') {
    const first = [...crops].sort((a, b) => a.hours_left - b.hours_left)[0];
    return {
      text: w(l3('Sell your {what} first. It stays fresh for {left}.', 'तुमचे {what} आधी विका. ते {left} ताजे राहील.', 'अपनी {what} पहले बेचें। वह {left} ताज़ा रहेगी।'), { what: cropWeight(first.crop, first.undecided_q), left: timeLeft(first.hours_left) }),
      go: { to: `${first.risk === 'RED' ? '/rescue' : '/decisions'}?lot=${first.lot_id}`, label: w(l3('Sell this crop', 'हे पीक विका', 'यह फसल बेचें')) },
    };
  }
  if (type === 'share_vehicle') {
    const trips = (await shelfZeroApi.getSharedTrips(undefined, c.crop as CropType)).filter((x) => x.free_q >= c.undecided_q && x.compatibility !== 'Not recommended').sort((a, b) => a.price_inr_per_q - b.price_inr_per_q);
    const x = trips[0];
    const go = { to: `/dispatch?lot=${c.lot_id}`, label: w(l3('See trucks', 'ट्रक पहा', 'ट्रक देखें')) };
    return x
      ? { go, text: w(l3('Yes. {n} trucks have space for your {what}. The cheapest goes to {place}, leaves {when}, and costs {inr}.', 'हो. {n} ट्रकमध्ये {what} साठी जागा आहे. सर्वात स्वस्त ट्रक {place} ला जातो. वेळ: {when}. भाडे {inr}.', 'हाँ। {n} ट्रकों में {what} के लिए जगह है। सबसे सस्ता {place} जाता है। समय: {when}। भाड़ा {inr}।'), { n: num(trips.length), what, place: placeName(t.lang, x.destination_id, x.destination_id), when: dayTime(x.departure_ts), inr: money(x.price_inr_per_q * c.undecided_q) }) }
      : { go, text: w(l3('No shared truck has space for your {what} now. You can hire a full truck.', '{what} साठी सध्या सामायिक ट्रकमध्ये जागा नाही. पूर्ण ट्रक ठरवू शकता.', '{what} के लिए अभी साझा ट्रक में जगह नहीं है। पूरा ट्रक ले सकते हैं।'), { what }) };
  }
  if (type === 'compatible_storage') {
    const rooms = (await shelfZeroApi.getStorageOptions(c.crop as CropType, c.undecided_q, 3, c.lot_id)).filter((o) => o.compatible !== false && o.free_q >= c.undecided_q);
    const o = rooms.find((r) => r.recommended) ?? rooms[0];
    return o
      ? { go: { to: `/storage?lot=${c.lot_id}&days=3`, label: w(l3('Ask for a place', 'जागा मागा', 'जगह माँगें')) }, text: w(l3('{name} is good for your {what}. It is {km} away. 3 days cost {inr}.', '{what} साठी {name} चांगले आहे. अंतर {km}. ३ दिवसांचे {inr}.', '{what} के लिए {name} अच्छा है। दूरी {km}। 3 दिन के {inr}।'), { name: o.hub_name, what, km: t.km(o.distance_km), inr: money(o.total_batch_price) }) }
      : { go: { to: `/decisions?lot=${c.lot_id}`, label: w(l3('Sell my crop', 'पीक विका', 'फसल बेचें')) }, text: w(l3('No cold room can take your {what} now. It is better to sell it soon.', 'सध्या कोणतेही शीतगृह {what} घेऊ शकत नाही. लवकर विकणे चांगले.', 'अभी कोई कोल्ड रूम {what} नहीं ले सकता। जल्दी बेचना बेहतर है।'), { what }) };
  }
  const d = await cropsApi.sellOptions(c.lot_id, 3);
  const sale = d.options.filter((o) => o.ok && o.rate_inr_q > 0);
  const best = sale[0];
  const sell = { to: `/decisions?lot=${c.lot_id}`, label: w(l3('See all choices', 'सर्व पर्याय पहा', 'सारे विकल्प देखें')) };
  if (type === 'sell_or_store' && d.wait) {
    if (!d.wait.ok) return { go: sell, text: w(l3('Sell today. Your {what} would spoil if you keep it 3 days.', 'आजच विका. ३ दिवस ठेवल्यास {what} खराब होईल.', 'आज ही बेचें। 3 दिन रखने पर {what} खराब हो जाएगी।'), { what }) };
    return d.wait.diff_inr > 0
      ? { go: { to: `/storage?lot=${c.lot_id}&days=3`, label: w(l3('Find a cold room', 'शीतगृह शोधा', 'कोल्ड रूम ढूँढें')) }, text: w(l3('Keeping it cold for 3 days may give you about {inr} more. Prices can change.', '३ दिवस थंड ठेवल्यास सुमारे {inr} जास्त मिळू शकतात. भाव बदलू शकतो.', '3 दिन ठंडा रखने पर लगभग {inr} ज़्यादा मिल सकते हैं। भाव बदल सकता है।'), { inr: money(d.wait.diff_inr) }) }
      : { go: sell, text: w(l3('Sell today. Keeping it 3 days gives about {inr} less.', 'आजच विका. ३ दिवस ठेवल्यास सुमारे {inr} कमी मिळतील.', 'आज ही बेचें। 3 दिन रखने पर लगभग {inr} कम मिलेंगे।'), { inr: money(Math.abs(d.wait.diff_inr)) }) };
  }
  if (type === 'surplus_recovery' || type === 'highway_closure') {
    const near = d.options.filter((o) => o.ok && o.how === 'direct').sort((a, b) => (type === 'highway_closure' ? (a.km ?? 999) - (b.km ?? 999) : b.net_inr - a.net_inr))[0];
    const go = { to: `/rescue?lot=${c.lot_id}`, label: w(l3('See places near me', 'जवळच्या जागा पहा', 'पास की जगहें देखें')) };
    if (near)
      return near.rate_inr_q > 0
        ? { go, text: w(l3('{name}, {km} away, can take your {what}. About {inr} in your hand.', '{name}, {km} दूर, {what} घेऊ शकते. हातात सुमारे {inr}.', '{name}, {km} दूर, {what} ले सकता है। हाथ में लगभग {inr}।'), { name: near.name, km: t.km(near.km ?? 0), what, inr: money(near.net_inr) }) }
        : { go, text: w(l3('{name}, {km} away, can take your {what} as a gift, so it is not wasted.', '{name}, {km} दूर, {what} दान म्हणून घेऊ शकते. वाया जाणार नाही.', '{name}, {km} दूर, {what} दान में ले सकता है। बर्बाद नहीं होगी।'), { name: near.name, km: t.km(near.km ?? 0), what }) };
  }
  return best
    ? { go: sell, text: w(l3('{name} gives you the most for your {what}: about {inr} in your hand.', '{what} साठी {name} सर्वात जास्त देते: हातात सुमारे {inr}.', '{what} के लिए {name} सबसे ज़्यादा देता है: हाथ में लगभग {inr}।'), { name: placeName(t.lang, best.id, best.name), what, inr: money(best.net_inr) }) }
    : { go: { to: `/rescue?lot=${c.lot_id}`, label: w(l3('Save this crop', 'हे पीक वाचवा', 'यह फसल बचाएँ')) }, text: w(l3('Nobody can buy your {what} in time. Save it another way.', '{what} वेळेत कोणी विकत घेऊ शकत नाही. दुसऱ्या मार्गाने वाचवा.', '{what} समय पर कोई नहीं खरीद सकता। दूसरे तरीके से बचाएँ।'), { what }) };
}

/** Tap a question, hear a plain answer, go straight to the page that does it. */
export const AskPage: React.FC = () => {
  const t = useWords();
  const { w, cropWeight } = t;
  const { data: all, loading, failed, reload } = useMyCrops();
  const crops = (all ?? []).filter((c) => c.undecided_q > 0.05);
  const [lot, setLot] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [got, setGot] = useState<(Answer & { question: string }) | null>(null);
  const [error, setError] = useState(false);
  const crop = crops.find((c) => c.lot_id === lot) ?? crops[0] ?? null;

  const ask = async (id: string | null, question: string) => {
    setBusy(id ?? 'typed');
    setError(false);
    setGot(null);
    try {
      const raw = await shelfZeroApi.queryAiAdvisor({ question, question_type: id ?? undefined, lot_id: crop?.lot_id });
      const a = await answer(t, id ?? String(raw.question_type ?? 'unsupported_query'), crop, crops);
      setGot({ ...a, raw, question });
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  };

  if (!all)
    return (
      <div className="sz-flow !max-w-2xl">
        {failed && !loading ? <EmptyState title={w(l3('This page could not be loaded', 'हे पान उघडले नाही', 'यह पेज नहीं खुला'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} /> : <SkeletonCard />}
      </div>
    );

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader title={w(l3('Ask for advice', 'सल्ला विचारा', 'सलाह पूछें'))} subtitle={w(l3('Tap a question. Nothing is sold or booked here.', 'प्रश्न निवडा. इथे काहीही विकले किंवा ठरवले जात नाही.', 'सवाल चुनें। यहाँ कुछ बिकता या बुक नहीं होता।'))} />
      {crops.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={w(l3('Which crop?', 'कोणते पीक?', 'कौन सी फसल?'))}>
          {crops.map((c) => (
            <button key={c.lot_id} type="button" aria-pressed={c === crop} onClick={() => { setLot(c.lot_id); setGot(null); }} className={`min-h-[48px] rounded-full border px-4 text-base font-semibold ${c === crop ? 'border-moss bg-moss text-on-moss' : 'border-border-strong bg-surface hover:bg-soil-tint'}`}>{cropWeight(c.crop, c.undecided_q)}</button>
          ))}
        </div>
      )}
      <div aria-live="polite">
        {busy && <SkeletonCard />}
        {error && <ToastBanner tone="warn" message={w(l3('No answer came. Please ask again.', 'उत्तर आले नाही. पुन्हा विचारा.', 'जवाब नहीं आया। फिर पूछें।'))} />}
        {got && (
          <section className="sz-card border-2 !border-moss p-4 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-base text-ink-muted">{got.question}</p>
                <p className="mt-1 text-xl font-bold leading-snug">{got.text}</p>
              </div>
              <Listen compact text={got.text} />
            </div>
            {got.go && (
              <Link to={got.go.to} className={`mt-4 ${buttonClass({ variant: 'next', size: 'lg', fullWidth: true })}`}>
                {got.go.label}
                <Icon name="arrow-right" className="h-5 w-5" />
              </Link>
            )}
            <p className="mt-3 text-sm text-ink-muted">{w(l3('This is our estimate, not a promise.', 'हा आमचा अंदाज आहे, हमी नाही.', 'यह हमारा अंदाज़ा है, वादा नहीं।'))}</p>
          </section>
        )}
      </div>
      <div className="space-y-2.5">
        {QUESTIONS.map((q) => (
          <ChoiceTile key={q.id} icon={q.icon} title={w(q.text)} disabled={busy !== null} right={<Icon name="chevron-right" className="h-6 w-6 shrink-0 text-ink-muted" />} onClick={() => void ask(q.id, w(q.text))} />
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) void ask(null, typed.trim()); }} className="sz-card p-4 sm:p-6">
        <label className="block text-base font-semibold">
          {w(l3('Or type your question', 'किंवा प्रश्न लिहा', 'या सवाल लिखें'))}
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={200} className="mt-1.5 min-h-[52px] w-full rounded-md border border-border-strong bg-surface px-3 text-base font-normal" />
        </label>
        <Button type="submit" className="mt-3" variant="primary" disabled={!typed.trim() || busy !== null}>{w(l3('Ask', 'विचारा', 'पूछें'))}</Button>
      </form>
      <Link to="/advisor?full=1" className="inline-flex min-h-[44px] items-center text-base font-semibold text-ink-muted underline underline-offset-4 hover:text-ink">{w(l3('See answers with all the proof', 'सर्व पुराव्यांसह उत्तरे पहा', 'सारे सबूत के साथ जवाब देखें'))}</Link>
    </div>
  );
};
