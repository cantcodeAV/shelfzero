import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MoneySum, type SumLine } from '../../components/farm/MoneySum';
import { Button, CropFace, EmptyState, Icon, Listen, PageHeader, SkeletonCard, buttonClass } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { useLive, useMyCrops, type CropPart, type CropView } from '../../lib/crops';
import { GROUP_COSTS, stepText } from '../../lib/cropWords';
import { placeName } from '../../lib/places';
import { l3, useWords } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { SettlementRecord } from '../../types/shelfzero';

interface Sale {
  crop: CropView;
  part: CropPart;
}

/** Money: what is still to come, what was received, and the sum behind every payment. */
export const MoneyPage: React.FC = () => {
  const t = useWords();
  const { w, money, weight, cropWeight, dayIn, num, lang } = t;
  const { activeFarmerId } = useShelfZeroState();
  const { data, failed, loading, reload } = useMyCrops();
  const loadBills = useCallback(() => shelfZeroApi.listSettlements(), []);
  const { data: bills } = useLive<SettlementRecord[]>(loadBills);
  const [open, setOpen] = useState<string | null>(null);

  const sales: Sale[] = (data ?? []).flatMap((crop) => crop.parts.filter((p) => p.money.kind === 'sale').map((part) => ({ crop, part })));
  const due = sales.filter((s) => s.part.money.certainty === 'final' && s.part.money.status !== 'paid');
  const paid = sales.filter((s) => s.part.money.status === 'paid');
  const later = sales.filter((s) => s.part.money.certainty !== 'final' && s.part.state !== 'your_answer' && (s.part.money.net_inr ?? 0) > 0);
  const costs = (data ?? []).flatMap((crop) => crop.parts.filter((p) => p.money.kind === 'cost' && (p.money.net_inr ?? 0) > 0 && p.state !== 'your_answer').map((part) => ({ crop, part })));
  const dueInr = (data ?? []).reduce((s, c) => s + c.money.due_inr, 0);
  const paidInr = (data ?? []).reduce((s, c) => s + c.money.paid_inr, 0);

  useEffect(() => {
    if (!open && due[0]) setOpen(`${due[0].crop.lot_id}/${due[0].part.part_id}`);
    // Only the first time money is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(data)]);

  /** The farmer's own share of each real cost in the bill. */
  const billLines = ({ crop, part }: Sale): { lines: SumLine[]; payments: SettlementRecord['payments'] } => {
    const bill = (bills ?? []).find((b) => part.part_id === `sale:${b.consignment_id}`);
    const share = bill?.farmer_shares.find((s) => s.lot_id === crop.lot_id && (!activeFarmerId || s.farmer_id === activeFarmerId));
    const gross = part.money.gross_inr ?? 0;
    const top: SumLine = {
      label: part.money.rate_inr_q
        ? w(l3('{q} at {rate} a quintal', '{q}, {rate} प्रति क्विंटल', '{q}, {rate} प्रति क्विंटल'), { q: weight(part.qty_q), rate: money(part.money.rate_inr_q) })
        : w(l3('Price', 'किंमत', 'कीमत')),
      inr: gross,
    };
    if (!bill || !share || bill.gross_amount_inr <= 0)
      return { lines: [top, ...((part.money.cuts_inr ?? 0) > 0 ? [{ label: w(l3('Costs', 'खर्च', 'ख़र्च')), inr: part.money.cuts_inr ?? 0, minus: true }] : [])], payments: [] };
    const all = [
      { label: w(l3('Truck', 'ट्रक', 'ट्रक')), inr: bill.transport_fee_inr },
      { label: w(l3('Cold storage', 'शीतगृह', 'कोल्ड स्टोरेज')), inr: bill.storage_fee_inr },
      { label: w(l3('Loading and handling', 'हमाली', 'मज़दूरी')), inr: bill.handling_fee_inr },
      { label: w(l3('Farmer company fee', 'शेतकरी कंपनीचे कमिशन', 'किसान कंपनी का कमीशन')), inr: bill.aggregator_commission_inr },
      { label: w(l3('Other', 'इतर', 'अन्य')), inr: bill.other_deductions_inr },
    ].filter((x) => x.inr > 0);
    const total = all.reduce((s, x) => s + x.inr, 0);
    return { lines: [top, ...all.map((x) => ({ label: x.label, inr: total ? (x.inr / total) * share.deductions_inr : 0, minus: true }))], payments: bill.payments };
  };

  const row = (s: Sale) => {
    const key = `${s.crop.lot_id}/${s.part.part_id}`;
    const isOpen = open === key;
    const m = s.part.money;
    const final = m.certainty === 'final';
    const buyer = placeName(lang, s.part.place?.id, s.part.place?.name) || s.part.with?.name || '';
    const { lines, payments } = isOpen ? billLines(s) : { lines: [], payments: [] };
    return (
      <li key={key} className="sz-card overflow-hidden">
        <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)} className="flex w-full items-center gap-4 p-4 text-left sm:px-6">
          <CropFace crop={s.crop.crop} className="h-12 w-12 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold leading-snug">{cropWeight(s.crop.crop, s.part.qty_q)}</span>
            <span className="block text-base text-ink-muted">{buyer}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className={`block text-xl font-extrabold tabular-nums ${m.status === 'paid' ? 'text-moss' : ''}`}>{money(final && m.status !== 'paid' ? (m.left_inr ?? 0) : (m.net_inr ?? 0))}</span>
            <span className="block text-sm text-ink-muted">
              {m.status === 'paid' ? w(l3('received', 'मिळाले', 'मिल गए')) : final ? w(l3('to come', 'बाकी', 'बाकी')) : w(l3('about', 'सुमारे', 'लगभग'))}
            </span>
          </span>
          <Icon name="chevron-down" className={`h-5 w-5 shrink-0 text-ink-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
        {isOpen && (
          <div className="space-y-4 border-t border-border p-4 sm:px-6">
            <MoneySum
              lines={lines}
              total={m.net_inr ?? 0}
              totalLabel={final ? l3('You get', 'तुम्हाला मिळणार', 'आपको मिलेंगे') : undefined}
              note={!final && s.part.kind === 'group' ? w(GROUP_COSTS) : undefined}
            />
            {(m.paid_inr ?? 0) > 0 && m.status !== 'paid' && (
              <p className="text-base">{w(l3('{a} paid, {b} still to come.', '{a} मिळाले, {b} बाकी.', '{a} मिले, {b} बाकी।'), { a: money(m.paid_inr ?? 0), b: money(m.left_inr ?? 0) })}</p>
            )}
            {payments.map((p) => (
              <p key={p.payment_id} className="flex flex-wrap items-baseline justify-between gap-x-4 text-base">
                <span>{w(l3('Payment made {day}', 'पैसे दिले: {day}', 'भुगतान: {day}'), { day: dayIn(p.created_at) })} · {p.method}</span>
                {p.reference && <span className="text-sm text-ink-muted">{w(l3('Reference', 'संदर्भ', 'संदर्भ'))}: {p.reference}</span>}
              </p>
            ))}
            {!final && s.part.now && <p className="text-base">{w(l3('Next: {step}.', 'पुढे: {step}.', 'आगे: {step}।'), { step: stepText(t, s.part, s.part.now, false) })}</p>}
            <div className="flex flex-wrap gap-2.5">
              {s.part.with?.phone && m.status !== 'paid' && (
                <a href={`tel:${s.part.with.phone.replace(/[^\d+]/g, '')}`} className={buttonClass({ variant: 'primary' })}>
                  <Icon name="phone" className="h-5 w-5" />
                  {w(l3('Call {name}', '{name} ला फोन करा', '{name} को फ़ोन करें'), { name: s.part.with.name })}
                </a>
              )}
              <Link to={`/crop/${s.crop.lot_id}`} className={buttonClass()}>{w(l3('See this crop', 'हे पीक पहा', 'यह फसल देखें'))}</Link>
              {final && <Link to={`/notifications?problem=${encodeURIComponent(s.part.part_id)}`} className={buttonClass({ variant: 'ghost' })}>{w(l3('Something is wrong', 'काहीतरी चुकीचे आहे', 'कुछ गड़बड़ है'))}</Link>}
            </div>
          </div>
        )}
      </li>
    );
  };

  const group = (title: string, rows: Sale[]) =>
    rows.length > 0 && (
      <section>
        <h2 className="mb-3 text-xl font-bold">{title}</h2>
        <ul className="space-y-3">{rows.map(row)}</ul>
      </section>
    );

  return (
    <div data-no-translate="true" className="sz-flow">
      <PageHeader title={w(l3('My money', 'माझे पैसे', 'मेरे पैसे'))} subtitle={w(l3('Every sum is written out, so you can check it.', 'प्रत्येक हिशोब लिहिलेला आहे, तुम्ही तपासू शकता.', 'हर हिसाब लिखा है, आप जाँच सकते हैं।'))} />
      {loading && !data && <SkeletonCard />}
      {failed && !data && <EmptyState title={w(l3('Your money could not be loaded', 'पैशांची माहिती दिसू शकली नाही', 'पैसों की जानकारी नहीं दिख सकी'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />}
      {data && (
        <>
          <section className="sz-card flex items-start gap-3 p-4 sm:p-6">
            <div className="grid min-w-0 flex-1 grid-cols-2 divide-x divide-border">
              <div className="pr-4">
                <p className="text-base font-semibold text-ink-muted">{w(l3('Still to come', 'मिळायचे बाकी', 'मिलना बाकी'))}</p>
                <p className="text-3xl font-extrabold tabular-nums">{money(dueInr)}</p>
              </div>
              <div className="pl-4 sm:pl-6">
                <p className="text-base font-semibold text-ink-muted">{w(l3('Received', 'मिळाले', 'मिल गए'))}</p>
                <p className="text-3xl font-extrabold tabular-nums text-moss">{money(paidInr)}</p>
              </div>
            </div>
            <Listen compact text={w(l3('{a} is still to come. You received {b}.', '{a} मिळायचे बाकी आहेत. {b} मिळाले आहेत.', '{a} मिलना बाकी है। {b} मिल चुके हैं।'), { a: money(dueInr), b: money(paidInr) })} />
          </section>
          {sales.length === 0 && (
            <EmptyState
              title={w(l3('No sales yet', 'अजून विक्री नाही', 'अभी कोई बिक्री नहीं'))}
              description={w(l3('When you sell a crop, the money shows here.', 'पीक विकल्यावर पैसे इथे दिसतील.', 'फसल बेचने पर पैसे यहाँ दिखेंगे।'))}
              action={<Link to="/decisions" className={buttonClass({ variant: 'next', size: 'lg' })}>{w(l3('Sell my crop', 'पीक विका', 'फसल बेचें'))}</Link>}
            />
          )}
          {group(w(l3('Still to come', 'मिळायचे बाकी', 'मिलना बाकी')), due)}
          {group(w(l3('Sales on the way', 'चालू विक्री', 'चल रही बिक्री')), later)}
          {costs.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">{w(l3('What you pay', 'तुम्हाला द्यायचे', 'आपको देना है'))}</h2>
              <ul className="sz-card divide-y divide-border px-4 sm:px-6">
                {costs.map(({ crop, part }) => (
                  <li key={`${crop.lot_id}/${part.part_id}`}>
                    <Link to={`/crop/${crop.lot_id}`} className="flex items-center gap-4 py-3 hover:underline">
                      <Icon name={part.kind === 'truck' ? 'truck' : 'warehouse'} className="h-6 w-6 shrink-0 text-soil" />
                      <span className="min-w-0 flex-1 text-base font-semibold">
                        {part.kind === 'truck' ? w(l3('Truck', 'ट्रक', 'ट्रक')) : w(l3('Cold storage', 'शीतगृह', 'कोल्ड स्टोरेज'))} · {cropWeight(crop.crop, part.qty_q)}
                      </span>
                      <span className="shrink-0 text-lg font-bold tabular-nums">{money(part.money.net_inr ?? 0)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {group(w(l3('Received', 'मिळाले', 'मिल गए')), paid)}

          {data.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">{w(l3('Crop records and QR codes ({n})', 'पिकांच्या नोंदी आणि QR कोड ({n})', 'फसल के रिकॉर्ड और QR कोड ({n})'), { n: num(data.length) })}</h2>
              <ul className="sz-card divide-y divide-border px-4 sm:px-6">
                {data.map((c) => (
                  <li key={c.lot_id}>
                    <Link to={`/passport/${c.lot_id}`} className="flex items-center gap-4 py-3 hover:underline">
                      <CropFace crop={c.crop} className="h-10 w-10 shrink-0" />
                      <span className="min-w-0 flex-1 text-base font-semibold">{cropWeight(c.crop, c.qty_q)}</span>
                      <span className="text-sm text-ink-muted">{w(l3('Picked {day}', 'काढणी: {day}', 'तुड़ाई: {day}'), { day: dayIn(c.harvest_ts) })}</span>
                      <Icon name="chevron-right" className="h-5 w-5 text-ink-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
};
