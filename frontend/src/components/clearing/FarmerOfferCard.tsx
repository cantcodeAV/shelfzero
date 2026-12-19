import React, { useState } from 'react';
import { Button, ConfirmationDialog, CropVisual, StatusBadge } from '../ui';
import { Icon } from '../ui/Icon';
import type { FarmerLanguage } from '../../types/shelfzero';
import type { FarmerClearingLot, FarmerClearingOffer } from '../../types/clearing';
import { fmtDigits } from '../../utils/farmerTranslations';
import { cropLabel, formatInr, planSentence, qtyLabel, timeLabel, tt } from './clearingText';

interface FarmerOfferCardProps {
  offer: FarmerClearingOffer;
  lot: FarmerClearingLot;
  language: FarmerLanguage;
  busy: boolean;
  onRespond: (decision: 'ACCEPT' | 'DECLINE') => Promise<void> | void;
}

function speak(text: string, lang: FarmerLanguage) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  window.speechSynthesis.speak(u);
}

/** One simple, farmer-facing offer: alone vs together, where to go, accept or keep own plan. */
export const FarmerOfferCard: React.FC<FarmerOfferCardProps> = ({ offer, lot, language: lang, busy, onRespond }) => {
  const [confirmDecline, setConfirmDecline] = useState(false);
  const open = offer.status === 'PENDING_ACCEPTANCE' || offer.status === 'AGREED';
  const committed = offer.status === 'COMMITTED' || lot.response === 'COMMITTED';
  const accepted = lot.response === 'ACCEPTED';
  const alone = lot.independent.net_inr;
  const together = lot.final_inr;
  const gain = lot.gain_inr ?? 0;
  const togetherPlan = planSentence(lot.together, lang);

  const readAloud = () => {
    const text =
      lang === 'mr'
        ? `${qtyLabel(lot.quantity_q, lang)} ${cropLabel(lot.crop, lang)}. एकट्याने ${formatInr(alone, 'en')}. एकत्र ${formatInr(together, 'en')}. ${togetherPlan}.`
        : lang === 'hi'
          ? `${qtyLabel(lot.quantity_q, lang)} ${cropLabel(lot.crop, lang)}. अकेले ${formatInr(alone, 'en')}. साथ में ${formatInr(together, 'en')}. ${togetherPlan}.`
          : `${lot.quantity_q} quintal ${lot.crop}. Alone about ${formatInr(alone)}. Together about ${formatInr(together)}. ${togetherPlan}.`;
    speak(text, lang);
  };

  return (
    <article
      aria-label={`${tt('offerTitle', lang)} ${lot.lot_id}`}
      className={`overflow-hidden rounded-[20px] border bg-surface shadow-sm ${
        committed ? 'border-moss/40' : lot.terms_changed ? 'border-ochre/60' : 'border-moss/25'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-moss-tint/50 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <CropVisual crop={lot.crop} size="sm" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-moss">{tt('offerTitle', lang)}</div>
            <div className="truncate font-heading text-lg font-bold text-ink">
              {qtyLabel(lot.quantity_q, lang)} {cropLabel(lot.crop, lang)}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={readAloud}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink-muted hover:text-moss"
        >
          <Icon name="speaker" className="h-4 w-4" />
          {tt('readAloud', lang)}
        </button>
      </div>

      {lot.terms_changed && open && (
        <div role="status" className="border-b border-ochre/40 bg-ochre-tint px-4 py-2.5 text-sm font-medium text-ink sm:px-5">
          {tt('termsChanged', lang)}
        </div>
      )}

      {/* Alone vs Together */}
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3 sm:p-5">
        <div className="rounded-[14px] border border-border bg-bg/60 p-3.5">
          <div className="text-xs font-semibold text-ink-muted">{tt('aloneLabel', lang)}</div>
          <div className="mt-1 font-heading text-2xl font-bold text-ink-muted">{formatInr(alone, lang)}</div>
          <div className="mt-1 text-xs text-ink-muted">{planSentence(lot.independent, lang)}</div>
        </div>
        <div className="rounded-[14px] border border-moss/30 bg-moss-tint/40 p-3.5">
          <div className="text-xs font-semibold text-moss">{tt('togetherLabel', lang)}</div>
          <div className="mt-1 font-heading text-2xl font-bold text-ink">{formatInr(together, lang)}</div>
          <div className="mt-1 text-xs font-medium text-ink">{togetherPlan}</div>
        </div>
        <div className="flex flex-col justify-center rounded-[14px] bg-moss p-3.5 text-on-moss">
          <div className="text-xs font-semibold opacity-90">{tt('extraLabel', lang)}</div>
          <div className="mt-1 font-heading text-3xl font-extrabold">{formatInr(gain, lang, true)}</div>
        </div>
      </div>

      <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
        <p className="text-sm text-ink">
          {lot.moved ? tt('changedPlan', lang) : tt('samePlan', lang)}
        </p>

        {/* Status line */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          {committed ? (
            <StatusBadge tone="success" label={tt('confirmed', lang)} />
          ) : accepted ? (
            <>
              <StatusBadge tone="success" label={tt('accepted', lang)} />
              {offer.status !== 'AGREED' && <span>{tt('waitingOthers', lang)}</span>}
            </>
          ) : open ? (
            <StatusBadge tone="warning" label={tt('yourAnswer', lang)} />
          ) : (
            <StatusBadge tone="neutral" label={tt('closedRound', lang)} />
          )}
          {open && (
            <span>
              {fmtDigits(offer.accepted_count, lang)} {tt('of', lang)} {fmtDigits(offer.participant_count, lang)} {tt('acceptedCount', lang)}
            </span>
          )}
          {open && offer.expires_at && (
            <span>
              · {tt('expires', lang)} {timeLabel(offer.expires_at, lang)}
            </span>
          )}
        </div>

        {committed && <p className="text-sm text-moss">{tt('confirmedSub', lang)}</p>}

        {/* Actions */}
        {open && !accepted && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={busy}
              disabled={busy}
              onClick={() => void onRespond('ACCEPT')}
            >
              <Icon name="check" className="h-5 w-5" />
              {tt('accept', lang)}
            </Button>
            <Button variant="secondary" size="lg" fullWidth disabled={busy} onClick={() => setConfirmDecline(true)}>
              {tt('decline', lang)}
            </Button>
          </div>
        )}
        {open && accepted && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmDecline(true)}>
            {tt('decline', lang)}
          </Button>
        )}
        <p className="text-[11px] leading-snug text-ink-muted">{tt('estimateNote', lang)}</p>
      </div>

      <ConfirmationDialog
        open={confirmDecline}
        onClose={() => setConfirmDecline(false)}
        onConfirm={async () => {
          await onRespond('DECLINE');
          setConfirmDecline(false);
        }}
        title={tt('declineTitle', lang)}
        message={tt('declineMsg', lang)}
        confirmLabel={tt('decline', lang)}
        cancelLabel={tt('cancel', lang)}
        variant="warn"
        loading={busy}
      />
    </article>
  );
};
