import React, { useState } from 'react';
import { cropsApi, type CropPart, type CropView } from '../../lib/crops';
import { GROUP_COSTS, PERSON_KIND, PLACE_KIND, askText, mapLink, partTitle, stepText } from '../../lib/cropWords';
import { placeName } from '../../lib/places';
import { l3, useWords, type Words } from '../../lib/words';
import { Button, CallCard, ConfirmationDialog, Icon, Listen, buttonClass } from '../ui';
import type { IconName } from '../ui';
import { MoneySum, type SumLine } from './MoneySum';

const ICON: Record<CropPart['kind'], IconName> = {
  group: 'users', donation: 'heart', direct: 'store', unsafe: 'alert', store: 'warehouse', truck: 'truck',
};

/** What is done, what is happening now, and what comes next. */
const Timeline: React.FC<{ part: CropPart }> = ({ part }) => {
  const t = useWords();
  return (
    <ol className="space-y-0">
      {part.steps.map((s, i) => {
        const last = i === part.steps.length - 1;
        const done = s.state === 'done';
        const now = s.state === 'now';
        return (
          <li key={`${s.code}-${i}`} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                  done ? 'border-moss bg-moss text-on-moss' : now ? 'border-marigold-deep bg-marigold text-ink' : 'border-border-strong bg-surface'
                }`}
              >
                {done ? <Icon name="check" className="h-4 w-4" /> : now ? <span className="h-2.5 w-2.5 rounded-full bg-ink" /> : null}
              </span>
              {!last && <span className={`w-0.5 flex-1 ${done ? 'bg-moss' : 'bg-border-strong'}`} />}
            </div>
            <div className={`min-w-0 ${last ? '' : 'pb-4'}`}>
              <p className={`text-base leading-7 ${now ? 'font-bold' : done ? '' : 'text-ink-muted'}`}>{stepText(t, part, s.code, done)}</p>
              {now && <p className="text-sm font-semibold text-ochre">{t.w(l3('This is next', 'पुढची पायरी', 'अगला कदम'))}</p>}
              {done && s.ts && <p className="text-sm text-ink-muted">{t.dayTime(s.ts)}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
};

function moneyLines(t: Words, part: CropPart): SumLine[] {
  const m = part.money;
  const lines: SumLine[] = [];
  if (m.gross_inr)
    lines.push({
      label: m.rate_inr_q
        ? t.w(l3('{q} at {rate} a quintal', '{q}, {rate} प्रति क्विंटल', '{q}, {rate} प्रति क्विंटल'), { q: t.weight(part.qty_q), rate: t.money(m.rate_inr_q) })
        : t.w(l3('Price', 'किंमत', 'कीमत')),
      inr: m.gross_inr,
    });
  if (m.cuts_inr && m.cuts_inr > 0)
    lines.push({ label: t.w(l3('Truck, handling and loss on the way', 'ट्रक, हमाली आणि वाटेतील नुकसान', 'ट्रक, मज़दूरी और रास्ते का नुकसान')), inr: m.cuts_inr, minus: true });
  return lines;
}

interface PartCardProps {
  crop: CropView;
  part: CropPart;
  onChange: (next: CropView) => void;
}

/** One group of quintals: where they go, who has them, the money, and how to stop it. */
export const PartCard: React.FC<PartCardProps> = ({ crop, part, onChange }) => {
  const t = useWords();
  const { w, money, km, dayIn, dayTime } = t;
  const [ask, setAsk] = useState<'yes' | 'no' | 'cancel' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const question = part.state === 'your_answer';
  const place = part.place;
  const map = place ? mapLink(place) : null;
  const m = part.money;
  const lines = moneyLines(t, part);
  const call = part.driver?.phone ? part.driver : null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      onChange(ask === 'cancel' ? await cropsApi.cancel(crop.lot_id, part.part_id) : await cropsApi.answer(crop.lot_id, part.part_id, ask === 'yes'));
      setAsk(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : w(l3('It did not work. Please try again.', 'झाले नाही. पुन्हा प्रयत्न करा.', 'नहीं हुआ। फिर कोशिश करें।')));
    } finally {
      setBusy(false);
    }
  };

  const dialog = ask && {
    yes: {
      title: w(l3('Say yes?', 'हो म्हणायचे?', 'हाँ कहें?')),
      message: askText(t, part),
      details: w(l3('You can still cancel until your crop is picked up.', 'पीक उचलेपर्यंत तुम्ही रद्द करू शकता.', 'फसल उठने तक आप रद्द कर सकते हैं।')),
      confirm: w(l3('Yes, I agree', 'हो, चालेल', 'हाँ, मंज़ूर है')),
      variant: 'next' as const,
    },
    no: {
      title: w(l3('Say no?', 'नाही म्हणायचे?', 'ना कहें?')),
      message: w(l3('Your crop stays with you. Nothing is sent.', 'पीक तुमच्याकडेच राहील. काहीही पाठवले जाणार नाही.', 'फसल आपके पास ही रहेगी। कुछ नहीं भेजा जाएगा।')),
      details: undefined,
      confirm: w(l3('No, keep my crop', 'नाही, पीक ठेवा', 'नहीं, फसल रखें')),
      variant: 'primary' as const,
    },
    cancel: {
      title: w(l3('Cancel this?', 'हे रद्द करायचे?', 'इसे रद्द करें?')),
      message: part.kind === 'truck'
        ? w(l3('The truck will not come. You can book another one.', 'ट्रक येणार नाही. तुम्ही दुसरा ठरवू शकता.', 'ट्रक नहीं आएगा। आप दूसरा बुक कर सकते हैं।'))
        : w(l3('Your crop stays with you, and you can choose again. It costs nothing.', 'पीक तुमच्याकडेच राहील आणि तुम्ही पुन्हा निवडू शकता. यासाठी पैसे लागत नाहीत.', 'फसल आपके पास रहेगी और आप फिर चुन सकते हैं। इसका कोई पैसा नहीं लगता।')),
      details: undefined,
      confirm: w(l3('Yes, cancel it', 'हो, रद्द करा', 'हाँ, रद्द करें')),
      variant: 'danger' as const,
    },
  }[ask];

  return (
    <section className={`sz-card p-4 sm:p-6 ${question ? 'border-2 border-marigold-deep' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-soil-tint text-soil">
          <Icon name={ICON[part.kind]} className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold leading-snug">{question ? w(l3('Your answer is needed', 'तुमचे उत्तर हवे आहे', 'आपका जवाब चाहिए')) : partTitle(t, part)}</h2>
          {question && <p className="mt-1 text-base">{askText(t, part)}</p>}
        </div>
        {question && <Listen text={askText(t, part)} compact />}
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        {!question && (
          <div>
            <Timeline part={part} />
          </div>
        )}
        <div className={`space-y-4 ${question ? 'sm:col-span-2' : ''}`}>
          {place && (
            <div className="rounded-md border border-border p-4">
              <p className="text-sm font-semibold text-ink-muted">
                {part.kind === 'store' ? w(l3('Where it is kept', 'कुठे ठेवले आहे', 'कहाँ रखी है')) : w(l3('Where it goes', 'कुठे जाते', 'कहाँ जाती है'))}
              </p>
              <p className="mt-0.5 text-lg font-bold leading-snug">{placeName(t.lang, place.id, place.name)}</p>
              <p className="text-sm text-ink-muted">
                {[PLACE_KIND[place.type] && w(PLACE_KIND[place.type]), place.area, place.km ? w(l3('{km} away', '{km} दूर', '{km} दूर'), { km: km(place.km) }) : '', place.room].filter(Boolean).join(' · ')}
              </p>
              {part.until && <p className="mt-1 text-sm">{w(l3('Booked until {day}', '{day} पर्यंत ठेवता येईल', '{day} तक बुक है'), { day: dayIn(part.until) })}</p>}
              {map && (
                <a href={map} target="_blank" rel="noreferrer" className={`mt-3 ${buttonClass({ variant: 'secondary', size: 'sm' })}`}>
                  <Icon name="pin" className="h-5 w-5" />
                  {w(l3('Show on map', 'नकाशावर पहा', 'नक्शे पर देखें'))}
                </a>
              )}
            </div>
          )}
          {part.pickup_ts && part.state !== 'done' && (
            <p className="flex items-center gap-2 text-base font-semibold">
              <Icon name="clock" className="h-5 w-5 shrink-0 text-soil" />
              {w(l3('Pickup: {when}', 'पीक नेण्याची वेळ: {when}', 'फसल उठाने का समय: {when}'), { when: dayTime(part.pickup_ts) })}
            </p>
          )}
          {m.kind === 'donation' && (
            <p className="rounded-md bg-soil-tint p-4 text-base">{w(l3('This is a gift. No money is paid, and you pay nothing.', 'हे दान आहे. पैसे मिळत नाहीत आणि तुम्हालाही काही द्यावे लागत नाही.', 'यह दान है। पैसे नहीं मिलते, और आपको भी कुछ नहीं देना है।'))}</p>
          )}
          {m.kind === 'sale' && m.net_inr !== undefined && m.net_inr > 0 && (
            <MoneySum
              lines={lines}
              total={m.net_inr}
              totalLabel={m.certainty === 'final' ? l3('You get', 'तुम्हाला मिळणार', 'आपको मिलेंगे') : undefined}
              note={
                m.status === 'paid' ? w(l3('Paid in full.', 'सर्व पैसे मिळाले.', 'पूरे पैसे मिल गए।'))
                  : m.paid_inr ? w(l3('{a} paid, {b} still to come.', '{a} मिळाले, {b} बाकी.', '{a} मिले, {b} बाकी।'), { a: money(m.paid_inr), b: money(m.left_inr ?? 0) })
                    : m.certainty === 'final' ? w(l3('Not paid yet. You can call and ask.', 'अजून पैसे आले नाहीत. फोन करून विचारू शकता.', 'अभी पैसे नहीं आए। फ़ोन करके पूछ सकते हैं।'))
                      : part.kind === 'group' ? w(GROUP_COSTS) : w(l3('This may change a little with the final weight and price.', 'अंतिम वजन आणि भावानुसार थोडा बदल होऊ शकतो.', 'आख़िरी वज़न और भाव से थोड़ा बदल सकता है।'))
              }
            />
          )}
          {m.kind === 'cost' && Boolean(m.net_inr) && (
            <p className="rounded-md bg-soil-tint p-4 text-base">
              {part.kind === 'store' && m.per_day_inr
                ? w(l3('You pay {d} a day, about {n} in all.', 'दिवसाला {d}, एकूण सुमारे {n} द्यावे लागतील.', 'रोज़ {d}, कुल लगभग {n} देने होंगे।'), { d: money(m.per_day_inr), n: money(m.net_inr ?? 0) })
                : w(l3('You pay {n} for the truck.', 'ट्रकसाठी {n} द्यावे लागतील.', 'ट्रक के लिए {n} देने होंगे।'), { n: money(m.net_inr ?? 0) })}
            </p>
          )}
          {part.problem?.code === 'short_delivery' && (
            <p className="rounded-md bg-brick-tint p-4 text-base text-brick">{w(l3('{q} less reached than was sent. Call to ask why.', 'पाठवले त्यापेक्षा {q} कमी पोहोचले. फोन करून कारण विचारा.', 'भेजे से {q} कम पहुँचा। फ़ोन करके कारण पूछें।'), { q: t.weight(part.problem.qty_q ?? 0) })}</p>
          )}
        </div>
      </div>

      {question && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Button variant="next" size="lg" fullWidth onClick={() => setAsk('yes')} disabled={part.still_possible === false}>
            <Icon name="check" className="h-6 w-6" />
            {w(l3('Yes', 'हो', 'हाँ'))}
          </Button>
          <Button variant="secondary" size="lg" fullWidth onClick={() => setAsk('no')}>
            <Icon name="close" className="h-6 w-6" />
            {w(l3('No', 'नाही', 'नहीं'))}
          </Button>
          <p className="text-sm text-ink-muted sm:col-span-2">{w(l3('Nobody can take your crop unless you say yes.', 'तुम्ही हो म्हणाल्याशिवाय कोणीही पीक नेऊ शकत नाही.', 'आपके हाँ कहे बिना कोई फसल नहीं ले जा सकता।'))}</p>
        </div>
      )}
      {(call || part.with?.name || place?.phone) && (
        <div className="mt-5 space-y-2.5">
          {call && <CallCard name={call.name} role={`${w(PERSON_KIND.driver)}${call.truck ? ` · ${call.truck}` : ''}`} phone={call.phone} icon="truck" />}
          {part.with?.name && part.with.name !== call?.name && <CallCard name={part.with.name} role={w(PERSON_KIND[part.with.role] ?? PERSON_KIND.operator)} phone={part.with.phone} icon="users" />}
          {place?.phone && place.name !== part.with?.name && <CallCard name={place.name} role={PLACE_KIND[place.type] ? w(PLACE_KIND[place.type]) : ''} phone={place.phone} icon="store" />}
        </div>
      )}

      {part.can_cancel && !question && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-sm text-ink-muted">{w(l3('Changed your mind? You can cancel until it is picked up.', 'मन बदलले? पीक उचलेपर्यंत रद्द करता येते.', 'मन बदल गया? फसल उठने तक रद्द कर सकते हैं।'))}</p>
          <Button variant="danger" size="sm" onClick={() => setAsk('cancel')}>{w(l3('Cancel', 'रद्द करा', 'रद्द करें'))}</Button>
        </div>
      )}
      {dialog && (
        <ConfirmationDialog
          open
          onClose={() => { setAsk(null); setError(null); }}
          onConfirm={() => void run()}
          title={dialog.title}
          message={<span data-no-translate="true">{dialog.message}</span>}
          details={dialog.details}
          confirmLabel={dialog.confirm}
          cancelLabel={w(l3('Go back', 'मागे जा', 'वापस जाएँ'))}
          variant={dialog.variant}
          loading={busy}
          error={error}
        />
      )}
    </section>
  );
};
