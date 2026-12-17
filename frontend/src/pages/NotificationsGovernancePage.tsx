import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, EmptyState, PageHeader, SkeletonCard, StatusPill } from '../components/ui';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';

const CATEGORIES = [
  'all',
  'lot_freshness_risk',
  'storage_condition_warning',
  'storage_booking_update',
  'buyer_offer_order',
  'collective_consent_request',
  'transport_update',
  'trip_disruption',
  'surplus_rescue_opportunity',
  'weather_warning',
  'settlement_update',
  'administrative_incident',
];

export const NotificationsGovernancePage: React.FC = () => {
  const { productRole, authSession } = useShelfZeroState();
  const { language } = useSiteLanguage();

  const [tab, setTab] = useState<'notifications' | 'preferences' | 'governance'>('notifications');
  const [category, setCategory] = useState<string>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [notifications, setNotifications] = useState<Record<string, any>[]>([]);
  const [deliveryInfo, setDeliveryInfo] = useState<Record<string, any>>({});
  const [prefs, setPrefs] = useState<Record<string, any>[]>([]);
  const [auditLogs, setAuditLogs] = useState<Record<string, any>[]>([]);
  const [disputes, setDisputes] = useState<Record<string, any>[]>([]);
  const [consents, setConsents] = useState<Record<string, any>>({});

  // Dispute creation
  const [dspOrderId, setDspOrderId] = useState('');
  const [dspReason, setDspReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [nRes, pRes, aRes, dRes, cRes] = await Promise.all([
        shelfZeroApi.getNotifications({
          category: category === 'all' ? undefined : category,
          unread_only: unreadOnly,
        }),
        shelfZeroApi.getNotificationPreferences(),
        shelfZeroApi.getGovernanceAuditLogs(60),
        shelfZeroApi.listDisputes(),
        shelfZeroApi.getGovernanceConsents(),
      ]);
      setNotifications(nRes.notifications);
      setDeliveryInfo(nRes.delivery_channels);
      setPrefs(pRes);
      setAuditLogs(aRes);
      setDisputes(dRes);
      setConsents(cRes);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load notifications & governance');
    }
  }, [category, unreadOnly]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleMarkNotification = async (nid: string, archive = false) => {
    setBusy(true);
    try {
      await shelfZeroApi.updateNotification(nid, { read: true, archive });
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update notification');
    } finally {
      setBusy(false);
    }
  };

  const handlePriorityChange = async (p: Record<string, any>, nextPriority: string) => {
    setBusy(true);
    try {
      await shelfZeroApi.updateNotificationPreference({
        category: p.category,
        in_app_enabled: Boolean(p.in_app_enabled),
        min_priority: nextPriority,
        external_opt_in: Boolean(p.external_opt_in),
        preferred_language: language,
      });
      await loadAll();
      setNotice(`Updated minimum priority for ${String(p.category).replace(/_/g, ' ')} to ${nextPriority}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update preference priority');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePref = async (p: Record<string, any>) => {
    setBusy(true);
    try {
      await shelfZeroApi.updateNotificationPreference({
        category: p.category,
        in_app_enabled: !p.in_app_enabled,
        min_priority: p.min_priority,
        external_opt_in: p.external_opt_in,
        preferred_language: language,
      });
      await loadAll();
      setNotice(`Updated notification preference for ${p.category}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update preference');
    } finally {
      setBusy(false);
    }
  };

  const handleRaiseDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dspReason.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await shelfZeroApi.createDispute({
        order_id: dspOrderId.trim(),
        reason: dspReason.trim(),
      });
      setDspOrderId('');
      setDspReason('');
      setNotice('Dispute recorded cleanly in governance ledger.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to raise dispute');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveDispute = async (disputeId: string) => {
    setBusy(true);
    try {
      await shelfZeroApi.resolveDispute(disputeId, {
        status: 'RESOLVED',
        resolution_notes: 'Reviewed & resolved via operator governance desk.',
      });
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to resolve dispute');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Notifications, Preferences & Governance"
        subtitle={`Scoped strictly for ${authSession?.farmer_name ?? productRole} (${authSession?.org_id ?? authSession?.farmer_id ?? productRole}).`}
        action={
          <Button variant="secondary" onClick={() => void loadAll()}>
            Refresh Center
          </Button>
        }
      />

      {error && (
        <div className="rounded-sm border border-brick bg-brick-tint p-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-sm border border-moss bg-moss-tint p-3 text-sm font-semibold text-moss">
          {notice}
        </div>
      )}

      {/* Honest External Channel Disclosure */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <StatusPill
              status={deliveryInfo.external_whatsapp_enabled ? 'GREEN' : 'AMBER'}
              label={deliveryInfo.external_whatsapp_enabled ? 'In-App + WhatsApp Ready' : 'In-App Active Only'}
            />
            <span className="font-semibold text-ink">
              External WhatsApp/SMS: {deliveryInfo.external_whatsapp_enabled ? 'Configured' : 'Not Configured'}
            </span>
          </div>
          <span className="text-ink-muted">{deliveryInfo.disclosure}</span>
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(['notifications', 'preferences', 'governance'] as const).map((tKey) => (
          <button
            key={tKey}
            type="button"
            onClick={() => setTab(tKey)}
            className={`rounded-full px-4 py-2 text-sm font-bold ${
              tab === tKey
                ? 'bg-moss text-surface'
                : 'border border-border bg-surface text-ink hover:border-moss'
            }`}
          >
            {tKey === 'notifications'
              ? `Notifications (${notifications.length})`
              : tKey === 'preferences'
                ? 'Preferences'
                : 'Consents, Disputes & Audit Log'}
          </button>
        ))}
      </div>

      {tab === 'notifications' && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <h2 className="font-heading text-base font-bold text-ink">In-App Notification Feed</h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded border border-border bg-bg px-2.5 py-1.5 text-xs font-semibold text-ink"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'all' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                />
                Unread only
              </label>
            </div>
          </div>
          {notifications.length === 0 && !error && Object.keys(deliveryInfo).length === 0 ? (
            <SkeletonCard rows={4} />
          ) : notifications.length === 0 ? (
            <EmptyState title="No notifications" description="No active alerts match your selected filter." />
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <div
                  key={n.notification_id}
                  className={`rounded-sm border p-3.5 ${
                    n.read_at ? 'border-border bg-bg/50' : 'border-moss bg-moss-tint/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill
                        status={
                          n.priority === 'CRITICAL'
                            ? 'RED'
                            : n.priority === 'HIGH'
                              ? 'AMBER'
                              : 'GREEN'
                        }
                        label={`${n.priority} • ${n.category}`}
                      />
                      <span className="font-bold text-ink">{n.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-ink-muted">
                        {n.delivery_channel} • external: {n.external_status}
                      </span>
                      {!n.read_at && (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void handleMarkNotification(n.notification_id, false)}
                        >
                          Mark Read
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void handleMarkNotification(n.notification_id, true)}
                      >
                        Archive
                      </Button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-sm text-ink">
                    {language === 'mr' && n.message_mr
                      ? n.message_mr
                      : language === 'hi' && n.message_hi
                        ? n.message_hi
                        : n.message}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'preferences' && (
        <Card>
          <h2 className="mb-3 font-heading text-base font-bold text-ink">Notification Category Preferences</h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {prefs.map((p) => (
              <div
                key={p.category}
                className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-bg p-3 text-sm"
              >
                <div>
                  <div className="font-bold capitalize text-ink">
                    {String(p.category).replace(/_/g, ' ')}
                  </div>
                  <div className="text-xs text-ink-muted">
                    Lang: {p.preferred_language} • Min Priority: {p.min_priority}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Minimum priority for ${p.category}`}
                    disabled={busy}
                    value={p.min_priority}
                    onChange={(e) => void handlePriorityChange(p, e.target.value)}
                    className="h-9 rounded-sm border border-border bg-surface px-2 text-xs font-semibold text-ink"
                  >
                    {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant={p.in_app_enabled ? 'primary' : 'secondary'}
                    disabled={busy}
                    onClick={() => void handleTogglePref(p)}
                  >
                    {p.in_app_enabled ? 'Enabled' : 'Muted'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'governance' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <h2 className="mb-3 font-heading text-base font-bold text-ink">
                Order &amp; Quality Disputes ({disputes.length})
              </h2>
              {['farmer', 'aggregator', 'buyer', 'operator'].includes(productRole) && (
                <form onSubmit={(e) => void handleRaiseDispute(e)} className="mb-4 space-y-2 rounded border border-border bg-bg p-3">
                  <div className="text-xs font-bold uppercase text-ink-muted">Raise New Dispute</div>
                  <input
                    type="text"
                    placeholder="Order or Consignment ID (optional)"
                    value={dspOrderId}
                    onChange={(e) => setDspOrderId(e.target.value)}
                    className="w-full rounded border border-border bg-surface px-3 py-1.5 text-sm text-ink"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Describe quantity/quality discrepancy..."
                    value={dspReason}
                    onChange={(e) => setDspReason(e.target.value)}
                    className="w-full rounded border border-border bg-surface px-3 py-1.5 text-sm text-ink"
                  />
                  <Button type="submit" disabled={busy}>
                    Submit Dispute
                  </Button>
                </form>
              )}

              {disputes.length === 0 ? (
                <EmptyState title="No disputes recorded" description="Disputes submitted on buyer orders or settlements appear here." />
              ) : (
                <div className="space-y-2">
                  {disputes.map((d) => (
                    <div key={d.dispute_id} className="rounded-sm border border-border bg-bg p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-ink">{d.dispute_id}</span>
                        <StatusPill status={d.status === 'RESOLVED' ? 'GREEN' : 'AMBER'} label={d.status} />
                      </div>
                      <p className="mt-1 text-xs text-ink">{d.reason}</p>
                      <div className="mt-1 text-[11px] text-ink-muted">
                        By {d.raised_by} ({d.raised_role}) • Order: {d.order_id || '-'}
                      </div>
                      {productRole === 'operator' && d.status !== 'RESOLVED' && (
                        <Button
                          variant="secondary"
                          className="mt-2"
                          disabled={busy}
                          onClick={() => void handleResolveDispute(d.dispute_id)}
                        >
                          Mark Resolved
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h2 className="mb-3 font-heading text-base font-bold text-ink">
                Consent Registry (Collective &amp; Passport Privacy)
              </h2>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="mb-1.5 font-bold uppercase text-ink-muted">
                    Passport Privacy Consents ({(consents.passport_consents ?? []).length})
                  </div>
                  {(consents.passport_consents ?? []).slice(0, 5).map((p: Record<string, any>) => (
                    <div key={p.lot_id} className="mb-1 flex items-center justify-between rounded border border-border bg-bg p-2">
                      <span className="font-mono font-bold text-ink">{p.lot_id} ({p.crop})</span>
                      <span className="text-ink-muted">
                        Name public: {p.consent?.share_farmer_name ? 'Yes' : 'Redacted'} • Village: {p.consent?.share_village ? 'Yes' : 'District Only'}
                      </span>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="mb-1.5 font-bold uppercase text-ink-muted">
                    Collective Selling Consents ({(consents.collective_consents ?? []).length})
                  </div>
                  {(consents.collective_consents ?? []).slice(0, 5).map((c: Record<string, any>, idx: number) => (
                    <div key={`${c.collective_id}-${c.lot_id}-${idx}`} className="mb-1 flex items-center justify-between rounded border border-border bg-bg p-2">
                      <span className="font-bold text-ink">{c.title} ({c.lot_id})</span>
                      <StatusPill status={c.consent_status === 'CONSENTED' ? 'GREEN' : 'AMBER'} label={c.consent_status} />
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          <Card>
            <h2 className="mb-3 font-heading text-base font-bold text-ink">
              Organization Access &amp; Action Audit Log ({auditLogs.length})
            </h2>
            {auditLogs.length === 0 ? (
              <EmptyState title="No audit events yet" description="Actions on buyer orders, disputes, and IoT auth checks are logged here." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border text-ink-muted">
                    <tr>
                      <th className="py-2 pr-3">Time</th>
                      <th className="py-2 pr-3">Actor</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Resource</th>
                      <th className="py-2">Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.slice(0, 20).map((a) => (
                      <tr key={a.audit_id} className="border-b border-border/50">
                        <td className="py-2 pr-3 font-mono">{new Date(String(a.ts)).toLocaleTimeString()}</td>
                        <td className="py-2 pr-3 font-semibold">{a.actor_id} ({a.actor_role})</td>
                        <td className="py-2 pr-3 font-mono">{a.action}</td>
                        <td className="py-2 pr-3">{a.resource_type} {a.resource_id}</td>
                        <td className="py-2 font-bold">{a.outcome}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};
