import React, { useCallback, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MoneySum } from '../../components/farm/MoneySum';
import { PickCrop } from '../../components/farm/PickCrop';
import { Button, ConfirmationDialog, EmptyState, Icon, Listen, PageHeader, SkeletonCard, ToastBanner, buttonClass } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { useLive, type CropView } from '../../lib/crops';
import { KEEP } from '../../lib/cropWords';
import { l3, useWords, type L3 } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { CropType, StorageOptionView } from '../../types/shelfzero';

const DAYS = [2, 3, 5, 7, 15, 30];

/** Why this room is not good for this crop, in plain words. */
function whyNot(o: StorageOptionView, crop: string, qty: number): L3 | null {
  if (o.compatible === false) {
    const raw = (o.incompatibility_reason ?? '').toLowerCase();
    if (raw.includes('chilling')) return l3('Too cold for {crop}. It would get damaged.', 'या पिकासाठी खूप थंड. पीक खराब होईल.', '{crop} के लिए बहुत ठंडा। फसल खराब हो जाएगी।');
    if (raw.includes('humid')) return l3('Too damp for {crop}. It would rot.', 'या पिकासाठी खूप दमट. पीक सडेल.', '{crop} के लिए बहुत नमी। फसल सड़ जाएगी।');
    return crop === 'onion'
      ? l3('Other crops are inside. The onion smell would harm them.', 'आत दुसरी पिके आहेत. कांद्याच्या वासाने ती खराब होतील.', 'अंदर दूसरी फसलें हैं। प्याज की गंध से वे खराब होंगी।')
      : l3('The crop inside would harm yours.', 'आतील पिकामुळे तुमचे पीक खराब होईल.', 'अंदर रखी फसल से आपकी फसल खराब होगी।');
  }
  if (o.free_q < qty) return l3('Not enough space now.', 'सध्या पुरेशी जागा नाही.', 'अभी जगह कम है।');
  return null;
}

const Rooms: React.FC<{ c: CropView }> = ({ c }) => {
  const { w, money, num, weight, km, crop, cropWeight, timeLeft } = useWords();
  const { refreshState } = useShelfZeroState();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = Math.round(Number(params.get('days')));
  const [days, setDays] = useState(asked >= 1 && asked <= 30 ? asked : 3);
  const [picked, setPicked] = useState<StorageOptionView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qty = c.undecided_q;

  const load = useCallback(() => shelfZeroApi.getStorageOptions(c.crop as CropType, qty, days, c.lot_id), [c.crop, c.lot_id, qty, days]);
  const { data, failed, reload } = useLive(load);
  const rooms = data ?? [];
  const good = rooms.filter((o) => !whyNot(o, c.crop, qty));
  const best = good.find((o) => o.recommended) ?? good[0];
  const others = good.filter((o) => o !== best);
  const bad = rooms.filter((o) => whyNot(o, c.crop, qty));

  const book = async () => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      await shelfZeroApi.createFarmerStorageBooking({ lot_id: c.lot_id, provider_id: picked.chamber_id, duration_days: days });
      await refreshState().catch(() => undefined);
      navigate(`/crop/${c.lot_id}`, {
        state: { done: w(l3('You asked {name} for a place. Wait for their yes before you take your crop there.', 'तुम्ही {name} कडे जागा मागितली. त्यांचा होकार आल्यावरच पीक न्या.', 'आपने {name} से जगह माँगी। उनकी हाँ आने पर ही फसल ले जाएँ।'), { name: picked.hub_name }) },
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : w(l3('It did not work. Please try again.', 'झाले नाही. पुन्हा प्रयत्न करा.', 'नहीं हुआ। फिर कोशिश करें।')));
      setBusy(false);
    }
  };

  const facts = (o: StorageOptionView) => (
    <p className="mt-1 text-base text-ink-muted">
      {[w(KEEP[o.storage_tier]), o.block, w(l3('{km} away', '{km} दूर', '{km} दूर'), { km: km(o.distance_km) }), `${num(Math.round(o.temp_c))}°C`].filter(Boolean).join(' · ')}
    </p>
  );
  const row = (o: StorageOptionView) => {
    const why = whyNot(o, c.crop, qty);
    return (
      <li key={o.chamber_id} className={`sz-card flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6 ${why ? 'opacity-75' : ''}`}>
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="text-lg font-bold leading-snug">{o.hub_name}</h3>
          {facts(o)}
          {why && <p className="mt-1 text-base font-semibold text-brick">{w(why, { crop: crop(c.crop) })}</p>}
        </div>
        <div className="flex items-center gap-4">
          <p className="text-xl font-extrabold tabular-nums">{money(o.total_batch_price)}</p>
          {!why && <Button variant="primary" onClick={() => { setError(null); setPicked(o); }}>{w(l3('Choose', 'निवडा', 'चुनें'))}</Button>}
        </div>
      </li>
    );
  };

  return (
    <div data-no-translate="true" className="sz-flow">
      <PageHeader
        backTo={`/crop/${c.lot_id}`}
        backLabel={w(l3('Back', 'मागे', 'पीछे'))}
        title={w(l3('Keep your crop cold', 'पीक थंड ठेवा', 'फसल ठंडी रखें'))}
        subtitle={w(l3('{what}. Outside a cold room it stays fresh for {left}.', '{what}. शीतगृहाबाहेर {left} ताजे राहील.', '{what}। कोल्ड रूम के बाहर {left} ताज़ा रहेगी।'), { what: cropWeight(c.crop, qty), left: timeLeft(c.hours_left) })}
      />

      <section className="sz-card p-4 sm:p-6">
        <h2 className="text-xl font-bold">{w(l3('For how many days?', 'किती दिवसांसाठी?', 'कितने दिन के लिए?'))}</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group">
          {[...new Set([...DAYS, days])].sort((a, b) => a - b).map((n) => (
            <button key={n} type="button" aria-pressed={n === days} onClick={() => setDays(n)} className={`min-h-[48px] min-w-[56px] rounded-full border px-3 text-base font-semibold ${n === days ? 'border-moss bg-moss text-on-moss' : 'border-border-strong bg-surface hover:bg-soil-tint'}`}>{num(n)}</button>
          ))}
          <button type="button" aria-label={w(l3('One day less', 'एक दिवस कमी', 'एक दिन कम'))} disabled={days <= 1} onClick={() => setDays(days - 1)} className="ml-1 flex h-12 w-12 items-center justify-center rounded-full border border-border-strong disabled:opacity-40"><Icon name="minus" className="h-5 w-5" /></button>
          <button type="button" aria-label={w(l3('One day more', 'एक दिवस जास्त', 'एक दिन ज़्यादा'))} disabled={days >= 30} onClick={() => setDays(days + 1)} className="flex h-12 w-12 items-center justify-center rounded-full border border-border-strong disabled:opacity-40"><Icon name="plus" className="h-5 w-5" /></button>
        </div>
      </section>

      {!data && !failed && <SkeletonCard />}
      {!data && failed && <EmptyState title={w(l3('Cold rooms could not be loaded', 'शीतगृहे दिसू शकली नाहीत', 'कोल्ड रूम नहीं दिख सके'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />}

      {best && (
        <section className="sz-card border-2 !border-moss p-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-base font-bold text-moss">{w(l3('Best place for your crop', 'तुमच्या पिकासाठी सर्वात चांगली जागा', 'आपकी फसल के लिए सबसे अच्छी जगह'))}</p>
              <h2 className="mt-0.5 text-2xl font-bold leading-snug">{best.hub_name}</h2>
              {facts(best)}
            </div>
            <Listen compact text={w(l3('{name} is the best place. {n} days cost {inr}.', '{name} ही सर्वात चांगली जागा आहे. {n} दिवसांचे {inr}.', '{name} सबसे अच्छी जगह है। {n} दिन के {inr}।'), { name: best.hub_name, n: num(days), inr: money(best.total_batch_price) })} />
          </div>
          <MoneySum
            className="mt-4"
            lines={[{ label: w(l3('{q} for {n} days', '{q}, {n} दिवस', '{q}, {n} दिन'), { q: weight(qty), n: num(days) }), inr: best.total_batch_price }]}
            total={best.total_batch_price}
            totalLabel={l3('You pay', 'तुम्ही द्यायचे', 'आपको देना है')}
          />
          <Button className="mt-4" variant="next" size="lg" fullWidth onClick={() => { setError(null); setPicked(best); }}>{w(l3('Choose this place', 'ही जागा निवडा', 'यह जगह चुनें'))}</Button>
        </section>
      )}
      {data && !best && (
        <>
          <ToastBanner tone="warn" message={w(l3('No cold room can take this crop right now. It is better to sell it soon.', 'सध्या कोणतेही शीतगृह हे पीक घेऊ शकत नाही. लवकर विकणे चांगले.', 'अभी कोई कोल्ड रूम यह फसल नहीं ले सकता। जल्दी बेचना बेहतर है।'))} />
          <Link to={`/decisions?lot=${c.lot_id}`} className={buttonClass({ variant: 'next', size: 'lg', fullWidth: true })}>{w(l3('See who pays most', 'जास्त पैसे कोण देतो पहा', 'देखें कौन ज़्यादा देता है'))}</Link>
        </>
      )}
      {others.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">{w(l3('Other places', 'इतर जागा', 'दूसरी जगहें'))}</h2>
          <ul className="space-y-3">{others.map(row)}</ul>
        </section>
      )}
      {bad.length > 0 && (
        <details className="group">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 text-xl font-bold">
            {w(l3('Not good for this crop ({n})', 'या पिकासाठी योग्य नाहीत ({n})', 'इस फसल के लिए ठीक नहीं ({n})'), { n: num(bad.length) })}
            <Icon name="chevron-down" className="h-5 w-5 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mt-2 space-y-3">{bad.map(row)}</ul>
        </details>
      )}

      {picked && (
        <ConfirmationDialog
          open
          variant="next"
          loading={busy}
          error={error}
          onClose={() => !busy && setPicked(null)}
          onConfirm={() => void book()}
          title={w(l3('Ask for this place?', 'ही जागा मागायची?', 'यह जगह माँगें?'))}
          message={<span data-no-translate="true">{w(l3('{what} in {name} for {n} days. You pay {inr}.', '{what}, {name} येथे {n} दिवस. {inr} द्यावे लागतील.', '{what}, {name} में {n} दिन। {inr} देने होंगे।'), { what: cropWeight(c.crop, qty), name: picked.hub_name, n: num(days), inr: money(picked.total_batch_price) })}</span>}
          details={
            <ol data-no-translate="true" className="list-decimal space-y-1.5 pl-5 text-base">
              <li>{w(l3('The store answers you here.', 'शीतगृह इथे उत्तर देते.', 'कोल्ड स्टोरेज यहाँ जवाब देता है।'))}</li>
              <li>{w(l3('After their yes, you take your crop there.', 'होकार आल्यावर तुम्ही पीक तिथे न्या.', 'हाँ आने पर आप फसल वहाँ ले जाएँ।'))}</li>
              <li>{w(l3('You can sell it any time, even while it is stored.', 'पीक तिथे असतानाही कधीही विकू शकता.', 'वहाँ रखे हुए भी कभी भी बेच सकते हैं।'))}</li>
            </ol>
          }
          confirmLabel={w(l3('Yes, ask them', 'हो, विचारा', 'हाँ, पूछें'))}
          cancelLabel={w(l3('Go back', 'मागे जा', 'वापस जाएँ'))}
        />
      )}
    </div>
  );
};

/** Cold storage: which crop, how many days, which place, check, done. */
export const StorePage: React.FC = () => (
  <PickCrop
    question={l3('Which crop do you want to keep cold?', 'कोणते पीक थंड ठेवायचे आहे?', 'कौन सी फसल ठंडी रखनी है?')}
    none={l3('No crop needs a cold room right now', 'सध्या कोणत्याही पिकासाठी शीतगृहाची गरज नाही', 'अभी किसी फसल के लिए कोल्ड रूम की ज़रूरत नहीं है')}
    fits={(c) => c.undecided_q > 0.05 && !c.parts.some((p) => p.kind === 'store' && p.state !== 'done')}
  >
    {(c) => <Rooms key={c.lot_id} c={c} />}
  </PickCrop>
);
