import React, { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { PickCrop } from '../../components/farm/PickCrop';
import { Button, EmptyState, Icon, Listen, PageHeader, SkeletonCard, buttonClass } from '../../components/ui';
import { cropsApi, useLive, type CropView } from '../../lib/crops';
import { placeName } from '../../lib/places';
import { l3, useWords } from '../../lib/words';

const Compare: React.FC<{ c: CropView }> = ({ c }) => {
  const { w, num, money, cropWeight, timeLeft, lang } = useWords();
  const [days, setDays] = useState(3);
  const load = useCallback(() => cropsApi.sellOptions(c.lot_id, days), [c.lot_id, days]);
  const { data, failed, reload } = useLive(load);
  const mandi = data?.options.find((o) => o.kind === 'mandi' && o.ok);
  const wait = data?.wait;
  const place = mandi ? placeName(lang, mandi.id, mandi.name) : '';
  const today = mandi?.net_inr ?? 0;
  const later = wait?.ok ? wait.net_inr : 0;
  const top = Math.max(today, later, 1);
  const verdict = !wait || !mandi
    ? ''
    : !wait.ok
      ? w(l3('Do not wait {n} days. Your crop would spoil before it is sold.', '{n} दिवस थांबू नका. विकण्याआधी पीक खराब होईल.', '{n} दिन मत रुकें। बिकने से पहले फसल खराब हो जाएगी।'), { n: num(days) })
      : wait.diff_inr > 0
        ? w(l3('Waiting may give you about {d} more.', 'थांबल्यास सुमारे {d} जास्त मिळू शकतात.', 'रुकने पर लगभग {d} ज़्यादा मिल सकते हैं।'), { d: money(wait.diff_inr) })
        : w(l3('Sell today. Waiting gives about {d} less.', 'आजच विका. थांबल्यास सुमारे {d} कमी मिळतील.', 'आज ही बेचें। रुकने पर लगभग {d} कम मिलेंगे।'), { d: money(Math.abs(wait.diff_inr)) });
  const better = Boolean(wait?.ok && wait.diff_inr > 0);
  const bar = (label: string, inr: number, win: boolean, gone = false) => (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-base font-semibold">{label}</span>
        <span className={`text-xl font-extrabold tabular-nums ${gone ? 'text-brick' : ''}`}>{gone ? w(l3('Spoiled', 'खराब', 'खराब')) : money(inr)}</span>
      </div>
      <div className="mt-1.5 h-5 overflow-hidden rounded-full bg-soil-tint">
        <div className={`h-full rounded-full ${win ? 'bg-moss' : 'bg-border-strong'}`} style={{ width: `${gone ? 0 : Math.max(2, (inr / top) * 100)}%` }} />
      </div>
    </div>
  );
  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader backTo={`/crop/${c.lot_id}`} backLabel={w(l3('Back', 'मागे', 'पीछे'))} title={w(l3('What if I wait?', 'थांबलो तर काय?', 'रुकूँ तो क्या होगा?'))} subtitle={w(l3('{what}. Without a cold room it stays fresh for {left}.', '{what}. शीतगृहाशिवाय {left} ताजे राहील.', '{what}। कोल्ड रूम के बिना {left} ताज़ा रहेगी।'), { what: cropWeight(c.crop, c.undecided_q), left: timeLeft(c.hours_left) })} />
      <section>
        <h2 className="mb-3 text-xl font-bold">{w(l3('Keep it cold for how many days?', 'किती दिवस थंड ठेवायचे?', 'कितने दिन ठंडी रखें?'))}</h2>
        <div className="flex flex-wrap gap-2" role="group">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button key={n} type="button" aria-pressed={n === days} onClick={() => setDays(n)} className={`min-h-[52px] min-w-[52px] rounded-full border px-3 text-lg font-bold ${n === days ? 'border-moss bg-moss text-on-moss' : 'border-border-strong bg-surface hover:bg-soil-tint'}`}>{num(n)}</button>
          ))}
        </div>
      </section>
      {!data && !failed && <SkeletonCard />}
      {!data && failed && <EmptyState title={w(l3('This could not be worked out now', 'हे आता काढता आले नाही', 'यह अभी नहीं निकाला जा सका'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />}
      {data && (!wait || !mandi) && <EmptyState title={w(l3('No mandi can take this crop in time', 'कोणतीही बाजार समिती हे पीक वेळेत घेऊ शकत नाही', 'कोई मंडी यह फसल समय पर नहीं ले सकती'))} action={<Link to={`/rescue?lot=${c.lot_id}`} className={buttonClass({ variant: 'next', size: 'lg' })}>{w(l3('Save this crop', 'हे पीक वाचवा', 'यह फसल बचाएँ'))}</Link>} />}
      {data && wait && mandi && (
        <section className="sz-card space-y-5 p-4 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <p className={`flex items-start gap-2 text-xl font-bold leading-snug ${wait.ok ? '' : 'text-brick'}`}>{!wait.ok && <Icon name="alert" className="mt-0.5 h-6 w-6 shrink-0" />}{verdict}</p>
            <Listen compact text={verdict} />
          </div>
          {bar(w(l3('Sell today in {place}', 'आज {place} येथे विका', 'आज {place} में बेचें'), { place }), today, !better)}
          {bar(w(l3('Sell after {n} days', '{n} दिवसांनी विका', '{n} दिन बाद बेचें'), { n: num(days) }), later, better, !wait.ok)}
          {wait.ok && <p className="text-base text-ink-muted">{w(l3('Truck and {s} for storage are already taken out.', 'ट्रक आणि शीतगृहाचे {s} आधीच वजा केले आहेत.', 'ट्रक और स्टोरेज के {s} पहले ही घटा दिए हैं।'), { s: money(wait.store_inr) })}</p>}
          <Link to={better ? `/storage?lot=${c.lot_id}&days=${days}` : `/decisions?lot=${c.lot_id}`} className={buttonClass({ variant: 'next', size: 'lg', fullWidth: true })}>
            {better ? w(l3('Find a cold room', 'शीतगृह शोधा', 'कोल्ड रूम ढूँढें')) : w(l3('Sell my crop', 'पीक विका', 'फसल बेचें'))}
          </Link>
          <p className="text-sm text-ink-muted">{w(l3('This is our estimate. Prices can go up or down. Nothing is booked here.', 'हा आमचा अंदाज आहे. भाव वर किंवा खाली जाऊ शकतो. इथे काहीही ठरत नाही.', 'यह हमारा अंदाज़ा है। भाव ऊपर या नीचे जा सकता है। यहाँ कुछ बुक नहीं होता।'))}</p>
        </section>
      )}
      <Link to="/simulator?full=1" className="inline-flex min-h-[44px] items-center text-base font-semibold text-ink-muted underline underline-offset-4 hover:text-ink">{w(l3('Try more, such as bad weather or a broken cold room', 'खराब हवामान किंवा बंद शीतगृह असे आणखी पर्याय पहा', 'खराब मौसम या बंद कोल्ड रूम जैसी और बातें आज़माएँ'))}</Link>
    </div>
  );
};

/** Sell today or keep it: the money side by side. */
export const WaitPage: React.FC = () => (
  <PickCrop
    question={l3('Which crop do you want to keep?', 'कोणते पीक ठेवायचे आहे?', 'कौन सी फसल रखनी है?')}
    none={l3('You have no crop to decide about right now', 'सध्या ठरवण्यासाठी पीक नाही', 'अभी तय करने के लिए कोई फसल नहीं है')}
  >
    {(c) => <Compare key={c.lot_id} c={c} />}
  </PickCrop>
);
