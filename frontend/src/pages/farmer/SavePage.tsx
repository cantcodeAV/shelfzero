import React, { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PickCrop } from '../../components/farm/PickCrop';
import { ChoiceTile } from '../../components/farm/Steps';
import { Button, ConfirmationDialog, EmptyState, Icon, PageHeader, PipSays, SkeletonCard } from '../../components/ui';
import { useShelfZeroState } from '../../hooks';
import { cropsApi, useLive, type CropView, type SellOption } from '../../lib/crops';
import { l3, useWords } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import { Confirm, ICON, WHY, where } from './SellPage';

const Ways: React.FC<{ c: CropView }> = ({ c }) => {
  const t = useWords();
  const { w, money, cropWeight, timeLeft } = t;
  const navigate = useNavigate();
  const { refreshState } = useShelfZeroState();
  const [chosen, setChosen] = useState<SellOption | null>(null);
  const [compost, setCompost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => cropsApi.sellOptions(c.lot_id, 1), [c.lot_id]);
  const { data: d, failed, reload } = useLive(load);
  const quick = useMemo(() => (d?.options ?? []).filter((o) => o.how === 'direct' && o.rate_inr_q > 0), [d]);
  const gifts = useMemo(() => (d?.options ?? []).filter((o) => o.kind === 'food_bank' || o.kind === 'animal_feed'), [d]);

  if (d && chosen) return <Confirm d={d} o={chosen} onBack={() => setChosen(null)} />;

  const throwAway = async () => {
    setBusy(true);
    setError(null);
    try {
      await shelfZeroApi.executeRescueOperation(c.lot_id, { tier: 5, action: 'DISPOSE', disposal_mode: 'COMPOST' });
      await refreshState().catch(() => undefined);
      navigate(`/crop/${c.lot_id}`, { state: { done: w(l3('Written down as compost.', 'कंपोस्ट म्हणून नोंद झाली.', 'खाद के रूप में दर्ज हुआ।')) } });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : w(l3('It did not work. Please try again.', 'झाले नाही. पुन्हा प्रयत्न करा.', 'नहीं हुआ। फिर कोशिश करें।')));
      setBusy(false);
    }
  };
  const row = (o: SellOption) => (
    <ChoiceTile
      key={o.key}
      icon={ICON[o.kind]}
      title={o.name}
      disabled={!o.ok}
      note={o.ok ? where(t, o) : `${where(t, o)}. ${w(WHY[o.why ?? 'full'])}`}
      right={o.rate_inr_q > 0 ? (
        <span className="shrink-0 text-right">
          <span className="block text-xl font-extrabold tabular-nums">{money(o.net_inr)}</span>
          <span className="block text-sm text-ink-muted">{w(l3('in hand', 'हातात', 'हाथ में'))}</span>
        </span>
      ) : <Icon name="chevron-right" className="h-6 w-6 shrink-0 text-ink-muted" />}
      onClick={() => setChosen(o)}
    />
  );

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader backTo={`/crop/${c.lot_id}`} backLabel={w(l3('Back', 'मागे', 'पीछे'))} title={w(l3('Save this crop', 'हे पीक वाचवा', 'यह फसल बचाएँ'))} />
      <PipSays
        crop={c.crop}
        tone={c.risk === 'RED' ? 'urgent' : 'calm'}
        text={w(l3('Your {what} stays fresh for {left}. These places are near you and can take it fast.', 'तुमचे {what} {left} ताजे राहील. जवळच्या या जागा ते लवकर घेऊ शकतात.', 'आपकी {what} {left} ताज़ा रहेगी। पास की ये जगहें इसे जल्दी ले सकती हैं।'), { what: cropWeight(c.crop, c.undecided_q), left: timeLeft(c.hours_left) })}
      />
      {!d && !failed && <SkeletonCard />}
      {!d && failed && <EmptyState title={w(l3('These places could not be loaded', 'या जागा दिसू शकल्या नाहीत', 'ये जगहें नहीं दिख सकीं'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />}
      {d && (
        <>
          {quick.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">{w(l3('Sell it fast', 'लवकर विका', 'जल्दी बेचें'))}</h2>
              <div className="space-y-2.5">{quick.map(row)}</div>
            </section>
          )}
          {gifts.length > 0 && (
            <section>
              <h2 className="mb-3 text-xl font-bold">{w(l3('Give it to people who need it', 'गरजूंना द्या', 'ज़रूरतमंदों को दें'))}</h2>
              <div className="space-y-2.5">{gifts.map(row)}</div>
            </section>
          )}
          <Link to={`/decisions?lot=${c.lot_id}`} className="sz-card flex min-h-[56px] items-center justify-between gap-4 p-4 text-base font-semibold hover:border-border-strong">
            {w(l3('See mandis and farmer companies too', 'बाजार समित्या आणि शेतकरी कंपन्याही पहा', 'मंडियाँ और किसान कंपनियाँ भी देखें'))}
            <Icon name="chevron-right" className="h-5 w-5 text-ink-muted" />
          </Link>
          <section className="border-t border-border pt-5">
            <h2 className="text-lg font-bold">{w(l3('Already spoiled?', 'आधीच खराब झाले?', 'पहले ही खराब हो गई?'))}</h2>
            <p className="mt-1 text-base text-ink-muted">{w(l3('Make compost from it and write it down here, so nobody waits for it.', 'त्याचे कंपोस्ट करा आणि इथे नोंद करा, म्हणजे कोणी वाट पाहणार नाही.', 'उसकी खाद बनाएँ और यहाँ लिख दें, ताकि कोई इंतज़ार न करे।'))}</p>
            <Button className="mt-3" onClick={() => setCompost(true)}>{w(l3('It is spoiled, make compost', 'खराब झाले, कंपोस्ट करा', 'खराब हो गई, खाद बनाएँ'))}</Button>
          </section>
        </>
      )}
      {compost && (
        <ConfirmationDialog
          open
          variant="danger"
          loading={busy}
          error={error}
          onClose={() => !busy && setCompost(false)}
          onConfirm={() => void throwAway()}
          title={w(l3('Write this crop off?', 'हे पीक संपले म्हणून नोंदवायचे?', 'इस फसल को खत्म मानें?'))}
          message={<span data-no-translate="true">{w(l3('{what} will be written down as compost. You cannot sell it after this, and this cannot be undone.', '{what} कंपोस्ट म्हणून नोंदले जाईल. यानंतर ते विकता येणार नाही आणि हे बदलता येणार नाही.', '{what} खाद के रूप में दर्ज होगी। इसके बाद बेच नहीं सकते, और यह बदला नहीं जा सकता।'), { what: cropWeight(c.crop, c.undecided_q) })}</span>}
          confirmLabel={w(l3('Yes, it is spoiled', 'हो, खराब झाले', 'हाँ, खराब हो गई'))}
          cancelLabel={w(l3('No, go back', 'नाही, मागे जा', 'नहीं, वापस जाएँ'))}
        />
      )}
    </div>
  );
};

/** Save a crop that is running out of time: fast buyers, food banks, compost. */
export const SavePage: React.FC = () => (
  <PickCrop
    question={l3('Which crop needs saving?', 'कोणते पीक वाचवायचे आहे?', 'कौन सी फसल बचानी है?')}
    none={l3('No crop needs saving right now', 'सध्या कोणतेही पीक वाचवण्याची गरज नाही', 'अभी किसी फसल को बचाने की ज़रूरत नहीं है')}
  >
    {(c) => <Ways key={c.lot_id} c={c} />}
  </PickCrop>
);
