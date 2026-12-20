import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { SellTogetherHomeCard } from '../../components/clearing/SellTogetherHomeCard';
import { HOW_IT_WORKS } from '../../components/help/howItWorks';
import { Button, EmptyState, FreshnessGauge, Icon, PipSays, SkeletonCard, ToastBanner, buttonClass } from '../../components/ui';
import { useShelfZeroContext } from '../../context/ShelfZeroContext';
import { useMyCrops, type CropView } from '../../lib/crops';
import { headline } from '../../lib/cropWords';
import { dropDraft, isOffline, readDrafts } from '../../lib/drafts';
import { l3, useWords } from '../../lib/words';

const AddButton: React.FC<{ variant?: 'next' | 'secondary'; size?: 'md' | 'lg' }> = ({ variant = 'secondary', size = 'md' }) => {
  const { w } = useWords();
  return (
    <Link to="/add" className={buttonClass({ variant, size })}>
      <Icon name="plus" className="h-5 w-5" />
      {w(l3('Add a harvest', 'नवीन पीक जोडा', 'नई फसल जोड़ें'))}
    </Link>
  );
};

/** One harvest in the list: what it is, what is going on, and one thing to press. */
const CropRow: React.FC<{ c: CropView; main: boolean }> = ({ c, main }) => {
  const t = useWords();
  const h = headline(t, c);
  return (
    <li className="sz-card relative flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap sm:p-5">
      <FreshnessGauge hoursLeft={c.hours_left} riskStatus={c.undecided_q > 0.05 ? c.risk : 'GREEN'} crop={c.crop} />
      <div className="min-w-0 flex-1 basis-48">
        <Link to={`/crop/${c.lot_id}`} className="text-xl font-bold leading-snug after:absolute after:inset-0 after:rounded-lg hover:underline">
          {t.cropWeight(c.crop, c.qty_q)}
        </Link>
        <p className="mt-0.5 text-base text-ink-muted">
          {main && c.headline.code === 'answer' ? t.w(l3('Waiting for your answer', 'तुमच्या उत्तराची वाट पाहत आहे', 'आपके जवाब का इंतज़ार है')) : h.text}
          {c.undecided_q > 0.05 && c.undecided_q < c.qty_q - 0.05 && (
            <>
              {' · '}
              {t.w(l3('{left} left to sell', '{left} विकायचे बाकी', '{left} बेचना बाकी'), { left: t.weight(c.undecided_q) })}
            </>
          )}
        </p>
      </div>
      {h.go && !main && (
        <Link to={h.go.to} className={`relative z-10 w-full shrink-0 sm:w-auto ${buttonClass({ variant: c.headline.yours ? 'primary' : 'secondary' })}`}>
          {h.go.label}
        </Link>
      )}
    </li>
  );
};

/** Harvests written down without internet. */
const Drafts: React.FC<{ farmerId: string; onSaved: () => void }> = ({ farmerId, onSaved }) => {
  const { w, cropWeight } = useWords();
  const { createLot } = useShelfZeroContext();
  const [rows, setRows] = useState(() => readDrafts(farmerId));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (rows.length === 0) return null;

  const send = async () => {
    setBusy(true);
    setNote(null);
    for (const { draft_id, created_at, ...payload } of rows) {
      try {
        await createLot({ ...payload, harvest_date: payload.harvest_date ?? created_at.slice(0, 10) });
        dropDraft(draft_id);
      } catch (e: unknown) {
        setNote(
          isOffline(e)
            ? w(l3('Still no internet. Your harvest is safe on this phone.', 'अजून इंटरनेट नाही. तुमचे पीक या फोनवर सुरक्षित आहे.', 'अभी भी इंटरनेट नहीं है। आपकी फसल इस फ़ोन पर सुरक्षित है।'))
            : e instanceof Error ? e.message : String(e),
        );
        break;
      }
    }
    setRows(readDrafts(farmerId));
    setBusy(false);
    onSaved();
  };

  return (
    <ToastBanner
      tone="warn"
      message={note ?? w(l3('Saved on this phone, not sent yet: {list}', 'या फोनवर ठेवले, अजून पाठवले नाही: {list}', 'इस फ़ोन पर रखा है, अभी भेजा नहीं: {list}'), { list: rows.map((r) => cropWeight(r.crop, r.quantity_q)).join(', ') })}
      action={<Button variant="primary" size="sm" loading={busy} onClick={() => void send()}>{w(l3('Send now', 'आता पाठवा', 'अभी भेजें'))}</Button>}
    />
  );
};

export const HomePage: React.FC = () => {
  const t = useWords();
  const { w, money, lang, num } = t;
  const { activeFarmer, activeFarmerId, whatsappMessages } = useShelfZeroContext();
  const { data, failed, loading, reload } = useMyCrops();
  const crops = data ?? [];
  const open = crops.filter((c) => c.headline.code !== 'finished');
  const done = crops.filter((c) => c.headline.code === 'finished');
  const top = open.find((c) => c.headline.yours) ?? null;
  const topLine = top ? headline(t, top) : null;
  const due = crops.reduce((s, c) => s + c.money.due_inr, 0);
  const paid = crops.reduce((s, c) => s + c.money.paid_inr, 0);
  const name = (activeFarmer?.farmer_name ?? '').replace(/\(.*\)/, '').trim().split(' ')[0];
  const waiting = whatsappMessages.find((m) => m.direction === 'OUTBOUND' && !m.approved && m.lot_id && open.some((c) => c.lot_id === m.lot_id));

  return (
    <div data-no-translate="true" className="sz-flow">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="sz-display text-3xl sm:text-4xl">{w(l3('Namaste {name}', 'नमस्कार {name}', 'नमस्ते {name}'), { name })}</h1>
        {crops.length > 0 && <AddButton />}
      </div>

      <Drafts farmerId={activeFarmerId} onSaved={() => void reload()} />

      {loading && !data && <SkeletonCard />}
      {failed && !data && (
        <EmptyState
          title={w(l3('Your crops could not be loaded', 'तुमची पिके दिसू शकली नाहीत', 'आपकी फसलें नहीं दिख सकीं'))}
          description={w(l3('Your crops are safe. Check your internet and try again.', 'तुमची पिके सुरक्षित आहेत. इंटरनेट तपासा आणि पुन्हा पहा.', 'आपकी फसलें सुरक्षित हैं। इंटरनेट जाँचें और फिर देखें।'))}
          action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>}
        />
      )}

      {data && crops.length === 0 && (
        <>
          <PipSays text={w(l3('Welcome! Add your harvest and we will show who pays the most.', 'स्वागत आहे! तुमचे पीक जोडा, आम्ही जास्त पैसे कोण देतो ते दाखवू.', 'स्वागत है! अपनी फसल जोड़ें, हम दिखाएँगे कौन सबसे ज़्यादा देता है।'))}>
            <div className="mt-3"><AddButton variant="next" size="lg" /></div>
          </PipSays>
          <ol className="grid gap-3 sm:grid-cols-3">
            {HOW_IT_WORKS.farmer.map((s, i) => (
              <li key={s.title.en} className="sz-card p-5">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-soil-tint text-soil"><Icon name={s.icon} className="h-6 w-6" /></span>
                <p className="mt-3 text-lg font-bold">{num(i + 1)}. {w(s.title)}</p>
                <p className="mt-1 text-base text-ink-muted">{w(s.text)}</p>
              </li>
            ))}
          </ol>
        </>
      )}

      {data && crops.length > 0 && (
        <>
          {top && topLine ? (
            <PipSays
              text={open.length > 1 ? `${t.cropWeight(top.crop, top.qty_q)}: ${topLine.text}` : topLine.text}
              crop={top.crop}
              tone={topLine.urgent ? 'urgent' : 'calm'}
            >
              {topLine.go && (
                <Link to={topLine.go.to} className={`mt-3 w-full sm:w-auto ${buttonClass({ variant: 'next', size: 'lg' })}`}>
                  {topLine.go.label}
                  <Icon name="arrow-right" className="h-5 w-5" />
                </Link>
              )}
            </PipSays>
          ) : open.length > 0 ? (
            <PipSays text={w(l3('All good. You have nothing to do right now.', 'सर्व ठीक आहे. आता तुम्हाला काही करायचे नाही.', 'सब ठीक है। अभी आपको कुछ नहीं करना है।'))} crop={open[0].crop} />
          ) : (
            <PipSays text={w(l3('All your crops are finished. Add the next one when you are ready.', 'तुमची सर्व पिके पूर्ण झाली. पुढचे पीक तयार झाले की जोडा.', 'आपकी सभी फसलें पूरी हुईं। अगली तैयार हो तो जोड़ें।'))}>
              <div className="mt-3"><AddButton variant="next" size="lg" /></div>
            </PipSays>
          )}

          {waiting && waiting.lot_id !== top?.lot_id && (
            <ToastBanner
              tone="warn"
              message={w(l3('We sent you a WhatsApp about one of your crops. Choose what to do with it.', 'तुमच्या एका पिकाबद्दल आम्ही WhatsApp पाठवला आहे. काय करायचे ते निवडा.', 'आपकी एक फसल के बारे में हमने WhatsApp भेजा है। क्या करना है, चुनें।'))}
              action={<Link to={`/crop/${waiting.lot_id}`} className={buttonClass({ variant: 'primary', size: 'sm' })}>{w(l3('Open', 'उघडा', 'खोलें'))}</Link>}
            />
          )}

          <SellTogetherHomeCard language={lang} />

          {open.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">{w(l3('My crops', 'माझी पिके', 'मेरी फसलें'))}</h2>
              <ul className="space-y-3">{open.map((c) => <CropRow key={c.lot_id} c={c} main={c === top} />)}</ul>
            </section>
          )}

          {(due > 0 || paid > 0) && (
            <Link to="/passport" className="sz-card grid grid-cols-2 divide-x divide-border p-4 hover:border-border-strong sm:p-5">
              <div className="pr-4">
                <p className="text-sm font-semibold text-ink-muted">{w(l3('Still to come', 'मिळायचे बाकी', 'मिलना बाकी'))}</p>
                <p className="text-2xl font-extrabold tabular-nums">{money(due)}</p>
              </div>
              <div className="pl-4 sm:pl-6">
                <p className="text-sm font-semibold text-ink-muted">{w(l3('Received', 'मिळाले', 'मिल गए'))}</p>
                <p className="text-2xl font-extrabold tabular-nums text-moss">{money(paid)}</p>
              </div>
            </Link>
          )}

          {done.length > 0 && (
            <details className="group">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 text-xl font-bold">
                {w(l3('Finished crops ({n})', 'पूर्ण झालेली पिके ({n})', 'पूरी हुई फसलें ({n})'), { n: num(done.length) })}
                <Icon name="chevron-down" className="h-5 w-5 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="mt-2 space-y-3">{done.map((c) => <CropRow key={c.lot_id} c={c} main={false} />)}</ul>
            </details>
          )}
        </>
      )}
    </div>
  );
};
