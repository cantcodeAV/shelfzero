import React from 'react';
import { Link } from 'react-router-dom';
import type { CropPart, CropView } from '../../lib/crops';
import { usePath } from '../../lib/path';
import { PERSON_KIND, PLACE_KIND, askText, headline, partTitle } from '../../lib/cropWords';
import { l3, useWords, type L3, type Words } from '../../lib/words';
import { NextStep, type NextStepProps } from '../guide/NextStep';
import { WelcomeRoad } from '../guide/WelcomeRoad';
import { CropVisual, Icon, Listen, type IconName } from '../ui';

const PART_ICON: Record<CropPart['kind'], IconName> = {
  group: 'users',
  donation: 'heart',
  direct: 'store',
  unsafe: 'alert',
  store: 'warehouse',
  truck: 'truck',
};

const DEST_BADGE: Record<CropPart['kind'], L3> = {
  donation: l3('Donation / Food Bank', 'दान / अन्न बँक', 'दान / फ़ूड बैंक'),
  direct: l3('Nearby Buyer / Factory', 'जवळचा खरेदीदार / कारखाना', 'पास का खरीदार / फ़ैक्ट्री'),
  group: l3('Farmer Company (FPO)', 'शेतकरी कंपनी (FPO)', 'किसान कंपनी (FPO)'),
  store: l3('Cold Storage', 'शीतगृह', 'कोल्ड स्टोरेज'),
  truck: l3('Transport', 'वाहतूक', 'ट्रांसपोर्ट'),
  unsafe: l3('Needs Check', 'तपासणी आवश्यक', 'जाँच ज़रूरी'),
};

function moneySummary(t: Words, part: CropPart): string {
  const m = part.money;
  if (m.kind === 'donation') return t.w(l3('₹0 · Donation (no payment)', '₹० · दान (मोफत)', '₹0 · दान (निःशुल्क)'));
  if (m.kind === 'cost' && m.per_day_inr) return t.w(l3('{inr} / day', '{inr} / दिवस', '{inr} / दिन'), { inr: t.money(m.per_day_inr) });
  if (m.net_inr && m.net_inr > 0) {
    return m.certainty === 'final'
      ? t.w(l3('{inr} final', '{inr} अंतिम', '{inr} अंतिम'), { inr: t.money(m.net_inr) })
      : t.w(l3('~{inr} est. net', '~{inr} अंदाजे हातात', '~{inr} अनुमानित हाथ में'), { inr: t.money(m.net_inr) });
  }
  return '';
}

function nextActionLine(t: Words, part: CropPart): string {
  if (part.state === 'your_answer') return askText(t, part);
  const nowStep = part.steps.find((s) => s.state === 'now');
  if (nowStep) {
    const map: Record<string, L3> = {
      ask_farmer: l3('Waiting for your yes or no.', 'तुमच्या हो किंवा नाहीची वाट.', 'आपके हाँ या ना का इंतज़ार।'),
      accept: l3('Waiting for the receiver to confirm.', 'समोरच्याच्या होकाराची वाट.', 'सामने वाले की पुष्टि का इंतज़ार।'),
      pickup: l3('Pickup will be arranged next.', 'पुढे पीक उचलण्याची व्यवस्था होईल.', 'आगे फसल उठाने की व्यवस्था होगी।'),
      transit: l3('On the way to the destination.', 'ठिकाणाकडे जात आहे.', 'मंज़िल की ओर जा रही है।'),
      deliver: l3('Delivery in progress.', 'पोहोचवण्याचे काम सुरू आहे.', 'डिलीवरी प्रक्रिया में है।'),
      pay: l3('Delivered — payment pending.', 'पोहोचले — पैसे येणे बाकी.', 'पहुँच गया — भुगतान बाकी।'),
      store: l3('Kept fresh inside cold storage.', 'शीतगृहात सुरक्षित ठेवले आहे.', 'कोल्ड स्टोरेज में सुरक्षित है।'),
      release: l3('Ready for pickup from storage.', 'शीतगृहातून नेण्यासाठी तयार.', 'स्टोरेज से उठाने के लिए तैयार।'),
    };
    if (map[nowStep.code]) return t.w(map[nowStep.code]);
  }
  if (part.place?.name) {
    return t.w(l3('Going to {name}.', '{name} कडे जात आहे.', '{name} की ओर जा रही है।'), { name: part.place.name });
  }
  return '';
}

interface CropJourneyBarProps {
  onAddHarvest: () => void;
}

/** Requests to answer, the next thing to do, the four steps, where each crop is, and the promises we make. */
export const CropJourneyBar: React.FC<CropJourneyBarProps> = ({ onAddHarvest }) => {
  const t = useWords();
  const { w, num, cropWeight } = t;
  const { crops: data } = usePath();
  const crops: CropView[] = data ?? [];

  const allParts = crops.flatMap((c) => c.parts.map((p) => ({ crop: c, part: p })));
  const pendingConsent = allParts.filter(({ part }) => part.state === 'your_answer');
  const activeMovements = allParts.filter(
    ({ part }) => part.state === 'held' || part.state === 'moving',
  );

  const hasCrops = crops.length > 0;

  const addHarvest = w(l3('Add harvest', 'पीक जोडा', 'फसल जोड़ें'));
  // The crop with the least time left that is waiting for this farmer.
  const first = [...crops].filter((c) => c.headline.yours).sort((a, b) => a.hours_left - b.hours_left)[0];
  const say = first ? headline(t, first) : null;
  // Nothing to do, but a crop is still on its way. Say what happens next instead of "all done".
  const going = crops.find((c) => c.headline.code === 'wait' || c.headline.code === 'safety_hold');
  const goingSay = going ? headline(t, going) : null;
  const due = crops.reduce((sum, c) => sum + c.money.due_inr, 0);
  const next: NextStepProps = first && say
    ? {
        icon: say.urgent ? 'clock' : 'rupee',
        urgent: say.urgent,
        title: cropWeight(first.crop, first.undecided_q > 0.05 ? first.undecided_q : first.qty_q),
        text: say.text,
        action: say.go,
      }
    : going && goingSay
      ? {
          icon: 'route',
          title: cropWeight(going.crop, going.qty_q),
          text: goingSay.text,
          action: goingSay.go,
        }
    : due > 0
      ? {
          icon: 'wallet',
          title: w(l3('{inr} is on its way to you', '{inr} तुम्हाला मिळायचे आहेत', '{inr} आपको मिलने वाले हैं'), { inr: t.money(due) }),
          text: w(l3('You can check it here any time.', 'इथे कधीही तपासा.', 'यहाँ कभी भी देखें।')),
          action: { label: w(l3('See my money', 'माझे पैसे पहा', 'मेरा पैसा देखें')), to: '/passport' },
        }
      : {
          icon: 'sprout',
          title: hasCrops
            ? w(l3('All your crops are taken care of', 'तुमच्या सर्व पिकांची सोय झाली', 'आपकी सभी फसलों का इंतज़ाम हो गया'))
            : w(l3('Add your first harvest', 'तुमचे पहिले पीक जोडा', 'अपनी पहली फसल जोड़ें')),
          text: hasCrops
            ? w(l3('Picked something new? Add it here.', 'नवीन पीक काढले? इथे जोडा.', 'नई फसल तोड़ी? यहाँ जोड़ें।'))
            : w(l3('Tell us the crop and the weight. It is free.', 'पीक आणि वजन सांगा. हे मोफत आहे.', 'फसल और वज़न बताएँ। यह मुफ़्त है।')),
          // The first time, one question on each screen. After that, the quick form.
          action: hasCrops ? { label: addHarvest, onClick: onAddHarvest } : { label: addHarvest, to: '/add' },
        };

  return (
    <div data-no-translate="true" className="space-y-4">
      {/* 2. Prominent Approval / Consent Requests (Farmer Decides First) */}
      {pendingConsent.length > 0 && (
        <section className="space-y-3" aria-label={w(l3('Waiting for your decision', 'तुमच्या निर्णयाची वाट', 'आपके फ़ैसले का इंतज़ार'))}>
          {pendingConsent.map(({ crop, part }) => {
            const summary = `${cropWeight(crop.crop, part.qty_q)}. ${askText(t, part)}`;
            return (
              <article
                key={`${crop.lot_id}:${part.part_id}`}
                className="rounded-lg border-2 border-marigold-deep bg-ochre-tint/50 p-4 shadow-xs sm:p-5"
              >
                <div className="flex flex-col items-start justify-between gap-3 md:flex-row">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-marigold text-on-marigold">
                      <Icon name={PART_ICON[part.kind]} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-xs bg-marigold px-2 py-0.5 text-xs font-bold text-on-marigold">
                          {w(l3('Your approval needed', 'तुमची मंजुरी आवश्यक', 'आपकी मंज़ूरी ज़रूरी'))}
                        </span>
                        <span className="text-xs font-semibold text-ink-muted">{w(DEST_BADGE[part.kind])}</span>
                      </div>
                      <h3 className="mt-1.5 text-base font-bold text-ink sm:text-lg">
                        {cropWeight(crop.crop, part.qty_q)} — {partTitle(t, part)}
                      </h3>
                      <p className="mt-1 text-sm text-ink">{askText(t, part)}</p>
                      {part.asked_by?.name && (
                        <p className="mt-1 text-xs text-ink-muted">
                          {w(l3('Requested by:', 'विनंती:', 'अनुरोध:'))}{' '}
                          <strong className="text-ink">{part.asked_by.name}</strong>
                          {part.money.kind === 'donation' ? ` · ${moneySummary(t, part)}` : moneySummary(t, part) ? ` · ${moneySummary(t, part)}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Listen compact text={summary} />
                    <Link
                      to={`/crop/${encodeURIComponent(crop.lot_id)}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm bg-moss px-4 text-sm font-bold text-on-moss transition-colors hover:bg-moss-dark"
                    >
                      <span>{w(l3('Review & decide', 'पहा व निर्णय घ्या', 'देखें व फ़ैसला करें'))}</span>
                      <Icon name="arrow-right" className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* The one thing to do now */}
      {pendingConsent.length === 0 && data && <NextStep {...next} />}

      <WelcomeRoad />

      {/* 3. Where Your Harvest Is Going (Food bank, Donation, Buyer, FPO, Storage, Truck) */}
      {activeMovements.length > 0 && (
        <section className="rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-ink">
              {w(l3('Where your harvest is going', 'तुमचे पीक कुठे जात आहे', 'आपकी फसल कहाँ जा रही है'))} ({num(activeMovements.length)})
            </h2>
            <span className="text-xs text-ink-muted">
              {w(l3('Who has it now', 'आत्ता कोणाकडे आहे', 'अभी किसके पास है'))}
            </span>
          </div>
          <div className="divide-y divide-border">
            {activeMovements.slice(0, 4).map(({ crop, part }) => {
              const placeLabel = part.place
                ? `${part.place.name}${part.place.area ? `, ${part.place.area}` : ''}`
                : part.with?.name ?? '';
              const contactPhone = part.driver?.phone || part.place?.phone || part.with?.phone || '';
              const line = nextActionLine(t, part);
              const amt = moneySummary(t, part);
              const roleKind = part.place ? PLACE_KIND[part.place.type] : part.with ? PERSON_KIND[part.with.role] : null;
              return (
                <div
                  key={`${crop.lot_id}:${part.part_id}`}
                  className="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 md:flex-row md:items-center md:justify-between"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <CropVisual crop={crop.crop} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-ink">
                          {cropWeight(crop.crop, part.qty_q)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-xs bg-moss-tint px-2 py-0.5 text-xs font-semibold text-moss-dark">
                          <Icon name={PART_ICON[part.kind]} className="h-3.5 w-3.5" />
                          {w(DEST_BADGE[part.kind])}
                        </span>
                        {amt && (
                          <span className="text-xs font-semibold text-ink-muted tabular-nums">{amt}</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm text-ink">
                        {placeLabel && (
                          <>
                            <strong>{placeLabel}</strong>
                            {roleKind ? ` (${w(roleKind)})` : ''}
                            {' · '}
                          </>
                        )}
                        <span className="text-ink-muted">{line}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {contactPhone && (
                      <a
                        href={`tel:${contactPhone.replace(/[^+\d]/g, '')}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:border-moss"
                      >
                        <Icon name="phone" className="h-3.5 w-3.5 text-moss" />
                        <span>{w(l3('Call', 'फोन', 'फ़ोन'))}</span>
                      </a>
                    )}
                    <Listen compact text={`${cropWeight(crop.crop, part.qty_q)}. ${placeLabel}. ${line} ${amt}`} />
                    <Link
                      to={`/crop/${encodeURIComponent(crop.lot_id)}`}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-moss/40 bg-moss-tint px-3 text-xs font-bold text-moss-dark hover:bg-moss hover:text-on-moss"
                    >
                      <span>{w(l3('Track details', 'तपशील पहा', 'विवरण देखें'))}</span>
                      <Icon name="arrow-right" className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Subtle Anti-Scam Trust Strip */}
      <div className="grid grid-cols-1 gap-2 rounded-md border border-border bg-soil-tint/60 px-4 py-3 text-xs text-ink sm:grid-cols-3 sm:gap-4">
        <div className="flex items-center gap-2 font-medium">
          <Icon name="shield" className="h-4 w-4 shrink-0 text-moss" />
          <span>{w(l3('No sale or donation without your approval', 'तुमच्या मंजुरीशिवाय विक्री किंवा दान नाही', 'आपकी मंज़ूरी के बिना बिक्री या दान नहीं'))}</span>
        </div>
        <div className="flex items-center gap-2 font-medium">
          <Icon name="rupee" className="h-4 w-4 shrink-0 text-moss" />
          <span>{w(l3('Free to list crops & compare real net prices', 'पीक नोंदणी व भाव तुलना पूर्णपणे मोफत', 'फसल जोड़ना और असली भाव देखना मुफ़्त'))}</span>
        </div>
        <div className="flex items-center gap-2 font-medium">
          <Icon name="phone" className="h-4 w-4 shrink-0 text-moss" />
          <span>{w(l3('Real local FPO help anytime via Help', 'मदत बटणातून कधीही स्थानिक FPO शी बोला', 'मदद बटन से कभी भी स्थानीय FPO से बात करें'))}</span>
        </div>
      </div>
    </div>
  );
};
