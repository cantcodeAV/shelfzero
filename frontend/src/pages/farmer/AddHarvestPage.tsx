import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChoiceTile, StepBar } from '../../components/farm/Steps';
import { TomatoPhotoCheck } from '../../components/ml/TomatoPhotoCheck';
import { Button, CropFace, ErrorState, Icon, Listen } from '../../components/ui';
import { useShelfZeroContext } from '../../context/ShelfZeroContext';
import { GRADE, KEEP } from '../../lib/cropWords';
import { addDraft, isOffline } from '../../lib/drafts';
import { l3, useWords, type L3 } from '../../lib/words';
import type { CropType, GradeType, LotCreateRequest, StorageTierType } from '../../types/shelfzero';

type Unit = 'quintal' | 'crate' | 'bag';
const CROPS: CropType[] = ['tomato', 'onion', 'potato'];
const UNITS: { id: Unit; q: number; label: L3; size: L3 }[] = [
  { id: 'quintal', q: 1, label: l3('Quintal', 'क्विंटल', 'क्विंटल'), size: l3('100 kg', '१०० किलो', '१०० किलो') },
  { id: 'crate', q: 0.25, label: l3('Crate', 'क्रेट', 'क्रेट'), size: l3('25 kg', '२५ किलो', '२५ किलो') },
  { id: 'bag', q: 0.5, label: l3('Bag', 'पोती', 'बोरी'), size: l3('50 kg', '५० किलो', '५० किलो') },
];
const MANDI: Record<string, string> = { pune: 'APMC-PUNE', mumbai_vashi: 'APMC-MUM', nashik: 'APMC-NSK', lasalgaon: 'APMC-LSG', pimpalgaon: 'APMC-NSK' };
const MARKETS: { id: string; name: L3 }[] = [
  { id: 'APMC-NSK', name: l3('Nashik', 'नाशिक', 'नासिक') },
  { id: 'APMC-LSG', name: l3('Lasalgaon', 'लासलगाव', 'लासलगाँव') },
  { id: 'APMC-PUNE', name: l3('Pune', 'पुणे', 'पुणे') },
  { id: 'APMC-MUM', name: l3('Mumbai (Vashi)', 'मुंबई (वाशी)', 'मुंबई (वाशी)') },
];
const LOOKS: Record<GradeType, L3> = {
  A: l3('Firm, even colour, no marks', 'घट्ट, एकसारखा रंग, डाग नाहीत', 'सख़्त, एक जैसा रंग, कोई दाग नहीं'),
  B: l3('Mostly firm, a few small marks', 'बहुतेक घट्ट, थोडे लहान डाग', 'ज़्यादातर सख़्त, कुछ छोटे दाग'),
  C: l3('Soft or many marks. Factories still buy it.', 'मऊ किंवा जास्त डाग. कारखाने तरीही घेतात.', 'नरम या ज़्यादा दाग। फैक्ट्रियाँ फिर भी खरीदती हैं।'),
};
const KEEPS: { id: StorageTierType; note: L3 }[] = [
  { id: 'ambient', note: l3('At home, in the field or a shed', 'घरी, शेतात किंवा शेडमध्ये', 'घर, खेत या शेड में') },
  { id: 'evaporative', note: l3('Wet pads or a fan keep it cool', 'ओले पडदे किंवा पंख्याने थंड', 'गीले पर्दे या पंखे से ठंडा') },
  { id: 'zecc', note: l3('Double brick wall with wet sand', 'ओली वाळू भरलेली दुहेरी विटांची भिंत', 'गीली रेत वाली दोहरी ईंट की दीवार') },
  { id: 'solar', note: l3('A cold room that runs on sunlight', 'सूर्यप्रकाशावर चालणारी थंड खोली', 'धूप से चलने वाला ठंडा कमरा') },
  { id: 'cold', note: l3('A room with a cooling machine', 'थंड करणारे यंत्र असलेली खोली', 'ठंडा करने वाली मशीन का कमरा') },
];
const TITLES: L3[] = [
  l3('What did you harvest?', 'कोणते पीक काढले?', 'कौन सी फसल काटी?'),
  l3('How much is it?', 'किती आहे?', 'कितनी है?'),
  l3('How does it look?', 'पीक कसे दिसते?', 'फसल कैसी दिखती है?'),
  l3('When did you pick it?', 'काढणी कधी केली?', 'कब तोड़ी?'),
  l3('Where is it now?', 'पीक आता कुठे ठेवले आहे?', 'फसल अभी कहाँ रखी है?'),
  l3('Is this right?', 'हे बरोबर आहे का?', 'क्या यह सही है?'),
];
const TOTAL = TITLES.length;

const isoDay = (back: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - back);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Add a harvest: one question on each screen, then one last look before saving. */
export const AddHarvestPage: React.FC = () => {
  const { w, num, crop: cropWord, cropWeight, weight, day, lang } = useWords();
  const { createLot, activeFarmer, activeFarmerId } = useShelfZeroContext();
  const navigate = useNavigate();
  const [q] = useSearchParams();

  const saidCrop = CROPS.find((c) => c === q.get('crop')) ?? null;
  const saidQty = Number(q.get('qty')) > 0 ? Math.min(400, Number(q.get('qty'))) : 0;
  const [step, setStep] = useState(saidCrop ? 2 : 1);
  const [changing, setChanging] = useState(false);
  const [crop, setCrop] = useState<CropType | null>(saidCrop);
  const [unit, setUnit] = useState<Unit>('quintal');
  const [count, setCount] = useState(saidQty);
  const [grade, setGrade] = useState<GradeType | null>(null);
  const [photo, setPhoto] = useState(false);
  const [date, setDate] = useState('');
  const [keep, setKeep] = useState<StorageTierType | null>(null);
  const [market, setMarket] = useState(MANDI[q.get('mandi') ?? ''] ?? '');
  const [price, setPrice] = useState('');
  const [village, setVillage] = useState(activeFarmer?.village ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unitInfo = UNITS.find((u) => u.id === unit) ?? UNITS[0];
  const most = Math.round(400 / unitInfo.q);
  const qty = Math.round(count * unitInfo.q * 2) / 2;
  const qtyOk = count * unitInfo.q >= 1 && qty <= 400;
  const days = useMemo(() => [0, 1, 2].map(isoDay), []);

  // After "Change" on the last screen, go straight back to it.
  const next = () => {
    setStep(changing ? TOTAL : step + 1);
    setChanging(false);
    window.scrollTo({ top: 0 });
  };
  const goBack = () => {
    if (changing) {
      setChanging(false);
      setStep(TOTAL);
    } else if (step === 1) navigate('/farmer');
    else setStep(step - 1);
  };
  const title = w(TITLES[step - 1]);

  const save = async () => {
    if (!crop || !grade || !keep || !date || !qtyOk || busy) return;
    const payload: LotCreateRequest = {
      farmer_id: activeFarmerId || undefined,
      farmer_name: activeFarmer?.farmer_name ?? '',
      crop,
      quantity_q: qty,
      grade,
      storage_tier: keep,
      harvest_date: date,
      village: village.trim(),
      ...(market ? { destination_id: market } : {}),
      ...(Number(price) > 0 ? { expected_price_inr_q: Number(price) } : {}),
    };
    setBusy(true);
    setError(null);
    try {
      const lot = await createLot(payload);
      navigate(`/crop/${lot.lot_id}`, {
        replace: true,
        state: {
          done: w(l3('Saved: {what}. It is still yours. Nothing has been sold.', 'जतन केले: {what}. पीक अजून तुमचेच आहे. काहीही विकले नाही.', 'सहेज लिया: {what}। फसल अभी भी आपकी है। कुछ नहीं बिका।'), { what: cropWeight(lot.crop, lot.quantity_q) }),
        },
      });
    } catch (e: unknown) {
      if (isOffline(e) && addDraft(payload)) navigate('/farmer', { replace: true });
      else setError(e instanceof Error ? e.message : w(l3('Could not save. Please try again.', 'जतन झाले नाही. पुन्हा प्रयत्न करा.', 'सहेजा नहीं गया। फिर कोशिश करें।')));
    } finally {
      setBusy(false);
    }
  };

  const rows: { label: L3; value: string; to: number }[] =
    crop && grade && keep
      ? [
          { label: l3('Crop', 'पीक', 'फसल'), value: cropWord(crop), to: 1 },
          { label: l3('Weight', 'वजन', 'वज़न'), value: weight(qty), to: 2 },
          { label: l3('Looks', 'दिसते', 'दिखती है'), value: w(GRADE[grade]), to: 3 },
          { label: l3('Picked', 'काढणी', 'तुड़ाई'), value: day(date), to: 4 },
          { label: l3('Kept', 'ठेवले', 'रखी है'), value: w(KEEP[keep]), to: 5 },
        ]
      : [];
  const input = 'min-h-[48px] w-full rounded-md border border-border-strong bg-surface px-4 text-base font-normal';
  const nextLabel = w(l3('Next', 'पुढे', 'आगे'));

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <StepBar at={step} of={TOTAL} onBack={goBack} />
      <div className="flex items-start justify-between gap-4">
        <h1 className="sz-display text-3xl sm:text-4xl">{title}</h1>
        <Listen text={step === TOTAL ? `${title} ${rows.map((r) => `${w(r.label)}: ${r.value}`).join('. ')}` : title} compact />
      </div>

      {step === 1 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {CROPS.map((c) => (
            <ChoiceTile key={c} tall title={cropWord(c)} art={<CropFace crop={c} className="h-20 w-20 sm:h-24 sm:w-24" />} selected={crop === c} onClick={() => { setCrop(c); next(); }} />
          ))}
        </div>
      )}

      {step === 2 && (
        <>
          <div className="grid grid-cols-3 gap-2.5" role="group" aria-label={w(l3('Count in', 'मोजमाप', 'नाप'))}>
            {UNITS.map((u) => (
              <button
                key={u.id}
                type="button"
                aria-pressed={unit === u.id}
                onClick={() => { setCount(count ? Math.max(1, Math.round((count * unitInfo.q) / u.q)) : 0); setUnit(u.id); }}
                className={`min-h-[60px] rounded-md border-2 px-2 py-2 ${unit === u.id ? 'border-moss bg-moss-tint' : 'border-border bg-surface hover:border-border-strong'}`}
              >
                <span className="block text-base font-bold">{w(u.label)}</span>
                <span className="block text-sm text-ink-muted">{w(u.size)}</span>
              </button>
            ))}
          </div>
          <div className="sz-card flex items-center justify-between gap-3 p-4 sm:p-6">
            <button type="button" aria-label={w(l3('Less', 'कमी', 'कम'))} onClick={() => setCount(Math.max(0, count - 1))} disabled={count <= 0} className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-border-strong disabled:opacity-40">
              <Icon name="minus" className="h-7 w-7" />
            </button>
            <label className="min-w-0 flex-1 text-center">
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={most}
                value={count || ''}
                placeholder="0"
                onChange={(e) => setCount(Math.max(0, Math.min(most, Number(e.target.value) || 0)))}
                className="w-full bg-transparent text-center text-[3.5rem] leading-none font-extrabold tabular-nums outline-none [appearance:textfield] placeholder:text-border-strong [&::-webkit-inner-spin-button]:appearance-none"
                aria-label={title}
              />
              <span className="text-base text-ink-muted">{w(unitInfo.label)}</span>
            </label>
            <button type="button" aria-label={w(l3('More', 'जास्त', 'ज़्यादा'))} onClick={() => setCount(Math.min(most, count + 1))} className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-border-strong">
              <Icon name="plus" className="h-7 w-7" />
            </button>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {[5, 10, 20, 50].map((n) => (
              <button key={n} type="button" onClick={() => setCount(n)} className="min-h-[44px] min-w-[64px] rounded-full border border-border-strong bg-surface px-4 text-base font-semibold hover:bg-soil-tint">{num(n)}</button>
            ))}
          </div>
          {count > 0 && (unit !== 'quintal' || !qtyOk || qty !== count) && (
            <p className={`text-center text-base font-semibold ${qtyOk ? 'text-ink-muted' : 'text-brick'}`}>
              {qtyOk ? `= ${weight(qty)}` : w(l3('It must be at least 1 quintal (100 kg).', 'किमान १ क्विंटल (१०० किलो) हवे.', 'कम से कम १ क्विंटल (१०० किलो) होना चाहिए।'))}
            </p>
          )}
          <Button variant="next" size="lg" fullWidth disabled={!qtyOk} onClick={next}>{nextLabel}</Button>
        </>
      )}

      {step === 3 && (
        <>
          <div className="space-y-3">
            {(['A', 'B', 'C'] as GradeType[]).map((g) => (
              <ChoiceTile key={g} title={w(GRADE[g])} note={w(LOOKS[g])} selected={grade === g} onClick={() => { setGrade(g); next(); }} />
            ))}
          </div>
          {crop === 'tomato' &&
            (photo ? (
              <TomatoPhotoCheck language={lang} />
            ) : (
              <Button onClick={() => setPhoto(true)}>
                <Icon name="camera" className="h-5 w-5" />
                {w(l3('Not sure? Take a photo', 'खात्री नाही? फोटो काढा', 'पक्का नहीं? फ़ोटो लें'))}
              </Button>
            ))}
        </>
      )}

      {step === 4 && (
        <div className="space-y-3">
          {days.map((d) => (
            <ChoiceTile key={d} icon="calendar" title={day(d)} selected={date === d} onClick={() => { setDate(d); next(); }} />
          ))}
          <label className="block rounded-lg border-2 border-border bg-surface p-4">
            <span className="mb-2 block text-lg font-bold">{w(l3('Another day', 'दुसरा दिवस', 'कोई और दिन'))}</span>
            <input type="date" max={days[0]} min={isoDay(60)} value={days.includes(date) ? '' : date} onChange={(e) => setDate(e.target.value <= days[0] ? e.target.value : '')} className={input} />
          </label>
          {date && !days.includes(date) && <Button variant="next" size="lg" fullWidth onClick={next}>{nextLabel}</Button>}
        </div>
      )}

      {step === 5 && (
        <div className="space-y-3">
          {KEEPS.map((k) => (
            <ChoiceTile
              key={k.id}
              icon={k.id === 'ambient' ? 'home' : k.id === 'solar' ? 'sun' : k.id === 'cold' ? 'thermometer' : 'drop'}
              title={w(KEEP[k.id])}
              note={w(k.note)}
              selected={keep === k.id}
              onClick={() => { setKeep(k.id); next(); }}
            />
          ))}
        </div>
      )}

      {step === TOTAL && (
        <>
          <dl className="sz-card divide-y divide-border px-4 sm:px-6">
            {rows.map((r) => (
              <div key={r.to} className="flex items-center gap-4 py-3">
                <dt className="w-20 shrink-0 text-base text-ink-muted sm:w-24">{w(r.label)}</dt>
                <dd className="min-w-0 flex-1 text-lg font-bold">{r.value}</dd>
                <button type="button" onClick={() => { setChanging(true); setStep(r.to); }} className="min-h-[44px] rounded-sm px-3 text-base font-semibold text-moss hover:bg-moss-tint">
                  {w(l3('Change', 'बदला', 'बदलें'))}
                </button>
              </div>
            ))}
          </dl>
          <details className="sz-card group p-4 sm:px-6">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-base font-bold">
              {w(l3('More details (you can skip this)', 'अधिक माहिती (सोडले तरी चालेल)', 'और जानकारी (छोड़ भी सकते हैं)'))}
              <Icon name="chevron-down" className="h-5 w-5 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="block text-base font-semibold">
                {w(l3('Village', 'गाव', 'गाँव'))}
                <input className={`mt-1.5 ${input}`} value={village} maxLength={120} onChange={(e) => setVillage(e.target.value)} />
              </label>
              <label className="block text-base font-semibold">
                {w(l3('Price you hope for (a quintal)', 'अपेक्षित भाव (प्रति क्विंटल)', 'मनचाहा भाव (प्रति क्विंटल)'))}
                <input className={`mt-1.5 ${input}`} type="number" inputMode="numeric" min={0} value={price} placeholder="₹" onChange={(e) => setPrice(e.target.value)} />
              </label>
              <label className="block text-base font-semibold sm:col-span-2">
                {w(l3('Market you usually sell in', 'नेहमीची बाजार समिती', 'आप आमतौर पर किस मंडी में बेचते हैं'))}
                <select className={`mt-1.5 ${input}`} value={market} onChange={(e) => setMarket(e.target.value)}>
                  <option value="">{w(l3('Decide later', 'नंतर ठरवू', 'बाद में तय करेंगे'))}</option>
                  {MARKETS.map((m) => <option key={m.id} value={m.id}>{w(m.name)}</option>)}
                </select>
              </label>
            </div>
          </details>
          {error && <ErrorState message={error} />}
          <Button variant="next" size="lg" fullWidth loading={busy} onClick={() => void save()}>
            {w(l3('Save my harvest', 'माझे पीक जतन करा', 'मेरी फसल सहेजें'))}
          </Button>
          <p className="flex items-center justify-center gap-2 text-center text-base text-ink-muted">
            <Icon name="shield" className="h-5 w-5 shrink-0 text-moss" />
            {w(l3('Saving is free and does not sell your crop.', 'जतन करणे मोफत आहे आणि यामुळे पीक विकले जात नाही.', 'सहेजना मुफ़्त है और इससे फसल बिकती नहीं है।'))}
          </p>
        </>
      )}
    </div>
  );
};
