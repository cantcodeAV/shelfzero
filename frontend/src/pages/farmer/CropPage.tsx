import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { PartCard } from '../../components/farm/PartCard';
import { Button, CropVisual, EmptyState, FreshnessGauge, Icon, PageHeader, SkeletonCard, ToastBanner, buttonClass } from '../../components/ui';
import { useCrop } from '../../lib/crops';
import { GRADE, KEEP, headline, newsText } from '../../lib/cropWords';
import { l3, useWords } from '../../lib/words';

/** One harvest from field to money: where it is, who has it, what happens next. */
export const CropPage: React.FC = () => {
  const { lotId = '' } = useParams();
  const t = useWords();
  const { w, crop, cropWeight, weight, dayIn, timeLeft } = t;
  const location = useLocation();
  const done = (location.state as { done?: string } | null)?.done;
  const { data, failed, loading, reload, set } = useCrop(lotId);

  if (!data) {
    return (
      <div className="sz-flow">
        {loading && !failed ? (
          <SkeletonCard />
        ) : (
          <EmptyState
            title={w(l3('This crop could not be opened', 'हे पीक उघडता आले नाही', 'यह फसल नहीं खुल सकी'))}
            description={w(l3('Check your internet and try again.', 'इंटरनेट तपासा आणि पुन्हा प्रयत्न करा.', 'इंटरनेट जाँचें और फिर कोशिश करें।'))}
            action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>}
          />
        )}
      </div>
    );
  }

  const h = headline(t, data);
  const here = h.go?.to === `/crop/${data.lot_id}`;
  const active = data.parts.filter((p) => p.state !== 'done');
  const finished = data.parts.filter((p) => p.state === 'done');
  const open = data.undecided_q > 0.05;

  return (
    <div data-no-translate="true" className="sz-flow">
      <PageHeader
        backTo="/farmer"
        backLabel={w(l3('My crops', 'माझी पिके', 'मेरी फसलें'))}
        title={cropWeight(data.crop, data.qty_q)}
        subtitle={[data.harvest_ts && w(l3('Picked {day}', 'काढणी: {day}', 'तुड़ाई: {day}'), { day: dayIn(data.harvest_ts) }), GRADE[data.grade] && w(GRADE[data.grade]), data.village].filter(Boolean).join(' · ')}
      />
      {done && <ToastBanner tone="success" message={done} />}

      <section className={`sz-card flex flex-wrap items-center justify-between gap-4 border-l-4 p-4 sm:p-5 ${h.urgent ? '!border-l-brick bg-brick-tint/30' : '!border-l-moss bg-surface'}`}>
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <CropVisual crop={data.crop} size="sm" />
          <p className="text-base font-semibold leading-snug text-ink">
            {data.headline.code === 'answer' ? w(l3('A request is waiting for your decision below.', 'खालील विनंतीवर तुमचा निर्णय बाकी आहे.', 'नीचे दिए अनुरोध पर आपका निर्णय बाकी है।')) : h.text}
          </p>
        </div>
        {h.go && !here && (
          <Link to={h.go.to} className={`${buttonClass({ variant: 'primary', size: 'md' })} w-full shrink-0 sm:w-auto`}>
            {h.go.label}
            <Icon name="arrow-right" className="h-4 w-4" />
          </Link>
        )}
      </section>

      {data.news.map((n) => (
        <ToastBanner key={`${n.code}-${n.ts}`} tone="warn" message={newsText(t, n)} />
      ))}

      {active.map((p) => <PartCard key={p.part_id} crop={data} part={p} onChange={set} />)}

      {open && (
        <section className="sz-card flex flex-wrap items-center gap-5 p-4 sm:p-6">
          <FreshnessGauge hoursLeft={data.hours_left} riskStatus={data.risk} crop={data.crop} />
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="text-xl font-bold leading-snug">
              {w(l3('{q} not sold yet', '{q} अजून विकले नाही', '{q} अभी बिका नहीं'), { q: weight(data.undecided_q) })}
            </h2>
            <p className="mt-1 text-base text-ink-muted">
              {w(l3('Stays fresh for {left}.', '{left} ताजे राहील.', '{left} ताज़ा रहेगी।'), { left: timeLeft(data.hours_left) })}{' '}
              {data.at ? `${data.at.name}${data.at.room ? `, ${data.at.room}` : ''}` : KEEP[data.keep] && w(KEEP[data.keep])}
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Link to={`/decisions?lot=${data.lot_id}`} className={buttonClass({ variant: 'primary' })}>{w(l3('Sell it', 'विका', 'बेचें'))}</Link>
              {!data.at && <Link to={`/storage?lot=${data.lot_id}`} className={buttonClass()}>{w(l3('Keep it cold', 'थंड ठेवा', 'ठंडा रखें'))}</Link>}
              <Link to={`/rescue?lot=${data.lot_id}`} className={buttonClass()}>{w(l3('Give it away', 'दान करा', 'दान करें'))}</Link>
              <Link to={`/intelligence/${data.lot_id}`} className={buttonClass({ variant: 'ghost' })}>{w(l3('Crop health', 'पिकाची स्थिती', 'फसल की सेहत'))}</Link>
            </div>
          </div>
        </section>
      )}

      {finished.length > 0 && (
        <details className="sz-card group p-4 sm:p-5" open={active.length === 0 && !open}>
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-lg font-bold">
            {w(l3('Finished', 'पूर्ण झालेले', 'पूरा हुआ'))}
            <Icon name="chevron-down" className="h-5 w-5 transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-4 space-y-4">{finished.map((p) => <PartCard key={p.part_id} crop={data} part={p} onChange={set} />)}</div>
        </details>
      )}

      <Link to={`/passport/${data.lot_id}`} className="sz-card flex items-center gap-4 p-4 hover:border-border-strong">
        <CropVisual crop={data.crop} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold">{w(l3('Full record and QR code', 'संपूर्ण नोंद आणि QR कोड', 'पूरा रिकॉर्ड और QR कोड'))}</span>
          <span className="block text-sm text-ink-muted">{w(l3('Proof of your {crop} to show a buyer', 'खरेदीदाराला दाखवण्यासाठी तुमच्या पिकाचा पुरावा', 'खरीदार को दिखाने के लिए {crop} का सबूत'), { crop: t.lang === 'en' ? crop(data.crop).toLowerCase() : crop(data.crop) })}</span>
        </span>
        <Icon name="chevron-right" className="h-5 w-5 text-ink-muted" />
      </Link>
    </div>
  );
};
