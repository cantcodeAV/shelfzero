import React, { useCallback } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ChoiceTile } from '../../components/farm/Steps';
import { TomatoPhotoCheck } from '../../components/ml/TomatoPhotoCheck';
import { Button, CropFace, EmptyState, FreshnessGauge, Icon, Listen, PageHeader, SkeletonCard, buttonClass } from '../../components/ui';
import { useCrop, useLive, useMyCrops } from '../../lib/crops';
import { KEEP } from '../../lib/cropWords';
import { l3, useWords, type L3 } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import { useNavigate } from 'react-router-dom';

const FULL_HOURS: Record<string, number> = { tomato: 96, onion: 720, potato: 720 };

/** How to keep each crop. The limits are the same ones the storage check uses. */
const TIPS: Record<string, L3[]> = {
  tomato: [
    l3('Keep it in shade, never in the sun.', 'सावलीत ठेवा, उन्हात कधीही नको.', 'छाँव में रखें, धूप में कभी नहीं।'),
    l3('Do not let it get colder than 10 degrees. Cold damages tomato.', '१० अंशांपेक्षा थंड होऊ देऊ नका. जास्त थंडीने टोमॅटो खराब होतो.', '10 डिग्री से ठंडा न होने दें। ज़्यादा ठंड से टमाटर खराब होता है।'),
    l3('Take out soft or broken ones every day.', 'मऊ किंवा फुटलेले रोज बाजूला काढा.', 'नरम या फटे हुए रोज़ निकाल दें।'),
  ],
  onion: [
    l3('Keep it dry and let air pass through.', 'कोरडे आणि हवेशीर ठेवा.', 'सूखा और हवादार रखें।'),
    l3('Do not cover wet onion with plastic.', 'ओला कांदा प्लास्टिकने झाकू नका.', 'गीले प्याज को प्लास्टिक से न ढकें।'),
    l3('Keep it away from other crops.', 'इतर पिकांपासून दूर ठेवा.', 'दूसरी फसलों से दूर रखें।'),
  ],
  potato: [
    l3('Keep it in the dark. Light turns potato green.', 'अंधारात ठेवा. प्रकाशाने बटाटा हिरवा होतो.', 'अंधेरे में रखें। रोशनी से आलू हरा हो जाता है।'),
    l3('Do not let it get colder than 4 degrees.', '४ अंशांपेक्षा थंड होऊ देऊ नका.', '4 डिग्री से ठंडा न होने दें।'),
    l3('Take out rotten ones at once.', 'सडलेले लगेच बाजूला काढा.', 'सड़े हुए तुरंत निकाल दें।'),
  ],
};

const One: React.FC<{ lotId: string; only: boolean }> = ({ lotId, only }) => {
  const { w, crop: cropWord, cropWeight, timeLeft, num, lang } = useWords();
  const { data: c, failed, reload } = useCrop(lotId);
  const load = useCallback(() => shelfZeroApi.getLotIntelligence(lotId), [lotId]);
  const { data: info } = useLive(load);
  if (!c)
    return (
      <div className="sz-flow !max-w-2xl">
        {failed ? <EmptyState title={w(l3('This crop could not be opened', 'हे पीक उघडता आले नाही', 'यह फसल नहीं खुल सकी'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} /> : <SkeletonCard />}
      </div>
    );
  const left = timeLeft(c.hours_left);
  const open = c.undecided_q > 0.05;
  const state =
    c.risk === 'RED'
      ? w(l3('Act now. It stays fresh for {left}.', 'आता लगेच काहीतरी करा. {left} ताजे राहील.', 'अभी कुछ करें। {left} ताज़ा रहेगी।'), { left })
      : c.risk === 'AMBER'
        ? w(l3('Still good. It stays fresh for {left}, so plan soon.', 'अजून चांगले आहे. {left} ताजे राहील, लवकर ठरवा.', 'अभी अच्छी है। {left} ताज़ा रहेगी, जल्दी तय करें।'), { left })
        : w(l3('Fresh and healthy. It stays fresh for {left}.', 'ताजे आणि चांगले. {left} ताजे राहील.', 'ताज़ा और अच्छी। {left} ताज़ा रहेगी।'), { left });
  const env = info?.environment;
  const unsafe = info && !info.safety_eligibility.human_edible_eligible;

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader backTo={only ? `/crop/${lotId}` : '/intelligence'} backLabel={only ? w(l3('Back', 'मागे', 'पीछे')) : w(l3('Another crop', 'दुसरे पीक', 'दूसरी फसल'))} title={w(l3('Crop health', 'पिकाची स्थिती', 'फसल की सेहत'))} subtitle={cropWeight(c.crop, c.qty_q)} />
      <section className={`sz-card flex items-center gap-5 p-4 sm:p-6 ${c.risk === 'RED' ? 'border-2 !border-brick' : ''}`}>
        <FreshnessGauge hoursLeft={c.hours_left} baseHours={FULL_HOURS[c.crop] ?? 96} riskStatus={c.risk} size={104} crop={c.crop} />
        <p className="min-w-0 flex-1 text-xl font-bold leading-snug">{state}</p>
        <Listen compact text={`${cropWeight(c.crop, c.qty_q)}. ${state}`} />
      </section>
      {unsafe && (
        <p className="flex items-start gap-2 rounded-md bg-brick-tint p-4 text-base font-semibold text-brick">
          <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0" />
          {w(l3('A check found this crop is not safe to eat. Do not sell it as food.', 'तपासणीत हे पीक खाण्यास सुरक्षित नाही असे आढळले. खाण्यासाठी विकू नका.', 'जाँच में यह फसल खाने के लिए सुरक्षित नहीं पाई गई। खाने के लिए न बेचें।'))}
        </p>
      )}
      {open && (
        <div className="grid gap-2.5 sm:grid-cols-2">
          <Link to={c.risk === 'RED' ? `/rescue?lot=${lotId}` : `/decisions?lot=${lotId}`} className={buttonClass({ variant: 'next', size: 'lg', fullWidth: true })}>
            {c.risk === 'RED' ? w(l3('Save this crop now', 'हे पीक आता वाचवा', 'यह फसल अभी बचाएँ')) : w(l3('See who pays most', 'जास्त पैसे कोण देतो पहा', 'देखें कौन ज़्यादा देता है'))}
          </Link>
          <Link to={`/storage?lot=${lotId}`} className={buttonClass({ size: 'lg', fullWidth: true })}>{w(l3('Keep it cold', 'थंड ठेवा', 'ठंडी रखें'))}</Link>
        </div>
      )}

      <section className="sz-card p-4 sm:p-6">
        <h2 className="text-xl font-bold">{w(l3('How it is kept now', 'आता कसे ठेवले आहे', 'अभी कैसे रखी है'))}</h2>
        <dl className="mt-3 divide-y divide-border text-base">
          <div className="flex justify-between gap-4 py-2.5"><dt className="text-ink-muted">{w(l3('Place', 'जागा', 'जगह'))}</dt><dd className="text-right font-bold">{w(KEEP[c.keep] ?? KEEP.ambient)}</dd></div>
          {env && <div className="flex justify-between gap-4 py-2.5"><dt className="text-ink-muted">{w(l3('Heat', 'तापमान', 'तापमान'))}</dt><dd className="font-bold tabular-nums">{num(Math.round(env.temp_c))}°C</dd></div>}
          {env && <div className="flex justify-between gap-4 py-2.5"><dt className="text-ink-muted">{w(l3('Dampness in the air', 'हवेतील ओलावा', 'हवा में नमी'))}</dt><dd className="font-bold tabular-nums">{num(Math.round(env.rh_pct))}%</dd></div>}
        </dl>
        <p className="mt-2 text-sm text-ink-muted">{w(l3('Fresh days are our estimate from heat and time. Your own eyes and hands know best.', 'ताजेपणा हा तापमान आणि वेळेवरून केलेला अंदाज आहे. तुमची स्वतःची तपासणी सर्वात महत्त्वाची.', 'ताज़गी तापमान और समय से लगाया अंदाज़ा है। आपकी अपनी जाँच सबसे सही है।'))}</p>
      </section>

      {TIPS[c.crop] && (
        <section className="sz-card p-4 sm:p-6">
          <h2 className="text-xl font-bold">{w(l3('Keep your {crop} fresh longer', '{crop} जास्त दिवस ताजे ठेवा', '{crop} ज़्यादा दिन ताज़ा रखें'), { crop: lang === 'en' ? cropWord(c.crop).toLowerCase() : cropWord(c.crop) })}</h2>
          <ul className="mt-3 space-y-3">
            {TIPS[c.crop].map((tip) => (
              <li key={tip.en} className="flex items-start gap-3 text-base"><Icon name="check" className="mt-0.5 h-5 w-5 shrink-0 text-moss" />{w(tip)}</li>
            ))}
          </ul>
        </section>
      )}
      {c.crop === 'tomato' && <TomatoPhotoCheck language={lang} />}
      <Link to={`/intelligence/${lotId}?full=1`} className="inline-flex min-h-[44px] items-center text-base font-semibold text-ink-muted underline underline-offset-4 hover:text-ink">{w(l3('See all measurements', 'सर्व मोजमाप पहा', 'सारे माप देखें'))}</Link>
    </div>
  );
};

/** How fresh a crop is and how to keep it that way. */
export const HealthPage: React.FC = () => {
  const { lotId } = useParams();
  const { w, cropWeight, timeLeft } = useWords();
  const navigate = useNavigate();
  const { data, loading } = useMyCrops();
  if (lotId) return <One key={lotId} lotId={lotId} only={(data ?? []).length < 2} />;
  const list = [...(data ?? [])].filter((c) => c.open_q > 0.05).sort((a, b) => a.hours_left - b.hours_left);
  if (list.length === 1) return <Navigate to={`/intelligence/${list[0].lot_id}`} replace />;
  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader title={w(l3('Crop health', 'पिकाची स्थिती', 'फसल की सेहत'))} subtitle={list.length > 1 ? w(l3('The crop that spoils first is on top.', 'जे पीक आधी खराब होईल ते वर आहे.', 'जो फसल पहले खराब होगी वह ऊपर है।')) : undefined} />
      {loading && !data ? (
        <SkeletonCard />
      ) : list.length === 0 ? (
        <EmptyState title={w(l3('You have no crop with you right now', 'सध्या तुमच्याकडे पीक नाही', 'अभी आपके पास फसल नहीं है'))} action={<Link to="/add" className={buttonClass({ variant: 'next', size: 'lg' })}>{w(l3('Add a harvest', 'नवीन पीक जोडा', 'नई फसल जोड़ें'))}</Link>} />
      ) : (
        <div className="space-y-3">
          {list.map((c) => (
            <ChoiceTile
              key={c.lot_id}
              title={cropWeight(c.crop, c.open_q)}
              note={<span className={`text-base ${c.risk === 'RED' ? 'font-bold text-brick' : ''}`}>{w(l3('Stays fresh for {left}', '{left} ताजे राहील', '{left} ताज़ा रहेगी'), { left: timeLeft(c.hours_left) })}</span>}
              art={<CropFace crop={c.crop} className="h-14 w-14 shrink-0" />}
              right={<Icon name="chevron-right" className="h-6 w-6 shrink-0 text-ink-muted" />}
              onClick={() => navigate(`/intelligence/${c.lot_id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
