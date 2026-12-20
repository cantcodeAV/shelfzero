import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MoneySum } from '../../components/farm/MoneySum';
import { PickCrop } from '../../components/farm/PickCrop';
import { Button, CallCard, ConfirmationDialog, EmptyState, Icon, PageHeader, SkeletonCard } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { useLive, type CropView } from '../../lib/crops';
import { placeName } from '../../lib/places';
import { l3, useWords } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { CropType, SharedTripView, TransporterInfo } from '../../types/shelfzero';

const STOPS = ['APMC-PUNE', 'APMC-MUM', 'APMC-LSG', 'APMC-NSK'];

const Trucks: React.FC<{ c: CropView }> = ({ c }) => {
  const { w, money, weight, cropWeight, crop, dayTime, lang } = useWords();
  const { refreshState } = useShelfZeroState();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [picked, setPicked] = useState<SharedTripView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [companies, setCompanies] = useState<TransporterInfo[]>([]);

  const load = useCallback(() => shelfZeroApi.getSharedTrips(undefined, c.crop as CropType), [c.crop]);
  const { data: trips, failed, reload } = useLive(load);
  useEffect(() => {
    shelfZeroApi.getTransporters().then(setCompanies).catch(() => undefined);
  }, []);

  const goal = params.get('buyer') || c.plan?.place_id || '';
  const goalName = placeName(lang, goal, c.plan?.place_id === goal ? c.plan?.place.name : '');
  const to = params.get('to');
  const stop = to && STOPS.includes(to) ? to : STOPS.includes(goal) ? goal : null;
  const qty = c.undecided_q;
  const usable = (t: SharedTripView) => t.free_q >= qty && t.compatibility !== 'Not recommended';
  const sorted = [...(trips ?? [])].sort(
    (a, b) => Number(usable(b)) - Number(usable(a)) || Number(a.compatibility !== 'Compatible') - Number(b.compatibility !== 'Compatible') || a.price_inr_per_q - b.price_inr_per_q,
  );
  const there = stop ? sorted.filter((t) => t.destination_id === stop) : sorted;
  const elsewhere = stop ? sorted.filter((t) => t.destination_id !== stop) : [];
  const best = there.find(usable);
  const ownTruck = Math.round(Math.max(2000, qty * 210));

  const book = async () => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      await shelfZeroApi.createFarmerTransportBooking({ lot_id: c.lot_id, provider_id: picked.trip_id });
      await refreshState().catch(() => undefined);
      navigate(`/crop/${c.lot_id}`, {
        state: { done: w(l3('You asked {name} for a place on the truck. The answer will show here.', 'तुम्ही {name} कडे ट्रकमध्ये जागा मागितली. उत्तर इथे दिसेल.', 'आपने {name} से ट्रक में जगह माँगी। जवाब यहीं दिखेगा।'), { name: picked.driver_name }) },
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : w(l3('It did not work. Please try again.', 'झाले नाही. पुन्हा प्रयत्न करा.', 'नहीं हुआ। फिर कोशिश करें।')));
      setBusy(false);
    }
  };

  const card = (t: SharedTripView) => {
    const ok = usable(t);
    const main = t === best;
    return (
      <li key={t.trip_id} className={`sz-card p-4 sm:p-6 ${main ? 'border-2 !border-moss' : ''}`}>
        {main && <p className="mb-1 text-base font-bold text-moss">{w(l3('Best truck for you', 'तुमच्यासाठी सर्वात चांगला ट्रक', 'आपके लिए सबसे अच्छा ट्रक'))}</p>}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h2 className="text-xl font-bold leading-snug">
              {w(l3('{from} to {to}', '{from} ते {to}', '{from} से {to}'), { from: t.origin_village, to: placeName(lang, t.destination_id, t.destination_id) })}
            </h2>
            <p className="mt-1 text-base">{w(l3('Leaves: {when}', 'निघणार: {when}', 'निकलेगा: {when}'), { when: dayTime(t.departure_ts) })}</p>
            <p className="text-base text-ink-muted">{w(l3('Arrives: {when}', 'पोहोचणार: {when}', 'पहुँचेगा: {when}'), { when: dayTime(t.arrival_ts) })}</p>
          </div>
          <div className="shrink-0 sm:text-right">
            <p className="text-2xl font-extrabold tabular-nums">{money(t.price_inr_per_q * qty)}</p>
            <p className="text-sm text-ink-muted">{w(l3('{rate} a quintal', '{rate} प्रति क्विंटल', '{rate} प्रति क्विंटल'), { rate: money(t.price_inr_per_q) })}</p>
          </div>
        </div>
        <p className={`mt-3 flex items-start gap-2 text-base ${ok ? 'text-ink-muted' : 'font-semibold text-brick'}`}>
          <Icon name={ok && t.compatibility === 'Compatible' ? 'check' : 'info'} className="mt-0.5 h-5 w-5 shrink-0" />
          {t.free_q < qty
            ? w(l3('Not enough space. Only {q} is free.', 'पुरेशी जागा नाही. फक्त {q} रिकामी.', 'जगह कम है। सिर्फ़ {q} खाली है।'), { q: weight(t.free_q) })
            : t.compatibility === 'Not recommended'
              ? w(l3('The other crop on this truck would harm yours.', 'ट्रकमधील दुसऱ्या पिकामुळे तुमचे पीक खराब होईल.', 'ट्रक की दूसरी फसल आपकी फसल को नुकसान पहुँचाएगी।'))
              : t.compatibility === 'Needs separate deck'
                ? w(l3('{crop} is also on this truck. Ask the driver to keep yours apart.', 'या ट्रकमध्ये {crop} पण आहे. तुमचे पीक वेगळे ठेवायला सांगा.', 'इस ट्रक में {crop} भी है। अपनी फसल अलग रखने को कहें।'), { crop: t.loaded_cargo.filter((x) => x.crop !== c.crop).map((x) => crop(x.crop)).join(', ') })
                : w(l3('Space for your crop: {q} free', 'तुमच्या पिकासाठी जागा आहे: {q} रिकामी', 'आपकी फसल के लिए जगह है: {q} खाली'), { q: weight(t.free_q) })}
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Button variant={main ? 'next' : 'primary'} size={main ? 'lg' : 'md'} disabled={!ok} onClick={() => { setError(null); setPicked(t); }} className="flex-1 sm:flex-none">
            {w(l3('Choose this truck', 'हा ट्रक निवडा', 'यह ट्रक चुनें'))}
          </Button>
        </div>
        <CallCard className="mt-4" name={t.driver_name} role={w(l3('Truck driver', 'ट्रक चालक', 'ट्रक ड्राइवर'))} phone={t.driver_phone} icon="truck" />
      </li>
    );
  };

  return (
    <div data-no-translate="true" className="sz-flow">
      <PageHeader
        backTo={`/crop/${c.lot_id}`}
        backLabel={w(l3('Back', 'मागे', 'पीछे'))}
        title={w(l3('Choose a truck', 'ट्रक निवडा', 'ट्रक चुनें'))}
        subtitle={
          goalName
            ? w(l3('To take {what} to {place}.', '{what} {place} येथे नेण्यासाठी.', '{what} को {place} ले जाने के लिए।'), { what: cropWeight(c.crop, qty), place: goalName })
            : w(l3('For {what}. You share the truck with other farmers, so it costs less.', '{what} साठी. इतर शेतकऱ्यांसोबत ट्रक वाटल्याने भाडे कमी.', '{what} के लिए। दूसरे किसानों के साथ ट्रक बाँटने से भाड़ा कम।'), { what: cropWeight(c.crop, qty) })
        }
      />

      {stop && goal && stop !== goal && goalName && there.length > 0 && (
        <p className="flex items-start gap-2 rounded-md bg-ochre-tint p-4 text-base text-ink">
          <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0 text-ochre" />
          {w(l3('These trucks go to {stop}. Call the driver first and ask if they can stop at {place}.', 'हे ट्रक {stop} ला जातात. {place} येथे थांबतील का ते आधी चालकाला फोन करून विचारा.', 'ये ट्रक {stop} जाते हैं। पहले ड्राइवर को फ़ोन करके पूछें कि क्या वे {place} रुकेंगे।'), { stop: placeName(lang, stop), place: goalName })}
        </p>
      )}

      {!trips && !failed && <SkeletonCard />}
      {!trips && failed && (
        <EmptyState title={w(l3('Trucks could not be loaded', 'ट्रक दिसू शकले नाहीत', 'ट्रक नहीं दिख सके'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />
      )}
      {trips && there.length === 0 && (
        <EmptyState
          title={stop ? w(l3('No shared truck to {place} right now', 'सध्या {place} ला जाणारा सामायिक ट्रक नाही', 'अभी {place} जाने वाला साझा ट्रक नहीं है'), { place: placeName(lang, stop) }) : w(l3('No shared truck right now', 'सध्या सामायिक ट्रक नाही', 'अभी साझा ट्रक नहीं है'))}
          description={w(l3('New trucks are added every day. You can also hire your own truck below.', 'रोज नवीन ट्रक येतात. खाली स्वतःचा ट्रकही ठरवू शकता.', 'रोज़ नए ट्रक जुड़ते हैं। नीचे अपना ट्रक भी ले सकते हैं।'))}
        />
      )}
      <ul className="space-y-4">{there.map(card)}</ul>

      <section className="sz-card p-4 sm:p-6">
        <h2 className="text-xl font-bold">{w(l3('Or hire a full truck', 'किंवा पूर्ण ट्रक ठरवा', 'या पूरा ट्रक लें'))}</h2>
        <p className="mt-1 text-base text-ink-muted">
          {w(l3('About {inr}. It goes only where you want. Call a truck company to fix the price.', 'सुमारे {inr}. तुम्हाला हवे तिथेच जातो. भाडे ठरवण्यासाठी ट्रक कंपनीला फोन करा.', 'लगभग {inr}। सिर्फ़ वहीं जाता है जहाँ आप चाहें। भाड़ा तय करने के लिए ट्रक कंपनी को फ़ोन करें।'), { inr: money(ownTruck) })}
        </p>
        <div className="mt-4 space-y-2.5">
          {companies.slice(0, 3).map((t) => <CallCard key={t.owner_id} name={t.name} role={[w(l3('Truck company', 'ट्रक कंपनी', 'ट्रक कंपनी')), t.village].filter(Boolean).join(' · ')} phone={t.phone} icon="truck" />)}
        </div>
      </section>

      {elsewhere.length > 0 && (
        <details className="group">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 text-xl font-bold">
            {w(l3('Trucks going to other places', 'इतर ठिकाणी जाणारे ट्रक', 'दूसरी जगह जाने वाले ट्रक'))}
            <Icon name="chevron-down" className="h-5 w-5 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="mt-2 space-y-4">{elsewhere.map(card)}</ul>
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
          title={w(l3('Book this truck?', 'हा ट्रक ठरवायचा?', 'यह ट्रक बुक करें?'))}
          message={
            <span data-no-translate="true">
              {w(l3('{name} will take {what} to {place}. The truck leaves {when}.', '{name} {what} {place} येथे नेतील. ट्रक निघणार: {when}.', '{name} {what} को {place} ले जाएँगे। ट्रक निकलेगा: {when}।'), { name: picked.driver_name, what: cropWeight(c.crop, qty), place: placeName(lang, picked.destination_id, picked.destination_id), when: dayTime(picked.departure_ts) })}
            </span>
          }
          details={
            <div data-no-translate="true">
              <MoneySum
                lines={[{ label: w(l3('{q} at {rate} a quintal', '{q}, {rate} प्रति क्विंटल', '{q}, {rate} प्रति क्विंटल'), { q: weight(qty), rate: money(picked.price_inr_per_q) }), inr: picked.price_inr_per_q * qty }]}
                total={picked.price_inr_per_q * qty}
                totalLabel={l3('You pay the driver', 'चालकाला द्यायचे', 'ड्राइवर को देना है')}
              />
              <p className="mt-3 text-base">{w(l3('Pay nothing now. You can cancel until your crop is picked up.', 'आता काही पैसे देऊ नका. पीक उचलेपर्यंत रद्द करता येते.', 'अभी कोई पैसा न दें। फसल उठने तक रद्द कर सकते हैं।'))}</p>
            </div>
          }
          confirmLabel={w(l3('Yes, book it', 'हो, ठरवा', 'हाँ, बुक करें'))}
          cancelLabel={w(l3('Go back', 'मागे जा', 'वापस जाएँ'))}
        />
      )}
    </div>
  );
};

/** Book a truck: which crop, which truck, check, done. */
export const TruckPage: React.FC = () => (
  <PickCrop
    question={l3('Which crop needs a truck?', 'कोणत्या पिकासाठी ट्रक हवा आहे?', 'किस फसल के लिए ट्रक चाहिए?')}
    none={l3('No crop needs a truck right now', 'सध्या कोणत्याही पिकासाठी ट्रकची गरज नाही', 'अभी किसी फसल के लिए ट्रक की ज़रूरत नहीं है')}
  >
    {(c) => <Trucks key={c.lot_id} c={c} />}
  </PickCrop>
);
