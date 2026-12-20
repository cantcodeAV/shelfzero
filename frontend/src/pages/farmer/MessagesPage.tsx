import React, { useCallback, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChoiceTile } from '../../components/farm/Steps';
import { Button, EmptyState, Icon, Listen, PageHeader, SkeletonCard, ToastBanner } from '../../components/ui';
import type { IconName } from '../../components/ui';
import { useLive, useMyCrops, type CropPart, type CropView } from '../../lib/crops';
import { partTitle } from '../../lib/cropWords';
import { l3, useWords, type L3 } from '../../lib/words';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';

const KIND: Record<string, { icon: IconName; label: L3 }> = {
  farmer_answer: { icon: 'user', label: l3('Someone asks for my crop', 'माझे पीक कोणी मागितले', 'किसी ने मेरी फसल माँगी') },
  buyer_offer_order: { icon: 'store', label: l3('Sales and buyers', 'विक्री आणि खरेदीदार', 'बिक्री और खरीदार') },
  settlement_update: { icon: 'rupee', label: l3('Money', 'पैसे', 'पैसे') },
  storage_booking_update: { icon: 'warehouse', label: l3('Cold storage', 'शीतगृह', 'कोल्ड स्टोरेज') },
  transport_update: { icon: 'truck', label: l3('Trucks', 'ट्रक', 'ट्रक') },
  trip_disruption: { icon: 'route', label: l3('Truck delays', 'ट्रकला उशीर', 'ट्रक में देरी') },
  lot_freshness_risk: { icon: 'clock', label: l3('Crop getting old', 'पीक जुने होत आहे', 'फसल पुरानी हो रही है') },
  surplus_rescue_opportunity: { icon: 'alert', label: l3('Crop about to spoil', 'पीक खराब होणार', 'फसल खराब होने वाली') },
  storage_condition_warning: { icon: 'thermometer', label: l3('Cold room problems', 'शीतगृहातील अडचण', 'कोल्ड रूम की दिक्कत') },
  collective_consent_request: { icon: 'users', label: l3('Groups and selling together', 'गट आणि एकत्र विक्री', 'समूह और मिलकर बेचना') },
  weather_warning: { icon: 'cloud', label: l3('Weather', 'हवामान', 'मौसम') },
  administrative_incident: { icon: 'info', label: l3('From ShelfZero', 'ShelfZero कडून', 'ShelfZero की ओर से') },
};
const REASONS: { id: string; icon: IconName; text: L3 }[] = [
  { id: 'money_less', icon: 'rupee', text: l3('The money is less than agreed', 'ठरलेल्यापेक्षा कमी पैसे', 'तय से कम पैसे') },
  { id: 'money_late', icon: 'clock', text: l3('The money has not come', 'पैसे आले नाहीत', 'पैसे नहीं आए') },
  { id: 'weight', icon: 'scale', text: l3('The weight is wrong', 'वजन चुकीचे आहे', 'वज़न गलत है') },
  { id: 'not_come', icon: 'truck', text: l3('Nobody came for my crop', 'पीक न्यायला कोणी आले नाही', 'फसल लेने कोई नहीं आया') },
  { id: 'damaged', icon: 'alert', text: l3('My crop was damaged', 'माझ्या पिकाचे नुकसान झाले', 'मेरी फसल खराब कर दी') },
  { id: 'other', icon: 'message', text: l3('Something else', 'इतर काहीतरी', 'कुछ और') },
];
const DISPUTE: Record<string, L3> = {
  OPEN: l3('Sent. ShelfZero will look at it.', 'पाठवले. ShelfZero तपासेल.', 'भेज दिया। ShelfZero देखेगा।'),
  UNDER_REVIEW: l3('ShelfZero is checking it.', 'ShelfZero तपासत आहे.', 'ShelfZero जाँच रहा है।'),
  ESCALATED: l3('A senior person is checking it.', 'वरिष्ठ व्यक्ती तपासत आहे.', 'वरिष्ठ व्यक्ति जाँच रहे हैं।'),
  RESOLVED: l3('Solved.', 'सुटले.', 'हल हो गया।'),
};

type Tab = 'all' | 'problem' | 'settings';
type Row = Record<string, any>;

const Feed: React.FC = () => {
  const { w, lang, dayTime } = useWords();
  const navigate = useNavigate();
  const load = useCallback(() => shelfZeroApi.getNotifications({}), []);
  const { data, failed, reload } = useLive(load);
  const [busy, setBusy] = useState<string | null>(null);
  if (!data)
    return failed ? (
      <EmptyState title={w(l3('Messages could not be loaded', 'संदेश दिसू शकले नाहीत', 'संदेश नहीं दिख सके'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />
    ) : (
      <SkeletonCard />
    );
  const rows = data.notifications.filter((n) => n.status !== 'RESOLVED' && n.status !== 'EXPIRED');
  if (rows.length === 0) return <EmptyState title={w(l3('No messages', 'संदेश नाहीत', 'कोई संदेश नहीं'))} description={w(l3('News about your crops will show here.', 'तुमच्या पिकांची बातमी इथे दिसेल.', 'आपकी फसलों की ख़बर यहाँ दिखेगी।'))} />;
  const text = (n: Row): string => String((lang === 'mr' ? n.message_mr : lang === 'hi' ? n.message_hi : n.message) || n.message || '');
  const open = async (n: Row) => {
    setBusy(n.notification_id);
    await shelfZeroApi.updateNotification(n.notification_id, { read: true }).catch(() => undefined);
    setBusy(null);
    if (n.action_url) navigate(String(n.action_url));
    else void reload();
  };
  const remove = async (n: Row) => {
    setBusy(n.notification_id);
    await shelfZeroApi.updateNotification(n.notification_id, { read: true, archive: true }).catch(() => undefined);
    await reload();
    setBusy(null);
  };
  return (
    <ul className="space-y-3">
      {rows.map((n) => {
        const k = KIND[n.category] ?? KIND.administrative_incident;
        const fresh = !n.read_at;
        return (
          <li key={n.notification_id} className={`sz-card p-4 sm:p-5 ${fresh ? '!border-moss' : ''}`}>
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-soil-tint text-soil"><Icon name={k.icon} className="h-6 w-6" /></span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
                  {fresh && <span className="font-bold text-moss">{w(l3('New', 'नवीन', 'नया'))}</span>}
                  <span>{w(k.label)}</span>
                  <span>{dayTime(n.created_at)}</span>
                </p>
                <p className={`mt-1 text-base leading-snug sm:text-lg ${fresh ? 'font-bold' : ''}`}>{text(n)}</p>
              </div>
              <Listen compact text={text(n)} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2 sm:pl-16">
              <Button variant={fresh ? 'primary' : 'secondary'} disabled={busy === n.notification_id} onClick={() => void open(n)}>{n.action_url ? w(l3('Open', 'उघडा', 'खोलें')) : w(l3('I read it', 'वाचले', 'पढ़ लिया'))}</Button>
              <Button variant="ghost" disabled={busy === n.notification_id} onClick={() => void remove(n)}>{w(l3('Remove', 'काढा', 'हटाएँ'))}</Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
};

const Problem: React.FC<{ startWith: string | null }> = ({ startWith }) => {
  const t = useWords();
  const { w, cropWeight, dayIn } = t;
  const { data: crops } = useMyCrops();
  const load = useCallback(() => shelfZeroApi.listDisputes(), []);
  const { data: sent, reload } = useLive(load);
  const [pick, setPick] = useState<string | null>(startWith);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const deals: { c: CropView; p: CropPart }[] = (crops ?? []).flatMap((c) => c.parts.filter((p) => p.with).map((p) => ({ c, p })));
  const deal = deals.find((d) => d.p.part_id === pick);

  const send = async () => {
    const why = REASONS.find((r) => r.id === reason);
    if (!deal || !why) return;
    setBusy(true);
    setResult(null);
    const [kind, ...rest] = deal.p.part_id.split(':');
    const con = kind === 'sale' ? rest.join(':') : '';
    const about = `${deal.c.lot_id}, ${deal.p.qty_q} quintal ${deal.c.crop}, with ${deal.p.with?.name ?? ''}`;
    try {
      await shelfZeroApi.createDispute({
        order_id: con ? undefined : deal.p.part_id,
        consignment_id: con || undefined,
        against_org_id: deal.p.with?.id || undefined,
        reason: `${why.text.en}. ${note.trim() ? `${note.trim()}. ` : ''}(${about})`.slice(0, 500),
      });
      setPick(null);
      setReason(null);
      setNote('');
      setResult({ ok: true, text: w(l3('Your complaint was sent. The answer will show here.', 'तुमची तक्रार पाठवली. उत्तर इथे दिसेल.', 'आपकी शिकायत भेज दी। जवाब यहीं दिखेगा।')) });
      await reload();
    } catch {
      setResult({ ok: false, text: w(l3('It was not sent. Please try again.', 'पाठवले गेले नाही. पुन्हा प्रयत्न करा.', 'नहीं भेजा गया। फिर कोशिश करें।')) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {result && <ToastBanner tone={result.ok ? 'success' : 'warn'} message={result.text} onDismiss={() => setResult(null)} />}
      <section>
        <h2 className="mb-3 text-xl font-bold">{w(l3('What is the problem about?', 'अडचण कशाबद्दल आहे?', 'दिक्कत किस बारे में है?'))}</h2>
        {crops && deals.length === 0 ? (
          <EmptyState title={w(l3('You have no sale, truck or storage yet', 'अजून विक्री, ट्रक किंवा शीतगृह नाही', 'अभी कोई बिक्री, ट्रक या स्टोरेज नहीं है'))} />
        ) : deal ? (
          <ChoiceTile selected title={cropWeight(deal.c.crop, deal.p.qty_q)} note={partTitle(t, deal.p)} right={<span className="text-sm font-semibold text-ink-muted">{w(l3('Change', 'बदला', 'बदलें'))}</span>} onClick={() => setPick(null)} />
        ) : (
          <div className="space-y-2.5">
            {deals.map(({ c, p }) => <ChoiceTile key={`${c.lot_id}/${p.part_id}`} title={cropWeight(c.crop, p.qty_q)} note={partTitle(t, p)} onClick={() => setPick(p.part_id)} />)}
          </div>
        )}
      </section>
      {deal && (
        <section>
          <h2 className="mb-3 text-xl font-bold">{w(l3('What went wrong?', 'काय चुकले?', 'क्या गलत हुआ?'))}</h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {REASONS.map((r) => <ChoiceTile key={r.id} icon={r.icon} title={w(r.text)} selected={reason === r.id} onClick={() => setReason(r.id)} />)}
          </div>
          {reason && (
            <>
              <label className="mt-4 block text-base font-semibold">
                {w(l3('Tell us more (if you want)', 'आणखी सांगा (हवे असल्यास)', 'और बताएँ (अगर चाहें)'))}
                <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} className="mt-1.5 w-full rounded-md border border-border-strong bg-surface p-3 text-base font-normal" />
              </label>
              <Button className="mt-3" variant="next" size="lg" fullWidth loading={busy} onClick={() => void send()}>{w(l3('Send my complaint', 'तक्रार पाठवा', 'शिकायत भेजें'))}</Button>
            </>
          )}
        </section>
      )}
      {sent && sent.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">{w(l3('Your complaints', 'तुमच्या तक्रारी', 'आपकी शिकायतें'))}</h2>
          <ul className="sz-card divide-y divide-border px-4 sm:px-6">
            {sent.map((d) => {
              const why = REASONS.find((r) => String(d.reason).startsWith(r.text.en));
              return (
                <li key={d.dispute_id} className="py-3.5">
                  <p className="text-base font-bold">{why ? w(why.text) : String(d.reason)}</p>
                  <p className={`text-base ${d.status === 'RESOLVED' ? 'font-semibold text-moss' : 'text-ink-muted'}`}>{w(DISPUTE[d.status] ?? DISPUTE.OPEN)} {w(l3('Sent {day}', 'पाठवले: {day}', 'भेजा: {day}'), { day: dayIn(d.created_at) })}</p>
                  {d.resolution_notes && <p className="mt-1 text-base">{w(l3('Answer', 'उत्तर', 'जवाब'))}: {d.resolution_notes}</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
};

const PinCard: React.FC = () => {
  const { w } = useWords();
  const { authSession } = useShelfZeroState();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (authSession?.is_demo) return null;

  const digits = (s: string, max: number) => s.replace(/\D+/g, '').slice(0, max);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const mobile = digits(phone, 12).replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setMsg({ ok: false, text: w(l3('Please enter your 10-digit mobile number.', 'कृपया तुमचा १० अंकी मोबाईल नंबर टाका.', 'कृपया अपना 10 अंकों का मोबाइल नंबर लिखें।')) });
      return;
    }
    if (!/^\d{6}$/.test(pin) || pin !== pinAgain) {
      setMsg({ ok: false, text: w(l3('Type the same 6-digit PIN twice.', '६ अंकी पिन दोनदा सारखाच टाका.', '6 अंकों का पिन दो बार एक जैसा डालें।')) });
      return;
    }
    setBusy(true);
    try {
      const res = await shelfZeroApi.setFarmerPin(pin, mobile);
      setPhone('');
      setPin('');
      setPinAgain('');
      setMsg({
        ok: true,
        text: w(
          l3('Saved. Next time sign in with your mobile ending in {last4} and this PIN.', 'जतन झाले. पुढच्या वेळी {last4} ने संपणारा नंबर आणि हा पिन वापरा.', 'सहेजा गया। अगली बार {last4} वाले मोबाइल नंबर और इस पिन से साइन इन करें।'),
          { last4: res.phone_last4 },
        ),
      });
    } catch (err: unknown) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : w(l3('Could not save your PIN. Please try again.', 'पिन जतन झाला नाही. पुन्हा प्रयत्न करा.', 'पिन सहेजा नहीं जा सका। फिर कोशिश करें।')) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sz-card p-4 sm:p-6">
      <h2 className="text-xl font-bold">{w(l3('Mobile number and PIN', 'मोबाईल नंबर आणि पिन', 'मोबाइल नंबर और पिन'))}</h2>
      <p className="mt-1 text-base text-ink-muted">
        {w(l3('Set or change your 6-digit PIN so you can sign in without email.', 'ईमेलशिवाय आत येण्यासाठी ६ अंकी पिन ठरवा किंवा बदला.', 'बिना ईमेल साइन इन के लिए अपना 6 अंकों का पिन सेट करें या बदलें।'))}
      </p>
      {msg && <ToastBanner className="mt-3" tone={msg.ok ? 'success' : 'warn'} message={msg.text} onDismiss={() => setMsg(null)} />}
      <form onSubmit={(e) => void save(e)} className="mt-4 space-y-3">
        <label className="block text-base font-semibold">
          {w(l3('Mobile number', 'मोबाईल नंबर', 'मोबाइल नंबर'))}
          <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(digits(e.target.value, 12))} placeholder="9876543210" className="mt-1 min-h-[48px] w-full rounded-md border border-border-strong bg-surface px-3 text-base font-normal" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-base font-semibold">
            {w(l3('New 6-digit PIN', 'नवीन ६ अंकी पिन', 'नया 6 अंकों का पिन'))}
            <input type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(digits(e.target.value, 6))} placeholder="••••••" className="mt-1 min-h-[48px] w-full rounded-md border border-border-strong bg-surface px-3 text-lg tracking-[0.25em]" />
          </label>
          <label className="block text-base font-semibold">
            {w(l3('Type PIN again', 'पिन पुन्हा टाका', 'पिन फिर से डालें'))}
            <input type="password" inputMode="numeric" maxLength={6} value={pinAgain} onChange={(e) => setPinAgain(digits(e.target.value, 6))} placeholder="••••••" className="mt-1 min-h-[48px] w-full rounded-md border border-border-strong bg-surface px-3 text-lg tracking-[0.25em]" />
          </label>
        </div>
        <Button type="submit" variant="primary" size="lg" loading={busy}>{w(l3('Save mobile and PIN', 'नंबर आणि पिन जतन करा', 'नंबर और पिन सहेजें'))}</Button>
      </form>
    </section>
  );
};

const Settings: React.FC = () => {
  const { w, lang, cropWeight } = useWords();
  const load = useCallback(() => shelfZeroApi.getNotificationPreferences(), []);
  const { data, reload } = useLive(load);
  const { data: crops } = useMyCrops();
  const [busy, setBusy] = useState<string | null>(null);
  const flip = async (p: Row) => {
    setBusy(p.category);
    await shelfZeroApi
      .updateNotificationPreference({ category: p.category, in_app_enabled: !p.in_app_enabled, min_priority: p.min_priority, external_opt_in: Boolean(p.external_opt_in), preferred_language: lang })
      .catch(() => undefined);
    await reload();
    setBusy(null);
  };
  if (!data) return <SkeletonCard />;
  return (
    <div className="space-y-6">
      <section className="sz-card p-4 sm:p-6">
        <h2 className="text-xl font-bold">{w(l3('Messages I want', 'मला हवे असलेले संदेश', 'जो संदेश मुझे चाहिए'))}</h2>
        <div className="mt-2 divide-y divide-border">
          {data.filter((p) => KIND[p.category]).map((p) => (
            <button key={p.category} type="button" role="switch" aria-checked={Boolean(p.in_app_enabled)} disabled={busy === p.category} onClick={() => void flip(p)} className="flex min-h-[60px] w-full items-center gap-4 text-left disabled:opacity-60">
              <Icon name={KIND[p.category].icon} className="h-6 w-6 shrink-0 text-soil" />
              <span className="min-w-0 flex-1 text-base font-semibold">{w(KIND[p.category].label)}</span>
              <span className="text-sm text-ink-muted">{p.in_app_enabled ? w(l3('On', 'चालू', 'चालू')) : w(l3('Off', 'बंद', 'बंद'))}</span>
              <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${p.in_app_enabled ? 'bg-moss' : 'bg-border-strong'}`}><span className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-surface transition-transform ${p.in_app_enabled ? 'translate-x-6' : ''}`} /></span>
            </button>
          ))}
        </div>
      </section>
      {(crops ?? []).length > 0 && (
        <section className="sz-card p-4 sm:p-6">
          <h2 className="text-xl font-bold">{w(l3('My privacy', 'माझी गोपनीयता', 'मेरी निजता'))}</h2>
          <p className="mt-1 text-base text-ink-muted">{w(l3('Choose for each crop if buyers see your name and village.', 'खरेदीदारांना तुमचे नाव आणि गाव दिसावे का ते प्रत्येक पिकासाठी ठरवा.', 'हर फसल के लिए तय करें कि खरीदार को आपका नाम और गाँव दिखे या नहीं।'))}</p>
          <ul className="mt-2 divide-y divide-border">
            {(crops ?? []).map((c) => (
              <li key={c.lot_id}><Link to={`/passport/${c.lot_id}`} className="flex min-h-[56px] items-center justify-between gap-4 text-base font-semibold hover:underline">{cropWeight(c.crop, c.qty_q)}<Icon name="chevron-right" className="h-5 w-5 text-ink-muted" /></Link></li>
            ))}
          </ul>
        </section>
      )}
      <PinCard />
      <Link to="/notifications?full=1" className="inline-flex min-h-[44px] items-center text-base font-semibold text-ink-muted underline underline-offset-4 hover:text-ink">{w(l3('See the log of everything done in my name', 'माझ्या नावाने झालेल्या सर्व गोष्टींची नोंद पहा', 'मेरे नाम से हुए हर काम का रिकॉर्ड देखें'))}</Link>
    </div>
  );
};

/** Messages, complaints and settings for a farmer. */
export const MessagesPage: React.FC = () => {
  const { w } = useWords();
  const [params] = useSearchParams();
  const problem = params.get('problem');
  const [tab, setTab] = useState<Tab>(problem !== null ? 'problem' : 'all');
  const tabs: { id: Tab; label: L3 }[] = [
    { id: 'all', label: l3('Messages', 'संदेश', 'संदेश') },
    { id: 'problem', label: l3('Report a problem', 'तक्रार करा', 'शिकायत करें') },
    { id: 'settings', label: l3('Settings', 'सेटिंग', 'सेटिंग') },
  ];
  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader title={w(tabs.find((x) => x.id === tab)!.label)} />
      <div className="flex flex-wrap gap-2" role="group">
        {tabs.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === tab} onClick={() => setTab(x.id)} className={`min-h-[48px] rounded-full border px-4 text-base font-semibold ${x.id === tab ? 'border-moss bg-moss text-on-moss' : 'border-border-strong bg-surface hover:bg-soil-tint'}`}>{w(x.label)}</button>
        ))}
      </div>
      {tab === 'all' ? <Feed /> : tab === 'problem' ? <Problem startWith={problem} /> : <Settings />}
    </div>
  );
};
