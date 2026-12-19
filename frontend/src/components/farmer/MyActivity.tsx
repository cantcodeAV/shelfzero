import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { useShelfZeroState } from '../../hooks';
import { shelfZeroApi } from '../../services/api';
import type { FarmerActivityItem } from '../../types/shelfzero';
import { FARMER_T, fmtDigits } from '../../utils/farmerTranslations';
import { friendlyDateTime } from '../../utils/friendlyNames';

interface MyActivityProps {
  refreshKey?: number;
  collapsedByDefault?: boolean;
}

const STATUS_CLASS: Record<string, string> = {
  LISTED: 'bg-ochre-tint text-ochre',
  ACCEPTED: 'bg-moss-tint text-moss',
  COLLECTED: 'bg-moss-tint text-moss',
  IN_STOCK: 'bg-moss-tint text-moss',
  SOLD: 'bg-moss-tint text-moss',
  REQUESTED: 'bg-ochre-tint text-ochre',
  STORED: 'bg-moss-tint text-moss',
  TAKEN_OUT: 'bg-soil-tint text-soil',
  BOOKED: 'bg-moss-tint text-moss',
  IN_TRANSIT: 'bg-soil-tint text-soil',
  DELIVERED: 'bg-moss-tint text-moss',
  PARTIALLY_ACCEPTED: 'bg-ochre-tint text-ochre',
  PARTIALLY_PAID: 'bg-ochre-tint text-ochre',
  PAID: 'bg-moss-tint text-moss',
  PENDING: 'bg-ochre-tint text-ochre',
  APPROVED: 'bg-moss-tint text-moss',
  RECEIVED_IN_STORAGE: 'bg-moss-tint text-moss',
  RELEASED: 'bg-soil-tint text-soil',
  REJECTED: 'bg-brick-tint text-brick',
  CANCELLED: 'bg-brick-tint text-brick',
};

export const MyActivity: React.FC<MyActivityProps> = ({ refreshKey = 0, collapsedByDefault = false }) => {
  const { refreshState, tickCount } = useShelfZeroState();
  const { language } = useSiteLanguage();
  const t = FARMER_T[language];
  const [items, setItems] = useState<FarmerActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(!collapsedByDefault);
  const [busyCancelId, setBusyCancelId] = useState<string | null>(null);
  const [cancelErr, setCancelErr] = useState<string | null>(null);

  const statusLabel = (raw: string): string => {
    const map: Record<string, string> = {
      LISTED: t.statusListed,
      ACCEPTED: t.statusAccepted,
      COLLECTED: t.statusCollected,
      IN_STOCK: t.statusCollected,
      SOLD: t.statusSold,
      REJECTED: t.statusRejected,
      REQUESTED: t.statusRequested,
      STORED: t.statusStored,
      TAKEN_OUT: t.statusTakenOut,
      BOOKED: t.statusBooked,
      IN_TRANSIT: t.statusInTransit,
      DELIVERED: t.statusDelivered,
      PARTIALLY_ACCEPTED: t.statusAccepted,
      APPROVED: t.statusAccepted,
      RECEIVED_IN_STORAGE: t.statusStored,
      RELEASED: t.statusTakenOut,
      AT_HUB: language === 'mr' ? 'गोदामात सुरक्षित' : language === 'hi' ? 'स्टोरेज में सुरक्षित' : 'In Storage',
      AT_RISK: language === 'mr' ? 'लवकर विका' : language === 'hi' ? 'जल्दी बेचें' : 'Sell First',
      AT_FARM: language === 'mr' ? 'शेतात' : language === 'hi' ? 'खेत पर' : 'On Farm',
      ALLOCATED: language === 'mr' ? 'नियोजित' : language === 'hi' ? 'आवंटित' : 'Allocated',
      PAID: language === 'mr' ? 'पैसे मिळाले' : language === 'hi' ? 'भुगतान हो गया' : 'Paid',
      PARTIALLY_PAID: language === 'mr' ? 'अर्धवट पैसे' : language === 'hi' ? 'आंशिक भुगतान' : 'Partially Paid',
      PENDING: language === 'mr' ? 'बाकी' : language === 'hi' ? 'बाकी' : 'Pending',
    };
    return map[raw] ?? raw;
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await shelfZeroApi.getFarmerActivity();
      setItems(data);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(id);
  }, [load]);

  const handleCancelBooking = async (bookingId: string) => {
    setBusyCancelId(bookingId);
    setCancelErr(null);
    try {
      await shelfZeroApi.updateBookingStatus(bookingId, 'REJECTED');
      await Promise.all([load(), refreshState()]);
    } catch (e) {
      setCancelErr(e instanceof Error ? e.message : 'Could not cancel booking');
    } finally {
      setBusyCancelId(null);
    }
  };

  const groups: { kind: FarmerActivityItem['kind']; title: string }[] = [
    { kind: 'listing', title: t.activityGroupListing },
    { kind: 'collection', title: language === 'mr' ? 'संकलन विनंत्या' : language === 'hi' ? 'संग्रह अनुरोध' : 'Collection Requests' },
    { kind: 'storage', title: t.activityGroupStorage },
    { kind: 'transport', title: t.activityGroupTransport },
    { kind: 'settlement', title: language === 'mr' ? 'देयके व मोबदला' : language === 'hi' ? 'भुगतान व निपटान' : 'Settlements & Payouts' },
    { kind: 'plan', title: t.activityGroupPlan },
  ];

  return (
    <section
      data-no-translate="true"
      className="rounded-[18px] border border-border/80 bg-surface p-5 shadow-xs"
    >
      <div className={`${expanded ? 'mb-3 border-b border-border pb-3' : ''} flex flex-wrap items-center justify-between gap-2`}>
        <div>
          <h2 className="font-heading text-lg font-semibold text-soil">
            {t.myActivityTitle} ({loading ? '...' : fmtDigits(items.length, language)})
          </h2>
          <p className="text-sm text-ink-muted">{t.myActivitySub}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="min-h-[40px] rounded-full border border-border bg-bg px-4 text-xs font-semibold text-soil hover:bg-soil-tint"
          >
            {expanded
              ? language === 'mr' ? 'यादी लपवा ▲' : language === 'hi' ? 'सूची छिपाएं ▲' : 'Hide list ▲'
              : language === 'mr' ? 'यादी पहा ▼' : language === 'hi' ? 'सूची देखें ▼' : 'Show list ▼'}
          </button>
        </div>
      </div>

      {!expanded ? null : (
        <>

      {cancelErr && (
        <div role="alert" className="mb-3 rounded-[10px] border border-brick bg-brick-tint px-3.5 py-2 text-xs font-semibold text-brick">
          {cancelErr}
        </div>
      )}

      {items.length === 0 ? (
        <p className="py-3 text-sm text-ink-muted">{t.activityEmpty}</p>
      ) : (
        <div className="space-y-4">
          {groups.map((grp) => {
            const list = items.filter((i) => i.kind === grp.kind);
            if (list.length === 0) return null;
            return (
              <div key={grp.kind} className="space-y-2">
                <div className="text-sm font-semibold text-soil">{grp.title}</div>
                <div className="space-y-2">
                  {list.map((item, idx) => (
                    <Link
                      key={`${item.kind}-${item.lot_id}-${idx}`}
                      to={`/passport/${encodeURIComponent(item.lot_id)}`}
                      className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 rounded-[14px] border border-border bg-bg px-4 py-2.5 text-sm hover:border-moss"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-ink">
                          {fmtDigits(item.label, language)}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {item.lot_id} · {friendlyDateTime(item.updated_ts)}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {item.status === 'REQUESTED' &&
                          item.ref_id &&
                          (item.kind === 'storage' || item.kind === 'transport') && (
                            <button
                              type="button"
                              disabled={busyCancelId === item.ref_id}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                void handleCancelBooking(item.ref_id!);
                              }}
                              className="min-h-[32px] rounded-[8px] border border-brick/40 bg-brick-tint/60 px-2.5 text-xs font-semibold text-brick transition-colors hover:bg-brick hover:text-surface disabled:opacity-50"
                            >
                              {busyCancelId === item.ref_id
                                ? '...'
                                : language === 'mr'
                                  ? 'रद्द करा'
                                  : language === 'hi'
                                    ? 'रद्द करें'
                                    : 'Cancel'}
                            </button>
                          )}
                        <span
                          className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                            STATUS_CLASS[item.status] ?? 'bg-soil-tint text-soil'
                          }`}
                        >
                          {statusLabel(item.status)}
                        </span>
                        <span className="text-xs font-semibold text-moss underline">
                          {t.openPassportLink}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}
    </section>
  );
};
