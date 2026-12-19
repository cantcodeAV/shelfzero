import React, { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, EmptyState, Icon, Listen, PageHeader, SkeletonCard, ToastBanner } from '../../components/ui';
import type { IconName } from '../../components/ui';
import { useLive, useMyCrops } from '../../lib/crops';
import { l3, useWords, type L3 } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';

interface Day { date: string; temp_max_c: number; temp_min_c: number; precipitation_mm: number; precip_prob_pct: number }
interface Hub {
  hub_key: string;
  name: string;
  data_type: string;
  observed_at: string;
  current: { temp_c: number; rh_pct: number; precip_mm: number };
  short_term_summary: { next_48h_precip_mm: number; next_72h_max_temp_c: number };
  forecast_7d: Day[];
}
interface Impact { lot_id: string; hub_key: string; warnings: string[] }

const HUB: Record<string, L3> = {
  nashik_city: l3('Nashik', 'नाशिक', 'नासिक'),
  lasalgaon: l3('Lasalgaon', 'लासलगाव', 'लासलगाँव'),
  pimpalgaon_baswant: l3('Pimpalgaon Baswant', 'पिंपळगाव बसवंत', 'पिंपलगाँव बसवंत'),
  junnar_narayangaon: l3('Junnar, Narayangaon', 'जुन्नर, नारायणगाव', 'जुन्नर, नारायणगाँव'),
  pune_gultekdi: l3('Pune', 'पुणे', 'पुणे'),
  navi_mumbai_vashi: l3('Navi Mumbai, Vashi', 'नवी मुंबई, वाशी', 'नवी मुंबई, वाशी'),
};

/** What the weather means for a crop, as an instruction. */
function cropTip(codes: string[]): L3 | null {
  const c = codes.join(' ');
  if (c.includes('RAIN')) return l3('Rain is coming. Cover it and keep it dry.', 'पाऊस येत आहे. झाकून कोरडे ठेवा.', 'बारिश आ रही है। ढककर सूखा रखें।');
  if (c.includes('HEAT')) return l3('Very hot days ahead. Keep it in shade or a cold room.', 'खूप ऊन असेल. सावलीत किंवा शीतगृहात ठेवा.', 'बहुत गर्मी होगी। छाँव या कोल्ड रूम में रखें।');
  if (codes.length > 0) return l3('The air is damp. Keep it dry and give it air.', 'हवा दमट आहे. कोरडे आणि हवेशीर ठेवा.', 'हवा में नमी है। सूखा और हवादार रखें।');
  return null;
}

const look = (d: Day): { icon: IconName; text: L3 } =>
  d.precipitation_mm >= 15
    ? { icon: 'drop', text: l3('Heavy rain', 'जोरदार पाऊस', 'तेज़ बारिश') }
    : d.precipitation_mm >= 1 || d.precip_prob_pct >= 50
      ? { icon: 'drop', text: l3('Rain', 'पाऊस', 'बारिश') }
      : d.temp_max_c >= 34
        ? { icon: 'thermometer', text: l3('Very hot', 'खूप ऊन', 'बहुत गर्मी') }
        : { icon: 'sun', text: l3('Dry', 'कोरडे', 'सूखा') };

/** Weather for the next days, and what to do about it. */
export const WeatherPage: React.FC = () => {
  const { w, num, day, dayIn, dayTime, cropWeight } = useWords();
  const load = useCallback(async () => (await shelfZeroApi.getWeatherIntelligence()) as unknown as { hubs: Hub[]; lot_impacts: Impact[] }, []);
  const { data, failed, reload } = useLive(load);
  const { data: crops } = useMyCrops();
  const [picked, setPicked] = useState<string | null>(null);
  const deg = (n: number) => `${num(Math.round(n))}°`;

  if (!data)
    return (
      <div data-no-translate="true" className="sz-flow !max-w-2xl">
        <PageHeader title={w(l3('Weather', 'हवामान', 'मौसम'))} />
        {failed ? (
          <EmptyState title={w(l3('The weather could not be loaded', 'हवामान दिसू शकले नाही', 'मौसम नहीं दिख सका'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />
        ) : (
          <SkeletonCard />
        )}
      </div>
    );

  const hub = data.hubs.find((h) => h.hub_key === (picked ?? data.lot_impacts[0]?.hub_key)) ?? data.hubs[0];
  if (!hub) return null;
  const name = HUB[hub.hub_key] ? w(HUB[hub.hub_key]) : hub.name;
  const wet = hub.forecast_7d.find((d) => d.precipitation_mm >= 5);
  const hot = hub.forecast_7d.find((d) => d.temp_max_c >= 34);
  const main = wet
    ? w(l3('Rain is likely {day}. Pick and cover your crop before that.', '{day} पावसाची शक्यता. त्याआधी काढणी करून पीक झाका.', '{day} बारिश की संभावना। उससे पहले फसल तोड़कर ढक लें।'), { day: dayIn(wet.date) })
    : hot
      ? w(l3('It will be very hot {day}. Pick early in the morning and keep your crop in shade.', '{day} खूप ऊन असेल. पहाटे काढणी करा आणि पीक सावलीत ठेवा.', '{day} बहुत गर्मी होगी। सुबह जल्दी तोड़ें और फसल छाँव में रखें।'), { day: dayIn(hot.date) })
      : w(l3('No heavy rain or great heat this week. Good days to pick and send your crop.', 'या आठवड्यात जोरदार पाऊस किंवा खूप ऊन नाही. काढणी आणि वाहतुकीसाठी चांगले दिवस.', 'इस हफ़्ते तेज़ बारिश या बहुत गर्मी नहीं है। तोड़ने और भेजने के लिए अच्छे दिन।'));
  const live = hub.data_type === 'OBSERVED';
  const mine = (crops ?? []).filter((c) => c.open_q > 0.05 || c.parts.some((p) => p.state !== 'done'));

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader title={w(l3('Weather', 'हवामान', 'मौसम'))} />
      <div className="flex flex-wrap gap-2" role="group" aria-label={w(l3('Place', 'ठिकाण', 'जगह'))}>
        {data.hubs.map((h) => (
          <button key={h.hub_key} type="button" aria-pressed={h === hub} onClick={() => setPicked(h.hub_key)} className={`min-h-[48px] rounded-full border px-4 text-base font-semibold ${h === hub ? 'border-moss bg-moss text-on-moss' : 'border-border-strong bg-surface hover:bg-soil-tint'}`}>
            {HUB[h.hub_key] ? w(HUB[h.hub_key]) : h.name}
          </button>
        ))}
      </div>

      <section className="sz-card p-4 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-base font-semibold text-ink-muted">{w(l3('{place} now', '{place}, आता', '{place}, अभी'), { place: name })}</p>
            <p className="text-5xl font-extrabold tabular-nums">{deg(hub.current.temp_c)}</p>
          </div>
          <Listen compact text={`${name}. ${main}`} />
        </div>
        <p className={`mt-3 text-lg font-bold leading-snug ${wet || hot ? 'text-ochre' : ''}`}>{main}</p>
        {!live && <ToastBanner className="mt-3" tone="warn" message={w(l3('We could not get today\'s weather. This is older information.', 'आजचे हवामान मिळाले नाही. ही जुनी माहिती आहे.', 'आज का मौसम नहीं मिला। यह पुरानी जानकारी है।'))} />}
      </section>

      <section>
        <h2 className="mb-3 text-xl font-bold">{w(l3('Next days', 'पुढील दिवस', 'अगले दिन'))}</h2>
        <ul className="sz-card divide-y divide-border px-4 sm:px-6">
          {hub.forecast_7d.map((d) => {
            const k = look(d);
            return (
              <li key={d.date} className="flex min-h-[60px] items-center gap-4">
                <Icon name={k.icon} className={`h-7 w-7 shrink-0 ${k.icon === 'sun' ? 'text-ochre' : 'text-soil'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold">{day(d.date)}</span>
                  <span className="block text-sm text-ink-muted">{w(k.text)}</span>
                </span>
                <span className="text-base tabular-nums"><b>{deg(d.temp_max_c)}</b> <span className="text-ink-muted">{deg(d.temp_min_c)}</span></span>
              </li>
            );
          })}
        </ul>
      </section>

      {mine.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">{w(l3('For your crops', 'तुमच्या पिकांसाठी', 'आपकी फसलों के लिए'))}</h2>
          <ul className="sz-card divide-y divide-border px-4 sm:px-6">
            {mine.map((c) => {
              const tip = cropTip(data.lot_impacts.find((i) => i.lot_id === c.lot_id)?.warnings ?? []);
              return (
                <li key={c.lot_id}>
                  <Link to={`/intelligence/${c.lot_id}`} className="flex min-h-[60px] items-center gap-4 py-3 hover:underline">
                    <Icon name={tip ? 'alert' : 'check'} className={`h-6 w-6 shrink-0 ${tip ? 'text-ochre' : 'text-moss'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-bold">{cropWeight(c.crop, c.qty_q)}</span>
                      <span className="block text-base text-ink-muted">{tip ? w(tip) : w(l3('The weather is fine for this crop.', 'या पिकासाठी हवामान ठीक आहे.', 'इस फसल के लिए मौसम ठीक है।'))}</span>
                    </span>
                    <Icon name="chevron-right" className="h-5 w-5 text-ink-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <p className="text-sm text-ink-muted">
        {w(l3('Last checked: {when}. Weather from Open-Meteo.', 'शेवटची तपासणी: {when}. हवामान: Open-Meteo.', 'आख़िरी जाँच: {when}। मौसम: Open-Meteo.'), { when: dayTime(hub.observed_at) })}{' '}
        <Link to="/weather?full=1" className="underline underline-offset-4">{w(l3('See all details', 'सर्व तपशील पहा', 'सारी जानकारी देखें'))}</Link>
      </p>
    </div>
  );
};
