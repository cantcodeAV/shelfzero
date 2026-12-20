import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { l3, useWords } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { MoneyOdds, MonteCarloResult } from '../../types/shelfzero';
import { buttonClass } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Listen } from '../ui/Listen';

/** One bar on a shared money scale: the usual range, with a mark at the most likely amount. */
const RangeBar: React.FC<{ odds: MoneyOdds; lo: number; hi: number; strong?: boolean }> = ({ odds, lo, hi, strong }) => {
  const at = (v: number) => `${Math.max(0, Math.min(100, ((v - lo) / Math.max(1, hi - lo)) * 100))}%`;
  return (
    <div className="relative h-5" aria-hidden="true">
      <div className="absolute inset-x-0 top-2 h-1 rounded-full bg-soil-tint" />
      <div
        className={`absolute top-1 h-3 rounded-full ${strong ? 'bg-moss' : 'bg-sand'}`}
        style={{ left: at(odds.p10), right: `calc(100% - ${at(odds.p90)})` }}
      />
      <div className="absolute top-0 h-5 w-5 -translate-x-1/2 rounded-full border-4 border-surface bg-marigold shadow-sm" style={{ left: at(odds.median) }} />
    </div>
  );
};

/** The most probable money, alone and together. No settings: the app tries a thousand possible weeks by itself. */
export const MostLikelyCard: React.FC = () => {
  const { productRole } = useShelfZeroState();
  const { w, num, money, crop } = useWords();
  const [res, setRes] = useState<MonteCarloResult | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    shelfZeroApi
      .getMostLikelyMoney()
      .then((r) => live && setRes(r))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  if (failed || (res && !res.n_trials)) return null;
  if (!res) return <div className="skeleton-bar h-64 w-full rounded-lg" />;

  const mine = res.mine ?? null;
  const alone = mine?.alone_inr ?? res.independent_policy.net_inr;
  const together = mine?.together_inr ?? res.bccn_cooperative_policy.net_inr;
  const gain = mine?.gain_inr ?? res.cooperative_gain_inr;
  const pad = (Math.max(alone.p90, together.p90) - Math.min(alone.p10, together.p10)) * 0.12;
  const lo = Math.min(alone.p10, together.p10) - pad;
  const hi = Math.max(alone.p90, together.p90) + pad;
  const extra = Math.round(gain.median / 10) * 10;
  const better = extra >= 100;

  const title = mine
    ? w(l3('What your crops will most likely earn', 'तुमच्या पिकाचे बहुधा इतके पैसे मिळतील', 'आपकी फसल से सबसे ज़्यादा संभव कमाई'))
    : w(l3('What all {n} crops for sale will most likely earn', 'विक्रीतील सर्व {n} पिकांचे बहुधा इतके पैसे मिळतील', 'बिक्री की सभी {n} फसलों से सबसे ज़्यादा संभव कमाई'), { n: num(res.n_lots) });
  const verdict = better
    ? w(l3('Selling together most likely earns {x} more.', 'एकत्र विकल्यास बहुधा {x} जास्त मिळतील.', 'साथ बेचने पर सबसे ज़्यादा संभव है कि {x} ज़्यादा मिलें।'), { x: money(extra) })
    : extra <= -100
      ? w(l3('Right now, selling alone is the better choice.', 'सध्या एकट्याने विकणे जास्त चांगले.', 'अभी अकेले बेचना बेहतर है।'))
      : w(l3('Right now both earn about the same.', 'सध्या दोन्हीत जवळपास सारखेच पैसे मिळतात.', 'अभी दोनों में लगभग बराबर पैसे मिलते हैं।'));
  const note = w(
    l3(
      'We tried {n} possible weeks with different prices, heat and crowds. This is an estimate, not a promise.',
      'आम्ही वेगवेगळे भाव, उष्णता आणि गर्दी घेऊन {n} शक्य आठवडे तपासले. हा अंदाज आहे, खात्री नाही.',
      'हमने अलग-अलग भाव, गर्मी और भीड़ के साथ {n} संभव हफ़्ते जाँचे। यह अंदाज़ है, वादा नहीं।',
    ),
    { n: num(res.n_trials.toLocaleString('en-IN')) },
  );
  const priceGaps = (res.price_check ?? []).filter((p) => !mine || mine.crops.includes(p.crop));
  const rows = [
    { key: 'alone', label: w(l3('Selling alone', 'एकट्याने विकल्यास', 'अकेले बेचने पर')), odds: alone, strong: false },
    { key: 'together', label: w(l3('Selling together', 'एकत्र विकल्यास', 'साथ बेचने पर')), odds: together, strong: true },
  ];
  const range = (o: MoneyOdds) =>
    w(l3('Usually {a} to {b}', 'साधारण {a} ते {b}', 'आम तौर पर {a} से {b}'), { a: money(o.p10), b: money(o.p90) });

  return (
    <section data-no-translate="true" className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-extrabold leading-snug text-ink">{title}</h2>
        <Listen compact text={`${title}. ${rows.map((r) => `${r.label}: ${money(r.odds.median)}.`).join(' ')} ${verdict} ${note}`} />
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-2 md:gap-10">
        {rows.map((r) => (
          <div key={r.key}>
            <p className="text-sm font-semibold text-ink-muted">{r.label}</p>
            <p className={`sz-num text-3xl font-extrabold ${r.strong ? 'text-moss' : 'text-ink'}`}>{money(r.odds.median)}</p>
            <div className="mt-2">
              <RangeBar odds={r.odds} lo={lo} hi={hi} strong={r.strong} />
            </div>
            <p className="mt-1 text-sm text-ink-muted">{range(r.odds)}</p>
          </div>
        ))}
      </div>

      {priceGaps.length > 0 && (
        <div className="mt-5 flex gap-3 rounded-md bg-ochre-tint px-4 py-3 text-sm text-ink">
          <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0 text-ochre" />
          <div className="space-y-1">
            {priceGaps.map((p) => (
              <p key={p.crop}>
                {w(
                  p.reported_inr_q < p.used_inr_q
                    ? l3(
                        'Mandis last reported {crop} at about {b} a quintal. This page counts with {a}, so the real money may be less.',
                        '{crop}: मंडीत शेवटचा भाव सुमारे {b} प्रति क्विंटल होता. इथे {a} धरले आहेत, म्हणून खरे पैसे कमी असू शकतात.',
                        '{crop}: मंडी में पिछला भाव लगभग {b} प्रति क्विंटल था। यहाँ {a} माना है, इसलिए असली पैसे कम हो सकते हैं।',
                      )
                    : l3(
                        'Mandis last reported {crop} at about {b} a quintal. This page counts with {a}, so the real money may be more.',
                        '{crop}: मंडीत शेवटचा भाव सुमारे {b} प्रति क्विंटल होता. इथे {a} धरले आहेत, म्हणून खरे पैसे जास्त असू शकतात.',
                        '{crop}: मंडी में पिछला भाव लगभग {b} प्रति क्विंटल था। यहाँ {a} माना है, इसलिए असली पैसे ज़्यादा हो सकते हैं।',
                      ),
                  { crop: crop(p.crop), a: money(p.used_inr_q), b: money(p.reported_inr_q) },
                )}
              </p>
            ))}
          </div>
        </div>
      )}

      <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-prose">
          <p className="text-base font-bold text-ink">{verdict}</p>
          <p className="mt-0.5 text-sm text-ink-muted">{note}</p>
        </div>
        {better && ['farmer', 'aggregator', 'operator'].includes(productRole) && (
          <Link to="/together" className={`${buttonClass({ variant: 'next', size: 'lg' })} w-full shrink-0 sm:w-auto`}>
            {w(l3('Sell together', 'एकत्र विका', 'साथ बेचें'))}
            <Icon name="arrow-right" className="h-5 w-5" />
          </Link>
        )}
      </div>
    </section>
  );
};
