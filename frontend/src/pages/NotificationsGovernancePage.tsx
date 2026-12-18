import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Breadcrumbs, Button, Card, DataTable, EmptyState, ErrorState, Input, MetricStrip, PageHeader, Select, SkeletonCard, StatusBadge, StatusPill, Tabs, ToastBanner } from '../components/ui';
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
  const navigate = useNavigate();
  const { productRole, authSession } = useShelfZeroState();
  const { language } = useSiteLanguage();

  const [tab, setTab] = useState<'notifications' | 'preferences' | 'governance'>('notifications');
  const [category, setCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [includeArchived, setIncludeArchived] = useState(false);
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
          status: statusFilter === 'all' ? undefined : statusFilter,
          unread_only: unreadOnly,
          include_archived: includeArchived,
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
  }, [category, statusFilter, unreadOnly, includeArchived]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleMarkNotification = async (
    nid: string,
    opts: { read?: boolean; archive?: boolean; status?: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED' | 'EXPIRED' },
  ) => {
    setBusy(true);
    try {
      await shelfZeroApi.updateNotification(nid, opts);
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
      <Breadcrumbs items={[{ label: 'Governance', to: '/' }, { label: 'Alerts & Governance' }]} />
      <PageHeader
        title="Notifications, Preferences & Governance"
        subtitle={`Scoped strictly for ${authSession?.farmer_name ?? productRole} (${authSession?.org_id ?? authSession?.farmer_id ?? productRole}).`}
        action={
          <Button variant="secondary" onClick={() => void loadAll()}>
            Refresh Center
          </Button>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadAll()} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      <MetricStrip
        columns={4}
        items={[
          { label: 'Active Feed', value: notifications.length, sublabel: 'In-app scoped notifications', tone: notifications.length > 0 ? 'info' : 'default' },
          { label: 'High Priority', value: notifications.filter((n) => n.severity === 'CRITICAL' || n.severity === 'HIGH').length, sublabel: 'Urgent freshness / disruptions', tone: notifications.some((n) => n.severity === 'CRITICAL') ? 'brick' : 'default' },
          { label: 'Recorded Disputes', value: disputes.length, sublabel: 'Quality & settlement escalations', tone: disputes.length > 0 ? 'ochre' : 'default' },
          { label: 'Audit Entries', value: auditLogs.length, sublabel: 'Role & consent governance log' },
        ]}
      />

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
      <Tabs
        variant="segmented"
        ariaLabel="Notification and governance sections"
        activeId={tab}
        onChange={(id) => setTab(id as typeof tab)}
        items={[
          { id: 'notifications', label: 'Notifications', badge: notifications.length },
          { id: 'preferences', label: 'Preferences' },
          { id: 'governance', label: 'Consents, Disputes & Audit Log' },
        ]}
      />

      {tab === 'notifications' && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <h2 className="font-heading text-base font-bold text-ink">In-App Notification Feed</h2>
            <div className="flex flex-wrap items-center gap-3">
              <Select
                aria-label="Filter category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                options={CATEGORIES.map((c) => ({
                  value: c,
                  label: c === 'all' ? 'All Categories' : c.replace(/_/g, ' '),
                }))}
                wrapperClassName="min-w-[180px]"
              />
              <Select
                aria-label="Filter lifecycle state"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All States' },
                  { value: 'ACTIVE', label: 'Active' },
                  { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
                  { value: 'RESOLVED', label: 'Resolved' },
                  { value: 'EXPIRED', label: 'Expired' },
                ]}
                wrapperClassName="min-w-[150px]"
              />
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-moss"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                />
                Unread only
              </label>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-moss"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                />
                Include Archived / Expired
              </label>
            </div>
          </div>
          {notifications.length === 0 && !error && Object.keys(deliveryInfo).length === 0 ? (
            <SkeletonCard rows={4} />
          ) : notifications.length === 0 ? (
            <EmptyState title="No notifications" description="No active alerts match your selected filter." />
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => {
                const nStatus = String(n.status || 'ACTIVE').toUpperCase();
                return (
                  <div
                    key={n.notification_id}
                    className={`rounded-sm border p-3.5 ${
                      nStatus === 'RESOLVED' || nStatus === 'EXPIRED'
                        ? 'border-border/70 bg-bg/35 opacity-80'
                        : n.read_at
                          ? 'border-border bg-bg/50'
                          : 'border-moss bg-moss-tint/30'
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
                          label={`${n.priority} · ${String(n.category).replace(/_/g, ' ')}`}
                        />
                        <StatusBadge
                          tone={
                            nStatus === 'RESOLVED'
                              ? 'success'
                              : nStatus === 'EXPIRED'
                                ? 'neutral'
                                : nStatus === 'ACKNOWLEDGED'
                                  ? 'info'
                                  : 'warning'
                          }
                          label={nStatus}
                        />
                        <span className="font-bold text-ink">{n.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {n.action_url && (
                          <Button variant="secondary" onClick={() => navigate(String(n.action_url))}>
                            Open Record →
                          </Button>
                        )}
                        {nStatus === 'ACTIVE' && (
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void handleMarkNotification(n.notification_id, { read: true, status: 'ACKNOWLEDGED' })}
                          >
                            Acknowledge
                          </Button>
                        )}
                        {nStatus !== 'RESOLVED' && nStatus !== 'EXPIRED' && (
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void handleMarkNotification(n.notification_id, { status: 'RESOLVED' })}
                          >
                            Resolve
                          </Button>
                        )}
                        {!n.archived && (
                          <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void handleMarkNotification(n.notification_id, { archive: true })}
                          >
                            Archive
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm text-ink">
                      {language === 'mr' && n.message_mr
                        ? n.message_mr
                        : language === 'hi' && n.message_hi
                          ? n.message_hi
                          : n.message}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                      <span>Source: In-App Notification Feed</span>
                      <span>Ref: {n.entity_type || 'system'}{n.entity_id ? ` (${n.entity_id})` : ''}</span>
                      <span>Created: {n.created_at ? new Date(n.created_at).toLocaleString('en-IN') : 'Just now'}</span>
                    </div>
                  </div>
                );
              })}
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
                <form onSubmit={(e) => void handleRaiseDispute(e)} className="mb-4 space-y-2.5 rounded-[12px] border border-border bg-bg p-3.5">
                  <div className="text-xs font-bold uppercase text-ink-muted">Raise New Dispute</div>
                  <Input
                    aria-label="Order or consignment ID"
                    type="text"
                    placeholder="Order or Consignment ID (optional)"
                    value={dspOrderId}
                    onChange={(e) => setDspOrderId(e.target.value)}
                  />
                  <Input
                    aria-label="Dispute discrepancy details"
                    type="text"
                    required
                    placeholder="Describe quantity/quality discrepancy..."
                    value={dspReason}
                    onChange={(e) => setDspReason(e.target.value)}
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
            <DataTable
              rows={auditLogs.slice(0, 20)}
              rowKey={(a) => String(a.audit_id)}
              emptyTitle="No audit events yet"
              emptyDescription="Actions on buyer orders, disputes, and IoT auth checks are logged here."
              columns={[
                {
                  key: 'ts',
                  header: 'Time',
                  sortValue: (a) => String(a.ts),
                  render: (a) => <span className="font-mono text-xs">{new Date(String(a.ts)).toLocaleTimeString()}</span>,
                },
                {
                  key: 'actor',
                  header: 'Actor',
                  sortValue: (a) => String(a.actor_id),
                  render: (a) => <span className="font-semibold">{a.actor_id} ({a.actor_role})</span>,
                },
                {
                  key: 'action',
                  header: 'Action',
                  render: (a) => <span className="font-mono text-xs">{a.action}</span>,
                },
                {
                  key: 'resource',
                  header: 'Resource',
                  render: (a) => <span>{a.resource_type} {a.resource_id}</span>,
                },
                {
                  key: 'outcome',
                  header: 'Outcome',
                  render: (a) => (
                    <StatusBadge
                      tone={String(a.outcome).toUpperCase().includes('DENY') ? 'danger' : 'success'}
                      label={String(a.outcome)}
                      dot
                    />
                  ),
                },
              ]}
            />
          </Card>
        </div>
      )}
    </div>
  );
};
