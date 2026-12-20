import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, DataTable, EmptyState, ErrorState, Input, PageHeader, Select, SkeletonCard, StatusBadge, StatusPill, Tabs, ToastBanner } from '../components/ui';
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

/** Plain names for the kinds of news; the translator knows each of them. */
const KIND: Record<string, string> = {
  lot_freshness_risk: 'A crop is spoiling',
  storage_condition_warning: 'The cold room has a problem',
  storage_booking_update: 'News about my storage',
  buyer_offer_order: "A buyer's offer or order",
  collective_consent_request: 'A group asks me to join',
  transport_update: 'News about my truck',
  trip_disruption: 'A truck is late or stuck',
  surplus_rescue_opportunity: 'A chance for a quick sale',
  weather_warning: 'Bad weather is coming',
  settlement_update: 'News about my money',
  administrative_incident: 'Other important news',
};
const kindName = (c: unknown) => KIND[String(c).toLowerCase()] ?? String(c).replace(/_/g, ' ').toLowerCase();
const PRIORITY: Record<string, string> = { LOW: 'For information', MEDIUM: 'Useful', HIGH: 'Important', CRITICAL: 'Urgent' };
const STATE: Record<string, string> = { ACTIVE: 'New', ACKNOWLEDGED: 'Seen', RESOLVED: 'Done', EXPIRED: 'Old' };
const LEVEL: Record<string, string> = { LOW: 'All news', MEDIUM: 'Useful news', HIGH: 'Important news', CRITICAL: 'Only urgent news' };
const LANGUAGE: Record<string, string> = { en: 'English', mr: 'मराठी', hi: 'हिन्दी' };

export const NotificationsGovernancePage: React.FC = () => {
  const navigate = useNavigate();
  const { productRole } = useShelfZeroState();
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
      setError(e instanceof Error ? e.message : 'Could not load your messages. Try again.');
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
      setError(e instanceof Error ? e.message : 'That did not work. Try again.');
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
      setNotice('Saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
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
      setNotice('Saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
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
      setNotice('Complaint sent. We will look at it.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the complaint. Try again.');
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
      setError(e instanceof Error ? e.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sz-shell">
      <PageHeader
        action={
          <Button variant="secondary" onClick={() => void loadAll()}>
            Refresh
          </Button>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadAll()} />}
      {notice && (
        <ToastBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />
      )}

      {/* Compact 1-Row Hairline Summary Strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75 sm:grid-cols-4 sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">New messages</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{notifications.length}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">Urgent</div>
          <div className={`mt-1 sz-num text-2xl font-extrabold ${notifications.some((n) => n.priority === 'CRITICAL') ? 'text-brick' : 'text-ink'}`}>
            {notifications.filter((n) => n.priority === 'CRITICAL' || n.priority === 'HIGH').length}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">Complaints</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ochre">{disputes.length}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">Who did what</div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{auditLogs.length}</div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        variant="segmented"
        ariaLabel="Parts of this page"
        activeId={tab}
        onChange={(id) => setTab(id as typeof tab)}
        items={[
          { id: 'notifications', label: 'Messages', badge: notifications.length },
          { id: 'preferences', label: 'What to tell me' },
          { id: 'governance', label: 'Complaints and privacy' },
        ]}
      />

      {tab === 'notifications' && (
        <section className="overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
            <h2 className="font-heading text-base font-bold text-ink">Messages</h2>
            <div className="flex flex-wrap items-center gap-3">
              <Select
                aria-label="Show one kind"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                options={CATEGORIES.map((c) => ({
                  value: c,
                  label: c === 'all' ? 'All kinds' : c.replace(/_/g, ' '),
                }))}
                wrapperClassName="min-w-[165px]"
              />
              <Select
                aria-label="New or old"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'New and old' },
                  { value: 'ACTIVE', label: 'Open' },
                  { value: 'ACKNOWLEDGED', label: 'Seen' },
                  { value: 'RESOLVED', label: 'Resolved' },
                  { value: 'EXPIRED', label: 'Old' },
                ]}
                wrapperClassName="min-w-[135px]"
              />
              <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                <input type="checkbox" className="h-4 w-4 accent-moss" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
                Only unread
              </label>
              <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
                <input type="checkbox" className="h-4 w-4 accent-moss" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
                Put away
              </label>
            </div>
          </div>

          {notifications.length === 0 && !error && Object.keys(deliveryInfo).length === 0 ? (
            <div className="p-5"><SkeletonCard rows={4} /></div>
          ) : notifications.length === 0 ? (
            <div className="p-5"><EmptyState title="No messages" description="Nothing to show here. New messages will come here." /></div>
          ) : (
            <div className="divide-y divide-border/70">
              {notifications.map((n) => {
                const nStatus = String(n.status || 'ACTIVE').toUpperCase();
                return (
                  <div
                    key={n.notification_id}
                    className={`px-5 py-4 transition-colors ${
                      nStatus === 'RESOLVED' || nStatus === 'EXPIRED'
                        ? 'opacity-65'
                        : n.read_at
                          ? ''
                          : 'bg-moss-tint/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill
                          status={n.priority === 'CRITICAL' ? 'RED' : n.priority === 'HIGH' ? 'AMBER' : 'GREEN'}
                          label={PRIORITY[String(n.priority)] ?? String(n.priority)}
                        />
                        <StatusBadge
                          tone={nStatus === 'RESOLVED' ? 'success' : nStatus === 'EXPIRED' ? 'neutral' : nStatus === 'ACKNOWLEDGED' ? 'info' : 'warning'}
                          label={STATE[nStatus] ?? nStatus}
                        />
                        <span className="font-heading text-sm font-bold text-ink">{n.title}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {n.action_url && (
                          <Button variant="secondary" size="sm" onClick={() => navigate(String(n.action_url))}>
                            Open →
                          </Button>
                        )}
                        {nStatus === 'ACTIVE' && (
                          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleMarkNotification(n.notification_id, { read: true, status: 'ACKNOWLEDGED' })}>
                            I saw it
                          </Button>
                        )}
                        {nStatus !== 'RESOLVED' && nStatus !== 'EXPIRED' && (
                          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleMarkNotification(n.notification_id, { status: 'RESOLVED' })}>
                            It is done
                          </Button>
                        )}
                        {!n.archived && (
                          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void handleMarkNotification(n.notification_id, { archive: true })}>
                            Put it away
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm text-ink-muted">
                      {language === 'mr' && n.message_mr ? n.message_mr : language === 'hi' && n.message_hi ? n.message_hi : n.message}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'preferences' && (
        <section className="overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="font-heading text-base font-bold text-ink">What we tell you about</h2>
          </div>
          <div className="divide-y divide-border/70">
            {prefs.map((p) => (
              <div key={p.category} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                <div>
                  <div className="font-bold text-ink">{kindName(p.category)}</div>
                  <div className="text-xs text-ink-muted">Language: {LANGUAGE[p.preferred_language] ?? p.preferred_language}</div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={'How important it must be'}
                    disabled={busy}
                    value={p.min_priority}
                    onChange={(e) => void handlePriorityChange(p, e.target.value)}
                    className="h-9 rounded-sm border border-border bg-bg px-2.5 text-xs font-semibold text-ink"
                  >
                    {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((lvl) => (
                      <option key={lvl} value={lvl}>{LEVEL[lvl]}</option>
                    ))}
                  </select>
                  <Button variant={p.in_app_enabled ? 'primary' : 'secondary'} size="sm" disabled={busy} onClick={() => void handleTogglePref(p)}>
                    {p.in_app_enabled ? 'On' : 'Off'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'governance' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75">
              <h2 className="border-b border-border/70 pb-3 font-heading text-base font-bold text-ink">
                Complaints ({disputes.length})
              </h2>
              {['farmer', 'aggregator', 'buyer', 'operator'].includes(productRole) && (
                <form onSubmit={(e) => void handleRaiseDispute(e)} className="mt-4 space-y-2.5 rounded-md bg-wash p-4">
                  <div className="text-xs font-bold text-ink-muted">Make a complaint</div>
                  <Input aria-label="Order number" type="text" placeholder="Order number (if you have it)" value={dspOrderId} onChange={(e) => setDspOrderId(e.target.value)} />
                  <Input aria-label="What went wrong" type="text" required placeholder="Say what went wrong. For example, the weight was less." value={dspReason} onChange={(e) => setDspReason(e.target.value)} />
                  <Button type="submit" size="sm" disabled={busy}>Send complaint</Button>
                </form>
              )}
              {disputes.length === 0 ? (
                <div className="mt-4"><EmptyState title="No complaints" description="If someone complains about an order, it shows here." /></div>
              ) : (
                <div className="mt-4 divide-y divide-border/70">
                  {disputes.map((d) => (
                    <div key={d.dispute_id} className="py-3 text-sm first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-ink">{d.dispute_id}</span>
                        <StatusPill status={d.status === 'RESOLVED' ? 'GREEN' : 'AMBER'} label={d.status} />
                      </div>
                      <p className="mt-1 text-xs text-ink">{d.reason}</p>
                      <div className="mt-1 text-xs text-ink-muted">From {d.raised_by} ({d.raised_role}) · Order: {d.order_id || '-'}</div>
                      {productRole === 'operator' && d.status !== 'RESOLVED' && (
                        <Button variant="secondary" size="sm" className="mt-2" disabled={busy} onClick={() => void handleResolveDispute(d.dispute_id)}>
                          It is settled
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-lg bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75">
              <h2 className="border-b border-border/70 pb-3 font-heading text-base font-bold text-ink">
                Who can see your details
              </h2>
              <div className="mt-4 space-y-4 text-xs">
                <div>
                  <div className="mb-1.5 font-bold text-ink-muted">On your QR record ({(consents.passport_consents ?? []).length})</div>
                  <div className="divide-y divide-border/60">
                    {(consents.passport_consents ?? []).slice(0, 6).map((p: Record<string, any>) => (
                      <div key={p.lot_id} className="flex items-center justify-between py-2">
                        <span className="font-mono font-bold text-ink">{p.lot_id} ({p.crop})</span>
                        <span className="text-ink-muted">
                          Name: {p.consent?.share_farmer_name ? 'Everyone sees it' : 'Hidden'} · Village: {p.consent?.share_village ? 'Everyone sees it' : 'Only the district'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 font-bold text-ink-muted">Your answers to groups ({(consents.collective_consents ?? []).length})</div>
                  <div className="divide-y divide-border/60">
                    {(consents.collective_consents ?? []).slice(0, 6).map((c: Record<string, any>, idx: number) => (
                      <div key={`${c.collective_id}-${c.lot_id}-${idx}`} className="flex items-center justify-between py-2">
                        <span className="font-bold text-ink">{c.title} ({c.lot_id})</span>
                        <StatusPill status={c.consent_status === 'CONSENTED' ? 'GREEN' : 'AMBER'} label={c.consent_status} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>

          <section className="rounded-lg bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75">
            <h2 className="mb-3 font-heading text-base font-bold text-ink">
              Who did what ({auditLogs.length})
            </h2>
            <DataTable
              rows={auditLogs.slice(0, 20)}
              rowKey={(a) => String(a.audit_id)}
              emptyTitle="No audit events yet"
              emptyDescription="Actions on orders, disputes, and auth checks are logged here."
              columns={[
                { key: 'ts', header: 'When', sortValue: (a) => String(a.ts), render: (a) => <span className="font-mono text-xs">{new Date(String(a.ts)).toLocaleTimeString()}</span> },
                { key: 'actor', header: 'Who', sortValue: (a) => String(a.actor_id), render: (a) => <span className="font-semibold">{a.actor_id} ({a.actor_role})</span> },
                { key: 'action', header: 'Did what', render: (a) => <span className="font-mono text-xs">{a.action}</span> },
                { key: 'resource', header: 'On what', render: (a) => <span>{a.resource_type} {a.resource_id}</span> },
                { key: 'outcome', header: 'Result', render: (a) => <StatusBadge tone={String(a.outcome).toUpperCase().includes('DENY') ? 'danger' : 'success'} label={String(a.outcome)} dot /> },
              ]}
            />
          </section>
        </div>
      )}
    </div>
  );
};
