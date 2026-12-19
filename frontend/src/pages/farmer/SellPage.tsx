import React, { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MoneySum, type SumLine } from '../../components/farm/MoneySum';
import { ChoiceTile } from '../../components/farm/Steps';
import { MarketRiskCard } from '../../components/ml/MarketRiskCard';
import { Button, CropFace, EmptyState, ErrorState, Icon, Listen, PageHeader, SkeletonCard, ToastBanner, buttonClass } from '../../components/ui';
import type { IconName } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { cropsApi, useLive, useMyCrops, type SellOption, type SellOptions } from '../../lib/crops';
import { GROUP_COSTS, PLACE_KIND } from '../../lib/cropWords';
import { placeName } from '../../lib/places';
import { l3, useWords, type L3, type Words } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { CropType } from '../../types/shelfzero';

export const ICON: Record<SellOption['kind'], IconName> = {
  mandi: 'scale', buyer: 'store', group: 'users', factory: 'factory', food_bank: 'heart', animal_feed: 'sprout',
};
const FILTERS: { id: string; label: L3; kinds: SellOption['kind'][] }[] = [
  { id: 'all', label: l3('All', 'सर्व', 'सभी'), kinds: [] },
  { id: 'mandi', label: l3('Mandis', 'बाजार समित्या', 'मंडियाँ'), kinds: ['mandi'] },
  { id: 'group', label: l3('Farmer companies', 'शेतकरी कंपन्या', 'किसान कंपनियाँ'), kinds: ['group'] },
  { id: 'buyer', label: l3('Direct buyers', 'थेट खरेदीदार', 'सीधे खरीदार'), kinds: ['buyer'] },
  { id: 'factory', label: l3('Factories', 'कारखाने', 'फैक्ट्रियाँ'), kinds: ['factory'] },
];
export const WHY: Record<string, L3> = {
  too_far: l3('Too far. It would spoil on the way.', 'खूप लांब. वाटेत खराब होईल.', 'बहुत दूर। रास्ते में खराब हो जाएगी।'),
  full: l3('Full now. No more space.', 'आता भरले आहे. जागा नाही.', 'अभी भरा है। जगह नहीं है।'),
  not_safe: l3('Not safe to sell as food.', 'खाण्यासाठी विकणे सुरक्षित नाही.', 'खाने के लिए बेचना सुरक्षित नहीं है।'),
};

function lines(t: Words, o: SellOption, qty: number): SumLine[] {
  const { w, weight, money } = t;
  return [
    { label: w(l3('{q} at {rate} a quintal', '{q}, {rate} प्रति क्विंटल', '{q}, {rate} प्रति क्विंटल'), { q: weight(qty), rate: money(o.rate_inr_q) }), inr: o.gross_inr },
    { label: o.how === 'group' ? w(l3('Truck: they come to you', 'ट्रक: ते तुमच्याकडे येतात', 'ट्रक: वे आपके पास आते हैं')) : w(l3('Truck, about', 'ट्रक, सुमारे', 'ट्रक, लगभग')), inr: o.truck_inr, minus: o.truck_inr > 0 },
    ...(o.loss_inr > 1 ? [{ label: w(l3('Loss on the way, about', 'वाटेतील नुकसान, सुमारे', 'रास्ते का नुकसान, लगभग')), inr: o.loss_inr, minus: true }] : []),
  ];
}

export const where = (t: Words, o: SellOption): string =>
  [t.w(PLACE_KIND[o.kind]), o.area, o.km ? t.w(l3('{km} away', '{km} दूर', '{km} दूर'), { km: t.km(o.km) }) : ''].filter(Boolean).join(' · ');

/** What happens after yes, in order. No surprises. */
function nextSteps(t: Words, o: SellOption): string[] {
  const { w } = t;
  const p = { name: o.name };
  if (o.how === 'group')
    return [
      w(l3('{name} gets your request and answers.', '{name} ला तुमची विनंती मिळते आणि ते उत्तर देतात.', '{name} को आपका अनुरोध मिलता है और वे जवाब देते हैं।'), p),
      w(l3('They come to pick up your crop.', 'ते पीक न्यायला येतात.', 'वे फसल लेने आते हैं।')),
      w(l3('They pay you after it is sold.', 'विक्री झाल्यावर ते तुम्हाला पैसे देतात.', 'बिकने के बाद वे आपको पैसे देते हैं।')),
    ];
  if (o.how === 'direct')
    return [
      w(l3('{name} keeps a place for your crop.', '{name} तुमच्या पिकासाठी जागा राखून ठेवते.', '{name} आपकी फसल के लिए जगह रखता है।'), p),
      w(l3('Your crop is picked up and taken there.', 'पीक उचलून तिथे नेले जाते.', 'फसल उठाकर वहाँ ले जाई जाती है।')),
      o.rate_inr_q > 0
        ? w(l3('They weigh it, and you are paid.', 'ते वजन करतात आणि तुम्हाला पैसे मिळतात.', 'वे तौलते हैं और आपको पैसे मिलते हैं।'))
        : w(l3('We show you when it has arrived.', 'पोहोचल्यावर आम्ही तुम्हाला दाखवतो.', 'पहुँचने पर हम आपको दिखाते हैं।')),
    ];
  return [
    w(l3('Next you book a truck to {name}.', 'पुढे तुम्ही {name} साठी ट्रक ठरवा.', 'आगे आप {name} के लिए ट्रक बुक करें।'), p),
    w(l3('Your crop is weighed and sold there at that day\'s price.', 'तिथे वजन होऊन त्या दिवसाच्या भावाने विक्री होते.', 'वहाँ तौलकर उस दिन के भाव पर बिकती है।')),
    w(l3('You are paid there.', 'तिथे तुम्हाला पैसे मिळतात.', 'वहीं आपको पैसे मिलते हैं।')),
  ];
}

/** Last look before anything is sent. */
export const Confirm: React.FC<{ d: SellOptions; o: SellOption; onBack: () => void }> = ({ d, o, onBack }) => {
  const t = useWords();
  const { w, cropWeight, money } = t;
  const navigate = useNavigate();
  const { refreshState } = useShelfZeroState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gift = o.rate_inr_q <= 0;
  const what = cropWeight(d.crop, d.qty_q);
  const title = gift
    ? w(l3('Give {what} to {name}?', '{what} {name} ला दान द्यायचे?', '{what} {name} को दान दें?'), { what, name: o.name })
    : w(l3('Sell {what} to {name}?', '{what} {name} ला विकायचे?', '{what} {name} को बेचें?'), { what, name: o.name });
  const steps = nextSteps(t, o);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      if (o.how === 'plan') {
        await shelfZeroApi.saveFarmerPlan(d.lot_id, { buyer_id: o.id, buyer_name: placeName('en', o.id, o.name), buyer_type: o.kind === 'mandi' ? 'mandi' : 'buyer', offer_inr_per_q: o.rate_inr_q, intent: 'sell_now' });
        await refreshState().catch(() => undefined);
        navigate(`/dispatch?lot=${d.lot_id}&buyer=${encodeURIComponent(o.id)}&intent=sell_now${o.truck_to ? `&to=${o.truck_to}` : ''}`);
        return;
      }
      if (o.how === 'group') await shelfZeroApi.createListing({ lot_id: d.lot_id, aggregator_id: o.id, expected_price_inr_q: o.rate_inr_q });
      else await shelfZeroApi.executeRescueOperation(d.lot_id, { tier: (o.tier ?? 3) as 2 | 3 | 4, target_id: o.id, quantity_q: d.qty_q, action: 'APPROVE' });
      await refreshState().catch(() => undefined);
      navigate(`/crop/${d.lot_id}`, {
        state: {
          done: o.how === 'group'
            ? w(l3('Sent to {name}. They will answer here.', '{name} ला पाठवले. ते इथे उत्तर देतील.', '{name} को भेज दिया। वे यहीं जवाब देंगे।'), { name: o.name })
            : w(l3('Done. {name} is keeping a place for your crop.', 'झाले. {name} ने पिकासाठी जागा राखली आहे.', 'हो गया। {name} ने फसल के लिए जगह रखी है।'), { name: o.name }),
        },
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : w(l3('It did not work. Please try again.', 'झाले नाही. पुन्हा प्रयत्न करा.', 'नहीं हुआ। फिर कोशिश करें।')));
      setBusy(false);
    }
  };

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <button type="button" onClick={onBack} className="-ml-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-2 text-sm font-semibold text-ink-muted hover:text-ink">
        <Icon name="arrow-left" className="h-5 w-5" />
        {w(l3('Choose someone else', 'दुसरे निवडा', 'किसी और को चुनें'))}
      </button>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="sz-display text-3xl sm:text-4xl">{title}</h1>
          <p className="mt-2 text-base text-ink-muted">{where(t, o)}</p>
        </div>
        <Listen compact text={`${title} ${gift ? '' : w(l3('About {inr} in your hand.', 'तुमच्या हातात सुमारे {inr}.', 'आपके हाथ में लगभग {inr}।'), { inr: money(o.net_inr) })} ${steps.join(' ')}`} />
      </div>
      {gift ? (
        <p className="rounded-md bg-soil-tint p-4 text-base">{w(l3('This is a gift. No money is paid, and you pay nothing.', 'हे दान आहे. पैसे मिळत नाहीत आणि तुम्हालाही काही द्यावे लागत नाही.', 'यह दान है। पैसे नहीं मिलते, और आपको भी कुछ नहीं देना है।'))}</p>
      ) : (
        <MoneySum lines={lines(t, o, d.qty_q)} total={o.net_inr} note={o.how === 'group' ? w(GROUP_COSTS) : o.kind === 'mandi' ? w(l3('The mandi price changes every day, so this is a guide.', 'बाजारभाव रोज बदलतो, म्हणून हा अंदाज आहे.', 'मंडी का भाव रोज़ बदलता है, इसलिए यह अंदाज़ा है।')) : undefined} />
      )}
      <section>
        <h2 className="mb-3 text-xl font-bold">{w(l3('What happens next', 'पुढे काय होईल', 'आगे क्या होगा'))}</h2>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={s} className="flex gap-3 text-base">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-moss-tint font-bold text-moss">{t.num(i + 1)}</span>
              <span className="pt-1">{s}</span>
            </li>
          ))}
        </ol>
      </section>
      {error && <ErrorState message={error} />}
      <Button variant="next" size="lg" fullWidth loading={busy} onClick={() => void send()}>
        {o.how === 'plan' ? w(l3('Yes, find a truck', 'हो, ट्रक शोधा', 'हाँ, ट्रक ढूँढें')) : gift ? w(l3('Yes, give it', 'हो, दान द्या', 'हाँ, दान दें')) : w(l3('Yes, sell to them', 'हो, त्यांना विका', 'हाँ, उन्हें बेचें'))}
      </Button>
      <p className="text-center text-base text-ink-muted">{w(l3('You can cancel until your crop is picked up.', 'पीक उचलेपर्यंत रद्द करता येते.', 'फसल उठने तक रद्द कर सकते हैं।'))}</p>
    </div>
  );
};

/** Keep it cold for some days and sell later: is it worth it? */
const WaitCard: React.FC<{ d: SellOptions; days: number; setDays: (n: number) => void }> = ({ d, days, setDays }) => {
  const { w, money, num } = useWords();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const x = d.wait;
  const mandi = d.options.find((o) => o.kind === 'mandi' && o.ok);
  if (!x || !mandi) return null;
  const better = x.ok && x.diff_inr > 0;
  const keep = async () => {
    setBusy(true);
    try {
      await shelfZeroApi.saveFarmerPlan(d.lot_id, { buyer_id: mandi.id, buyer_name: placeName('en', mandi.id, mandi.name), buyer_type: 'mandi', offer_inr_per_q: mandi.rate_inr_q, intent: 'store_then_sell', hold_days: days });
      navigate(`/storage?lot=${d.lot_id}&buyer=${encodeURIComponent(mandi.id)}&intent=store_then_sell&days=${days}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="sz-card p-4 sm:p-6">
      <h2 className="text-xl font-bold">{w(l3('What if I wait?', 'थांबलो तर?', 'रुकूँ तो?'))}</h2>
      <div className="mt-3 flex flex-wrap gap-2" role="group">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <button key={n} type="button" aria-pressed={n === days} onClick={() => setDays(n)} className={`min-h-[44px] min-w-[52px] rounded-full border px-3 text-base font-semibold ${n === days ? 'border-moss bg-moss text-on-moss' : 'border-border-strong bg-surface hover:bg-soil-tint'}`}>{num(n)}</button>
        ))}
        <span className="self-center text-base text-ink-muted">{w(l3('days in cold storage', 'दिवस शीतगृहात', 'दिन कोल्ड स्टोरेज में'))}</span>
      </div>
      <p className="mt-4 text-base">
        {!x.ok
          ? w(l3('Do not wait {n} days. Your crop would spoil before it is sold.', '{n} दिवस थांबू नका. विकण्याआधी पीक खराब होईल.', '{n} दिन मत रुकें। बिकने से पहले फसल खराब हो जाएगी।'), { n: num(days) })
          : better
            ? w(l3('You may get about {d} more at {m}, after paying {s} for storage.', 'शीतगृहाचे {s} देऊन {m} येथे सुमारे {d} जास्त मिळू शकतात.', 'स्टोरेज के {s} देकर {m} में लगभग {d} ज़्यादा मिल सकते हैं।'), { d: money(x.diff_inr), m: x.mandi, s: money(x.store_inr) })
            : w(l3('Waiting gives about {d} less at {m}. Storage costs {s}.', 'थांबल्यास {m} येथे सुमारे {d} कमी मिळतील. शीतगृहाचे {s} लागतील.', 'रुकने पर {m} में लगभग {d} कम मिलेंगे। स्टोरेज का ख़र्च {s} है।'), { d: money(Math.abs(x.diff_inr)), m: x.mandi, s: money(x.store_inr) })}
      </p>
      <p className="mt-1 text-sm text-ink-muted">{w(l3('This is our estimate. Prices can go up or down.', 'हा आमचा अंदाज आहे. भाव वर किंवा खाली जाऊ शकतो.', 'यह हमारा अंदाज़ा है। भाव ऊपर या नीचे जा सकता है।'))}</p>
      {x.ok && <Button className="mt-4" loading={busy} onClick={() => void keep()}>{w(l3('Keep it and find a cold room', 'ठेवा आणि शीतगृह शोधा', 'रखें और कोल्ड रूम ढूँढें'))}</Button>}
    </section>
  );
};

const Options: React.FC<{ lotId: string; pickCrop: boolean }> = ({ lotId, pickCrop }) => {
  const t = useWords();
  const { w, money, cropWeight, timeLeft, dayIn } = t;
  const [days, setDays] = useState(3);
  const [filter, setFilter] = useState('all');
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState<SellOption | null>(null);
  const load = useCallback(() => cropsApi.sellOptions(lotId, days), [lotId, days]);
  const { data: raw, failed, reload } = useLive(load);
  const d = useMemo<SellOptions | null>(() => {
    if (!raw) return null;
    const options = raw.options.map((o) => ({ ...o, name: placeName(t.lang, o.id, o.name) }));
    const mandi = options.find((o) => o.kind === 'mandi' && o.ok)?.name;
    return { ...raw, options, wait: raw.wait && { ...raw.wait, mandi: mandi ?? raw.wait.mandi } };
  }, [raw, t.lang]);

  const sale = useMemo(() => (d?.options ?? []).filter((o) => o.rate_inr_q > 0 && o.kind !== 'food_bank' && o.kind !== 'animal_feed'), [d]);
  const gifts = useMemo(() => (d?.options ?? []).filter((o) => o.kind === 'food_bank' || o.kind === 'animal_feed'), [d]);
  const kinds = FILTERS.find((f) => f.id === filter)?.kinds ?? [];
  const shown = sale.filter((o) => kinds.length === 0 || kinds.includes(o.kind));
  const best = shown.find((o) => o.ok);
  const rest = shown.filter((o) => o !== best);

  if (d && chosen) return <Confirm d={d} o={chosen} onBack={() => setChosen(null)} />;
  if (!d)
    return (
      <div className="sz-flow">
        {failed ? <EmptyState title={w(l3('Prices could not be loaded', 'भाव दिसू शकले नाहीत', 'भाव नहीं दिख सके'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} /> : <SkeletonCard />}
      </div>
    );

  const row = (o: SellOption) => (
    <ChoiceTile
      key={o.key}
      icon={ICON[o.kind]}
      title={o.name}
      disabled={!o.ok}
      note={o.ok ? where(t, o) : `${where(t, o)}. ${w(WHY[o.why ?? 'full'])}`}
      right={
        <span className="shrink-0 text-right">
          {o.rate_inr_q > 0 && <span className="block text-xl font-extrabold tabular-nums">{money(o.net_inr)}</span>}
          {o.rate_inr_q > 0 && <span className="block text-sm text-ink-muted">{w(l3('in hand', 'हातात', 'हाथ में'))}</span>}
        </span>
      }
      onClick={() => setChosen(o)}
    />
  );

  return (
    <div data-no-translate="true" className="sz-flow">
      <PageHeader
        backTo={pickCrop ? '/decisions' : `/crop/${lotId}`}
        backLabel={w(pickCrop ? l3('Another crop', 'दुसरे पीक', 'दूसरी फसल') : l3('Back', 'मागे', 'पीछे'))}
        title={w(l3('Who should buy your {what}?', '{what} कोणाला विकायचे?', '{what} किसे बेचें?'), { what: cropWeight(d.crop, d.qty_q) })}
        subtitle={w(l3('Stays fresh for {left}. Money shown is what reaches your hand.', '{left} ताजे राहील. दाखवलेले पैसे म्हणजे हातात येणारी रक्कम.', '{left} ताज़ा रहेगी। दिखाए गए पैसे वही हैं जो हाथ में आएँगे।'), { left: timeLeft(d.hours_left) })}
      />
      {d.qty_q <= 0.05 ? (
        <EmptyState title={w(l3('All of this crop is already promised or sold', 'हे सर्व पीक आधीच दिले किंवा विकले आहे', 'यह पूरी फसल पहले ही दी या बेची जा चुकी है'))} action={<Link to={`/crop/${lotId}`} className={buttonClass({ variant: 'primary' })}>{w(l3('See where it is', 'पीक कुठे आहे ते पहा', 'देखें फसल कहाँ है'))}</Link>} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group">
            {FILTERS.filter((f) => f.id === 'all' || sale.some((o) => f.kinds.includes(o.kind))).map((f) => (
              <button key={f.id} type="button" aria-pressed={f.id === filter} onClick={() => { setFilter(f.id); setAll(false); }} className={`min-h-[44px] rounded-full border px-4 text-base font-semibold ${f.id === filter ? 'border-moss bg-moss text-on-moss' : 'border-border-strong bg-surface hover:bg-soil-tint'}`}>{w(f.label)}</button>
            ))}
          </div>

          {best && (
            <section className="sz-card border-2 !border-moss p-4 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-bold text-moss">{w(l3('Most money in your hand', 'हातात सर्वात जास्त पैसे', 'हाथ में सबसे ज़्यादा पैसे'))}</p>
                  <h2 className="mt-0.5 text-2xl font-bold leading-snug">{best.name}</h2>
                  <p className="text-base text-ink-muted">{where(t, best)}</p>
                </div>
                <Listen compact text={w(l3('{name} gives you the most: about {inr} in your hand.', '{name} सर्वात जास्त देते: हातात सुमारे {inr}.', '{name} सबसे ज़्यादा देता है: हाथ में लगभग {inr}।'), { name: best.name, inr: money(best.net_inr) })} />
              </div>
              <MoneySum className="mt-4" lines={lines(t, best, d.qty_q)} total={best.net_inr} note={best.how === 'group' ? w(GROUP_COSTS) : undefined} />
              <Button className="mt-4" variant="next" size="lg" fullWidth onClick={() => setChosen(best)}>
                {w(l3('Choose {name}', '{name} निवडा', '{name} चुनें'), { name: best.name })}
              </Button>
            </section>
          )}
          {!best && <ToastBanner tone="warn" message={w(l3('Nobody here can take this crop right now. See the options below.', 'सध्या इथे कोणीही हे पीक घेऊ शकत नाही. खालील पर्याय पहा.', 'अभी यहाँ कोई यह फसल नहीं ले सकता। नीचे के विकल्प देखें।'))} />}

          {rest.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">{w(l3('Other choices', 'इतर पर्याय', 'दूसरे विकल्प'))}</h2>
              <div className="space-y-2.5">{(all ? rest : rest.slice(0, 4)).map(row)}</div>
              {!all && rest.length > 4 && <Button className="mt-3" fullWidth onClick={() => setAll(true)}>{w(l3('Show {n} more', 'आणखी {n} दाखवा', '{n} और दिखाएँ'), { n: t.num(rest.length - 4) })}</Button>}
            </section>
          )}
          {d.price_old && d.price_date && sale.some((o) => o.kind === 'mandi') && (
            <p className="flex items-start gap-2 text-base text-ink-muted">
              <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0" />
              {w(l3('Mandi prices are from {day}. Ask for today\'s price before you send your crop.', 'बाजारभाव {day} चे आहेत. पीक पाठवण्याआधी आजचा भाव विचारा.', 'मंडी के भाव {day} के हैं। फसल भेजने से पहले आज का भाव पूछ लें।'), { day: dayIn(d.price_date) })}
            </p>
          )}

          <WaitCard d={d} days={days} setDays={setDays} />

          {gifts.length > 0 && (
            <section>
              <h2 className="text-xl font-bold">{w(l3('Cannot sell it? Do not let it go to waste', 'विकता येत नाही? वाया जाऊ देऊ नका', 'बेच नहीं सकते? बर्बाद न होने दें'))}</h2>
              <div className="mt-3 space-y-2.5">{gifts.map(row)}</div>
            </section>
          )}

          <details className="sz-card group p-4 sm:px-6">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-lg font-bold">
              {w(l3('Will the price go up or down?', 'भाव वाढेल की कमी होईल?', 'भाव बढ़ेगा या घटेगा?'))}
              <Icon name="chevron-down" className="h-5 w-5 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-3"><MarketRiskCard crop={d.crop as CropType} /></div>
          </details>
          <Link to="/together" className="sz-card flex items-center gap-4 p-4 hover:border-border-strong sm:px-6">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-soil-tint text-soil"><Icon name="users" className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-bold">{w(l3('Sell together', 'एकत्र विका', 'मिलकर बेचें'))}</span>
              <span className="block text-base text-ink-muted">{w(l3('Join other farmers and get one fair price', 'इतर शेतकऱ्यांसोबत एकच योग्य भाव मिळवा', 'दूसरे किसानों के साथ एक सही भाव पाएँ'))}</span>
            </span>
            <Icon name="chevron-right" className="h-5 w-5 text-ink-muted" />
          </Link>
        </>
      )}
    </div>
  );
};

/** Sell my crop: pick the crop (if there are several), see who pays most, check, done. */
export const SellPage: React.FC = () => {
  const { w, cropWeight, timeLeft } = useWords();
  const [params, setParams] = useSearchParams();
  const { data, loading } = useMyCrops();
  const lot = params.get('lot');
  const open = (data ?? []).filter((c) => c.undecided_q > 0.05);

  if (lot) return <Options key={lot} lotId={lot} pickCrop={false} />;
  if (open.length === 1) return <Options key={open[0].lot_id} lotId={open[0].lot_id} pickCrop={false} />;
  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader title={w(l3('Which crop do you want to sell?', 'कोणते पीक विकायचे आहे?', 'कौन सी फसल बेचनी है?'))} />
      {loading && !data ? (
        <SkeletonCard />
      ) : open.length === 0 ? (
        <EmptyState
          title={w(l3('You have no crop to sell right now', 'सध्या विकायला पीक नाही', 'अभी बेचने के लिए फसल नहीं है'))}
          description={w(l3('Add your harvest first. Then we show who pays the most.', 'आधी तुमचे पीक जोडा. मग जास्त पैसे कोण देतो ते दाखवू.', 'पहले अपनी फसल जोड़ें। फिर हम दिखाएँगे कौन ज़्यादा देता है।'))}
          action={<Link to="/add" className={buttonClass({ variant: 'next', size: 'lg' })}>{w(l3('Add a harvest', 'नवीन पीक जोडा', 'नई फसल जोड़ें'))}</Link>}
        />
      ) : (
        <div className="space-y-3">
          {open.map((c) => (
            <ChoiceTile
              key={c.lot_id}
              title={cropWeight(c.crop, c.undecided_q)}
              note={w(l3('Stays fresh for {left}', '{left} ताजे राहील', '{left} ताज़ा रहेगी'), { left: timeLeft(c.hours_left) })}
              art={<CropFace crop={c.crop} className="h-14 w-14 shrink-0" />}
              right={<Icon name="chevron-right" className="h-6 w-6 shrink-0 text-ink-muted" />}
              onClick={() => setParams({ lot: c.lot_id })}
            />
          ))}
        </div>
      )}
    </div>
  );
};
