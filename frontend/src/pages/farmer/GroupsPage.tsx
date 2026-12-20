import React, { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { MoneySum } from '../../components/farm/MoneySum';
import { ChoiceTile } from '../../components/farm/Steps';
import { Button, ConfirmationDialog, EmptyState, ErrorState, Icon, Listen, PageHeader, SkeletonCard, ToastBanner, buttonClass } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { useLive } from '../../lib/crops';
import { placeName } from '../../lib/places';
import { l3, useWords, type L3 } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { CollectiveRecord } from '../../types/shelfzero';

const TRY = l3('It did not work. Please try again.', 'झाले नाही. पुन्हा प्रयत्न करा.', 'नहीं हुआ। फिर कोशिश करें।');
const TOWNS = ['APMC-PUNE', 'APMC-MUM', 'APMC-NSK', 'APMC-LSG'];
const ANSWER: Record<string, L3> = {
  CONSENTED: l3('Said yes', 'हो म्हणाले', 'हाँ कहा'),
  PENDING: l3('Not answered yet', 'अजून उत्तर नाही', 'अभी जवाब नहीं'),
  DECLINED: l3('Said no', 'नाही म्हणाले', 'ना कहा'),
  WITHDRAWN: l3('Left the group', 'गटातून बाहेर', 'समूह छोड़ा'),
};
const CLOSED = ['COMMITTED', 'SETTLED', 'CANCELLED'];

type Discovery = Awaited<ReturnType<typeof shelfZeroApi.discoverCollectives>>;
type Neighbour = Discovery['compatible_groups'][number]['lots'][number];

/** One group: who is in, what it saves, and what is asked of me. */
const GroupCard: React.FC<{ g: CollectiveRecord; me: string; reload: () => Promise<void>; say: (m: string) => void }> = ({ g, me, reload, say }) => {
  const { w, crop, cropWeight, weight, money, num, lang } = useWords();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leave, setLeave] = useState<string | null>(null);
  const mine = g.members.filter((m) => m.farmer_id === me);
  const live = g.members.filter((m) => m.consent_status === 'CONSENTED' || m.consent_status === 'PENDING');
  const waiting = g.members.filter((m) => m.consent_status === 'PENDING');
  const closed = CLOSED.includes(g.status);
  const ask = mine.some((m) => m.consent_status === 'PENDING') && !closed;
  const place = placeName(lang, g.destination_id, g.destination_id);
  const plan = g.route_plan;
  const next = g.status === 'CANCELLED'
    ? l3('This group was stopped.', 'हा गट थांबवला आहे.', 'यह समूह रोक दिया गया।')
    : closed
      ? l3('The truck is fixed. Follow your crop on its own page.', 'ट्रक ठरला आहे. पिकाच्या पानावर पुढे काय होते ते पहा.', 'ट्रक तय है। फसल के पेज पर आगे का हाल देखें।')
      : ask
        ? l3('They are waiting for your answer.', 'ते तुमच्या उत्तराची वाट पाहत आहेत.', 'वे आपके जवाब का इंतज़ार कर रहे हैं।')
        : waiting.length > 0
          ? l3('Waiting for {n} more farmers to answer.', 'आणखी {n} शेतकऱ्यांच्या उत्तराची वाट पाहत आहोत.', 'और {n} किसानों के जवाब का इंतज़ार है।')
          : plan?.vehicle_name
            ? l3('Everyone said yes. Your farmer company now fixes the truck.', 'सर्वांनी हो म्हटले. आता शेतकरी कंपनी ट्रक ठरवेल.', 'सबने हाँ कहा। अब किसान कंपनी ट्रक तय करेगी।')
            : l3('Everyone said yes. Next, find a truck.', 'सर्वांनी हो म्हटले. आता ट्रक शोधा.', 'सबने हाँ कहा। अब ट्रक ढूँढें।');

  const reply = async (lot: string, consent_status: 'CONSENTED' | 'DECLINED' | 'WITHDRAWN') => {
    setBusy(lot);
    setError(null);
    try {
      await shelfZeroApi.consentCollective(g.collective_id, { lot_id: lot, consent_status });
      say(consent_status === 'CONSENTED' ? w(l3('You joined the group.', 'तुम्ही गटात सामील झालात.', 'आप समूह में शामिल हो गए।')) : w(l3('Your crop is not in the group. It stays with you.', 'तुमचे पीक गटात नाही. ते तुमच्याकडेच आहे.', 'आपकी फसल समूह में नहीं है। वह आपके पास है।')));
      setLeave(null);
      await reload();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : w(TRY));
    } finally {
      setBusy(null);
    }
  };
  const findTruck = async () => {
    setBusy('truck');
    setError(null);
    try {
      await shelfZeroApi.planCollectiveTransport(g.collective_id, {});
      await reload();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : w(TRY));
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className={`sz-card p-4 sm:p-6 ${ask ? 'border-2 !border-ochre' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold leading-snug">{w(l3('{crop} to {place}', '{crop}, {place} साठी', '{crop}, {place} के लिए'), { crop: crop(g.crop), place })}</h2>
          <p className="text-base text-ink-muted">{w(l3('{n} farmers, {q} together', '{n} शेतकरी, एकूण {q}', '{n} किसान, कुल {q}'), { n: num(new Set(live.map((m) => m.farmer_id)).size), q: weight(live.reduce((s, m) => s + m.contributed_qty_q, 0)) })}</p>
        </div>
        <Listen compact text={w(next, { n: num(waiting.length) })} />
      </div>
      <p className={`mt-3 text-lg font-bold leading-snug ${ask ? 'text-ochre' : ''}`}>{w(next, { n: num(waiting.length) })}</p>
      {plan?.requires_reconsent && !closed && <p className="mt-1 text-base">{w(l3('The truck plan changed, so everyone is asked again.', 'ट्रकची योजना बदलली, म्हणून सर्वांना पुन्हा विचारले आहे.', 'ट्रक की योजना बदली, इसलिए सबसे फिर पूछा गया है।'))}</p>}
      {plan?.pooled_cost_per_q !== undefined && plan.unpooled_cost_per_q !== undefined && (
        <p className="mt-3 rounded-md bg-moss-tint p-3 text-base">
          {w(l3('Truck alone: {a} a quintal. Together: {b} a quintal.', 'एकट्याने ट्रक: {a} प्रति क्विंटल. एकत्र: {b} प्रति क्विंटल.', 'अकेले ट्रक: {a} प्रति क्विंटल। साथ में: {b} प्रति क्विंटल।'), { a: money(plan.unpooled_cost_per_q), b: money(plan.pooled_cost_per_q) })}
        </p>
      )}
      {error && <div className="mt-3"><ErrorState message={error} /></div>}

      {mine.map((m) => (
        <div key={m.member_id} className="mt-4 border-t border-border pt-4">
          <p className="text-base font-bold">{w(l3('Your part: {what}', 'तुमचा वाटा: {what}', 'आपका हिस्सा: {what}'), { what: cropWeight(g.crop, m.contributed_qty_q) })}</p>
          {m.expected_net_inr > 0 && m.consent_status !== 'DECLINED' && m.consent_status !== 'WITHDRAWN' && (
            <MoneySum
              className="mt-2"
              lines={[
                { label: w(l3('Price, about', 'किंमत, सुमारे', 'कीमत, लगभग')), inr: m.expected_gross_inr },
                { label: w(l3('Your part of the truck', 'ट्रकमधील तुमचा वाटा', 'ट्रक में आपका हिस्सा')), inr: m.expected_transport_inr, minus: true },
                ...(m.expected_other_fees_inr > 0 ? [{ label: w(l3('Other costs', 'इतर खर्च', 'अन्य ख़र्च')), inr: m.expected_other_fees_inr, minus: true }] : []),
              ]}
              total={m.expected_net_inr}
              note={w(l3('This is an estimate. The price is fixed when the crop is sold.', 'हा अंदाज आहे. विक्रीच्या वेळी किंमत ठरते.', 'यह अंदाज़ा है। कीमत बिकते समय तय होती है।'))}
            />
          )}
          {!closed && m.consent_status === 'PENDING' && (
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <Button variant="next" size="lg" loading={busy === m.lot_id} onClick={() => void reply(m.lot_id, 'CONSENTED')}>{w(l3('Yes, join', 'हो, सामील करा', 'हाँ, शामिल करें'))}</Button>
              <Button size="lg" disabled={busy === m.lot_id} onClick={() => void reply(m.lot_id, 'DECLINED')}>{w(l3('No', 'नाही', 'नहीं'))}</Button>
            </div>
          )}
          {!closed && m.consent_status === 'CONSENTED' && <Button className="mt-3" variant="ghost" onClick={() => setLeave(m.lot_id)}>{w(l3('Leave this group', 'गटातून बाहेर पडा', 'समूह छोड़ें'))}</Button>}
          {!closed && (m.consent_status === 'DECLINED' || m.consent_status === 'WITHDRAWN') && <Button className="mt-3" loading={busy === m.lot_id} onClick={() => void reply(m.lot_id, 'CONSENTED')}>{w(l3('Join after all', 'तरीही सामील व्हा', 'फिर भी शामिल हों'))}</Button>}
          {closed && g.status !== 'CANCELLED' && <Link to={`/crop/${m.lot_id}`} className={`mt-3 ${buttonClass({ variant: 'primary' })}`}>{w(l3('See where my crop is', 'माझे पीक कुठे आहे ते पहा', 'देखें मेरी फसल कहाँ है'))}</Link>}
        </div>
      ))}

      {!closed && waiting.length === 0 && live.length > 0 && !plan?.vehicle_name && <Button className="mt-4" variant="next" size="lg" fullWidth loading={busy === 'truck'} onClick={() => void findTruck()}>{w(l3('Find a truck', 'ट्रक शोधा', 'ट्रक ढूँढें'))}</Button>}

      <details className="group mt-4 border-t border-border pt-2">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 text-base font-bold">
          {w(l3('Who is in this group', 'गटात कोण आहे', 'समूह में कौन है'))}
          <Icon name="chevron-down" className="h-5 w-5 transition-transform group-open:rotate-180" />
        </summary>
        <ul className="divide-y divide-border">
          {g.members.map((m) => (
            <li key={m.member_id} className="flex items-baseline justify-between gap-4 py-2.5 text-base">
              <span><b>{m.farmer_id === me ? w(l3('You', 'तुम्ही', 'आप')) : m.farmer_name}</b> · {weight(m.contributed_qty_q)}</span>
              <span className={`text-right ${m.consent_status === 'CONSENTED' ? 'font-semibold text-moss' : 'text-ink-muted'}`}>{w(ANSWER[m.consent_status])}</span>
            </li>
          ))}
        </ul>
      </details>
      {leave && (
        <ConfirmationDialog open variant="danger" loading={busy === leave} error={error} onClose={() => setLeave(null)} onConfirm={() => void reply(leave, 'WITHDRAWN')} title={w(l3('Leave this group?', 'गटातून बाहेर पडायचे?', 'समूह छोड़ें?'))} message={<span data-no-translate="true">{w(l3('Your crop stays with you. The others may pay more for the truck.', 'पीक तुमच्याकडेच राहील. इतरांना ट्रकसाठी जास्त पैसे लागू शकतात.', 'फसल आपके पास रहेगी। दूसरों को ट्रक के लिए ज़्यादा देना पड़ सकता है।'))}</span>} confirmLabel={w(l3('Yes, leave', 'हो, बाहेर पडा', 'हाँ, छोड़ें'))} cancelLabel={w(l3('Stay', 'राहा', 'रहें'))} />
      )}
    </li>
  );
};

/** Start a group: my crop, neighbours, where to. */
const NewGroup: React.FC<{ d: Discovery; me: string; done: (m: string) => Promise<void>; onBack: () => void }> = ({ d, me, done, onBack }) => {
  const { w, crop, cropWeight, weight, timeLeft, money, lang } = useWords();
  const all = d.compatible_groups.flatMap((g) => g.lots);
  const own = all.filter((l) => l.farmer_id === me);
  const [mine, setMine] = useState<Neighbour | null>(own.length === 1 ? own[0] : null);
  const [others, setOthers] = useState<string[]>([]);
  const [dest, setDest] = useState<string | null>(null);
  const [buyer, setBuyer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const near = mine ? all.filter((l) => l.lot_id !== mine.lot_id && l.crop === mine.crop && (l.grade === 'C') === (mine.grade === 'C')) : [];
  const picked = near.filter((l) => others.includes(l.lot_id));
  const total = (mine?.available_qty_q ?? 0) + picked.reduce((s, l) => s + l.available_qty_q, 0);
  const demands = d.open_buyer_demands.filter((x) => x.crop === mine?.crop);
  const demand = demands.find((x) => x.demand_id === buyer);
  const going = demand?.destination_id ?? dest ?? (mine && TOWNS.includes(mine.destination_id) ? mine.destination_id : TOWNS[0]);
  const biggest = Math.max(0, ...d.available_vehicles.map((v) => v.capacity_q));
  const tooMuch = biggest > 0 && total > biggest;

  const create = async () => {
    if (!mine) return;
    setBusy(true);
    setError(null);
    try {
      await shelfZeroApi.createCollective({
        title: `${mine.crop[0].toUpperCase()}${mine.crop.slice(1)} to ${placeName('en', going, going)}`,
        destination_id: going,
        buyer_demand_id: demand?.demand_id,
        buyer_id: demand?.buyer_id,
        members: [mine, ...picked].map((l) => ({ lot_id: l.lot_id })),
      });
      await done(picked.some((l) => l.farmer_id !== me) ? w(l3('We asked your neighbours. Their answers will show here.', 'शेजाऱ्यांना विचारले आहे. त्यांची उत्तरे इथे दिसतील.', 'पड़ोसियों से पूछ लिया है। उनके जवाब यहीं दिखेंगे।')) : w(l3('Your group is ready.', 'तुमचा गट तयार आहे.', 'आपका समूह तैयार है।')));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : w(TRY));
      setBusy(false);
    }
  };

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <button type="button" onClick={onBack} className="-ml-2 inline-flex min-h-[44px] items-center gap-1.5 self-start rounded-sm px-2 text-sm font-semibold text-ink-muted hover:text-ink"><Icon name="arrow-left" className="h-5 w-5" />{w(l3('Back', 'मागे', 'पीछे'))}</button>
      <h1 className="sz-display text-3xl sm:text-4xl">{w(l3('Share a truck', 'ट्रक वाटून घ्या', 'ट्रक साझा करें'))}</h1>
      {own.length === 0 ? (
        <EmptyState title={w(l3('You have no crop that can join a group now', 'सध्या गटात घेता येईल असे पीक नाही', 'अभी समूह में जोड़ने लायक फसल नहीं है'))} action={<Link to="/add" className={buttonClass({ variant: 'next', size: 'lg' })}>{w(l3('Add a harvest', 'नवीन पीक जोडा', 'नई फसल जोड़ें'))}</Link>} />
      ) : (
        <>
          {own.length > 1 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">{w(l3('Your crop', 'तुमचे पीक', 'आपकी फसल'))}</h2>
              <div className="space-y-2.5">{own.map((l) => <ChoiceTile key={l.lot_id} selected={mine?.lot_id === l.lot_id} title={cropWeight(l.crop, l.available_qty_q)} onClick={() => { setMine(l); setOthers([]); setBuyer(null); }} />)}</div>
            </section>
          )}
          {mine && (
            <>
              <section>
                <h2 className="mb-1 text-xl font-bold">{w(l3('Who do you want to ask?', 'कोणाला विचारायचे?', 'किससे पूछना है?'))}</h2>
                <p className="mb-3 text-base text-ink-muted">{w(l3('These crops can travel with your {crop}. Each farmer says yes or no.', 'ही पिके तुमच्या {crop} सोबत जाऊ शकतात. प्रत्येक शेतकरी हो किंवा नाही सांगतो.', 'ये फसलें आपके {crop} के साथ जा सकती हैं। हर किसान हाँ या ना कहता है।'), { crop: crop(mine.crop) })}</p>
                {near.length === 0 ? (
                  <ToastBanner tone="info" message={w(l3('No neighbour has {crop} ready right now. Try again tomorrow.', 'सध्या शेजाऱ्यांकडे {crop} तयार नाही. उद्या पुन्हा पहा.', 'अभी किसी पड़ोसी के पास {crop} तैयार नहीं है। कल फिर देखें।'), { crop: crop(mine.crop) })} />
                ) : (
                  <div className="space-y-2.5">
                    {near.map((l) => (
                      <ChoiceTile key={l.lot_id} icon="user" selected={others.includes(l.lot_id)} title={l.farmer_id === me ? w(l3('Your other crop', 'तुमचे दुसरे पीक', 'आपकी दूसरी फसल')) : l.farmer_name} note={[l.village, weight(l.available_qty_q), timeLeft(l.effective_rsl_hours)].filter(Boolean).join(' · ')} onClick={() => setOthers(others.includes(l.lot_id) ? others.filter((x) => x !== l.lot_id) : [...others, l.lot_id])} />
                    ))}
                  </div>
                )}
              </section>
              {picked.length > 0 && (
                <>
                  <section>
                    <h2 className="mb-3 text-xl font-bold">{w(l3('Where should the truck go?', 'ट्रक कुठे जायला हवा?', 'ट्रक कहाँ जाए?'))}</h2>
                    <div className="grid grid-cols-2 gap-2.5">{TOWNS.map((id) => <ChoiceTile key={id} title={placeName(lang, id)} selected={!demand && going === id} onClick={() => { setDest(id); setBuyer(null); }} />)}</div>
                    {demands.length > 0 && (
                      <>
                        <h3 className="mb-3 mt-5 text-lg font-bold">{w(l3('Or to a buyer who wants {crop}', 'किंवा {crop} हवा असलेल्या खरेदीदाराकडे', 'या {crop} चाहने वाले खरीदार के पास'), { crop: crop(mine.crop) })}</h3>
                        <div className="space-y-2.5">{demands.slice(0, 4).map((x) => <ChoiceTile key={x.demand_id} icon="store" title={x.buyer_name} selected={buyer === x.demand_id} note={w(l3('Wants {q}, pays up to {rate} a quintal', '{q} हवे, {rate} प्रति क्विंटलपर्यंत', '{q} चाहिए, {rate} प्रति क्विंटल तक'), { q: weight(x.qty_q), rate: money(x.max_price_inr_q) })} onClick={() => setBuyer(buyer === x.demand_id ? null : x.demand_id)} />)}</div>
                      </>
                    )}
                  </section>
                  {tooMuch && <ToastBanner tone="warn" message={w(l3('{q} is too much for one truck. The biggest takes {max}.', '{q} एका ट्रकसाठी जास्त आहे. सर्वात मोठा ट्रक {max} नेतो.', '{q} एक ट्रक के लिए ज़्यादा है। सबसे बड़ा ट्रक {max} ले जाता है।'), { q: weight(total), max: weight(biggest) })} />}
                  {error && <ErrorState message={error} />}
                  <Button variant="next" size="lg" fullWidth loading={busy} disabled={tooMuch} onClick={() => void create()}>{w(l3('Ask them', 'त्यांना विचारा', 'उनसे पूछें'))}</Button>
                  <p className="text-center text-base text-ink-muted">{w(l3('{q} together. Nothing is final until everyone says yes.', 'एकूण {q}. सर्वांनी हो म्हणेपर्यंत काहीही पक्के नाही.', 'कुल {q}। जब तक सब हाँ न कहें, कुछ पक्का नहीं।'), { q: weight(total) })}</p>
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

/** Farmer groups: fill one truck with neighbours and pay less each. */
export const GroupsPage: React.FC = () => {
  const { w } = useWords();
  const { activeFarmerId, refreshState } = useShelfZeroState();
  const me = activeFarmerId ?? '';
  const load = useCallback(async () => {
    const [list, discovery] = await Promise.all([shelfZeroApi.listCollectives(), shelfZeroApi.discoverCollectives()]);
    return { list, discovery };
  }, []);
  const { data, failed, reload } = useLive(load);
  const [making, setMaking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  if (data && making)
    return <NewGroup d={data.discovery} me={me} onBack={() => setMaking(false)} done={async (m) => { await reload(); await refreshState().catch(() => undefined); setNotice(m); setMaking(false); }} />;
  const groups = (data?.list ?? []).filter((g) => g.members.some((m) => m.farmer_id === me));
  const need = (g: CollectiveRecord) => Number(g.members.some((m) => m.farmer_id === me && m.consent_status === 'PENDING') && !CLOSED.includes(g.status));
  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader title={w(l3('Farmer groups', 'शेतकरी गट', 'किसान समूह'))} subtitle={w(l3('Fill one truck with your neighbours. Everyone pays less.', 'शेजाऱ्यांसोबत एक ट्रक भरा. सर्वांचा खर्च कमी होतो.', 'पड़ोसियों के साथ एक ट्रक भरें। सबका ख़र्च कम होता है।'))} />
      {notice && <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}
      {!data && !failed && <SkeletonCard />}
      {!data && failed && <EmptyState title={w(l3('Groups could not be loaded', 'गट दिसू शकले नाहीत', 'समूह नहीं दिख सके'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />}
      {data && (groups.length === 0 ? (
        <EmptyState title={w(l3('You are not in a group yet', 'तुम्ही अजून गटात नाही', 'आप अभी किसी समूह में नहीं हैं'))} description={w(l3('Ask neighbours who grow the same crop to share a truck.', 'तेच पीक असलेल्या शेजाऱ्यांना ट्रक वाटून घ्यायला विचारा.', 'वही फसल उगाने वाले पड़ोसियों से ट्रक साझा करने को कहें।'))} action={<Button variant="next" size="lg" onClick={() => setMaking(true)}>{w(l3('Start a group', 'गट सुरू करा', 'समूह शुरू करें'))}</Button>} />
      ) : (
        <>
          <ul className="space-y-4">{[...groups].sort((a, b) => need(b) - need(a) || b.created_at.localeCompare(a.created_at)).map((g) => <GroupCard key={g.collective_id} g={g} me={me} reload={reload} say={setNotice} />)}</ul>
          <Button size="lg" onClick={() => setMaking(true)}><Icon name="plus" className="h-5 w-5" />{w(l3('Start another group', 'आणखी एक गट सुरू करा', 'एक और समूह शुरू करें'))}</Button>
        </>
      ))}
    </div>
  );
};
