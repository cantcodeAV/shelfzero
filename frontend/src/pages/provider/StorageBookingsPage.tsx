import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  ConfirmationDialog,
  CropVisual,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  SegmentedControl,
  Select,
  SkeletonCard,
  StatusPill,
} from '../../components/ui';
import { NextStep, type NextStepProps } from '../../components/guide/NextStep';
import { WelcomeRoad } from '../../components/guide/WelcomeRoad';
import { useShelfZeroState } from '../../hooks';
import { statusText } from '../../lib/providerWords';
import { l3, useWords } from '../../lib/words';
import { showList } from '../../lib/showList';
import { shelfZeroApi } from '../../services/api';
import type { FarmerBookingRecord, StorageBookingRecord } from '../../types/shelfzero';

export const StorageBookingsPage: React.FC = () => {
  const t = useWords();
  const { w, crop, weight, num } = t;
  const { authSession, hubs, providerIds, setProviderId, refreshState, tickCount } = useShelfZeroState();
  const isLockedOrg = Boolean(authSession?.role === 'storage' && authSession?.org_id);
  const activeHubId = isLockedOrg && authSession?.org_id ? authSession.org_id : providerIds.hubId;
  const hub = hubs.find((h) => h.hub_id === activeHubId) ?? hubs[0];

  const [bookings, setBookings] = useState<FarmerBookingRecord[]>([]);
  const [wfBookings, setWfBookings] = useState<StorageBookingRecord[]>([]);
  const [chamberChoices, setChamberChoices] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'REQUESTED' | 'ACTIVE' | 'CLOSED'>('ALL');
  const [initialLoading, setInitialLoading] = useState(true);
  const [rejectTarget, setRejectTarget] = useState<{ kind: 'farmer' | 'wf'; id: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!hub) return;
    try {
      const [list, allWf] = await Promise.all([
        shelfZeroApi.getHubBookings(hub.hub_id),
        shelfZeroApi.listStorageBookings().catch(() => [] as StorageBookingRecord[]),
      ]);
      const activeWfList = allWf.filter((b) => b.hub_id === hub.hub_id);
      const wfKeys = new Set(activeWfList.map((b) => `${b.lot_id}:${Number(b.requested_qty_q).toFixed(1)}`));
      setBookings(list.filter((b) => !wfKeys.has(`${b.lot_id}:${Number(b.quantity_q).toFixed(1)}`)));
      setWfBookings(activeWfList);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : w(l3('Could not load bookings.', 'बुकिंग उघडल्या नाहीत.', 'बुकिंग नहीं खुल सकीं।')),
      );
    } finally {
      setInitialLoading(false);
    }
  }, [hub, w]);

  const handleWfStatus = async (bookingId: string, status: string, chamberId?: string) => {
    setBusyId(bookingId);
    setError(null);
    try {
      await shelfZeroApi.updateStorageBooking(bookingId, { status, ...(chamberId ? { chamber_id: chamberId } : {}) });
      await Promise.all([loadBookings(), refreshState()]);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : w(l3('Could not update booking.', 'बुकिंग बदलता आली नाही.', 'बुकिंग अपडेट नहीं हुई।')),
      );
    } finally {
      setBusyId(null);
    }
  };

  useEffect(() => {
    void loadBookings();
  }, [loadBookings, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void loadBookings(), 5000);
    return () => window.clearInterval(id);
  }, [loadBookings]);

  const handleStatus = async (bookingId: string, status: string) => {
    setBusyId(bookingId);
    setError(null);
    try {
      await shelfZeroApi.updateBookingStatus(bookingId, status);
      await Promise.all([loadBookings(), refreshState()]);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : w(l3('Could not update booking.', 'बुकिंग बदलता आली नाही.', 'बुकिंग अपडेट नहीं हुई।')),
      );
    } finally {
      setBusyId(null);
    }
  };

  if (!hub) return null;

  const pendingReqCount =
    bookings.filter((b) => b.status === 'REQUESTED').length +
    wfBookings.filter((wb) => wb.status === 'REQUESTED').length;
  const activeStoredCount =
    bookings.filter((b) => b.status === 'BOOKED' || b.status === 'STORED').length +
    wfBookings.filter((wb) => wb.status === 'APPROVED' || wb.status === 'RECEIVED_IN_STORAGE').length;
  const usedLoadQ = hub.chambers.reduce((s, c) => s + c.occupied_q + Number(c.reserved_q ?? 0), 0);
  const totalCapQ = hub.chambers.reduce((s, c) => s + c.capacity_q, 0);

  const matchesFilter = (st: string) => {
    if (statusFilter === 'REQUESTED') return st === 'REQUESTED';
    if (statusFilter === 'ACTIVE') return ['BOOKED', 'STORED', 'APPROVED', 'RECEIVED_IN_STORAGE', 'RELEASE_REQUESTED'].includes(st);
    if (statusFilter === 'CLOSED') return ['TAKEN_OUT', 'RELEASED', 'REJECTED', 'CANCELLED'].includes(st);
    return true;
  };
  const visibleFarmerBookings = bookings.filter((b) => matchesFilter(b.status));
  const visibleWfBookings = wfBookings.filter((wb) => matchesFilter(wb.status));

  const nextHint = (st: string) => {
    if (st === 'REQUESTED')
      return w(
        l3(
          'Say yes to hold space, or decline to keep it free.',
          'जागा ठेवायला हो म्हणा, नाहीतर नाकारा.',
          'जगह रखने के लिए हाँ कहें, या मना करें।',
        ),
      );
    if (st === 'APPROVED')
      return w(
        l3(
          'When the crop reaches you, tap Mark arrived.',
          'पीक आल्यावर माल आला दाबा.',
          'फसल आने पर माल आया दबाएँ।',
        ),
      );
    if (st === 'STORED' || st === 'RECEIVED_IN_STORAGE' || st === 'RELEASE_REQUESTED')
      return w(
        l3(
          'When they collect the crop, tap Mark taken out.',
          'ते पीक घेऊन गेल्यावर बाहेर नेले दाबा.',
          'वे फसल ले जाएँ तो ले गए दबाएँ।',
        ),
      );
    return '';
  };

  const next: NextStepProps = pendingReqCount > 0
    ? {
        icon: 'warehouse',
        urgent: true,
        title: pendingReqCount === 1
          ? w(l3('1 farmer is waiting for your answer', '१ शेतकरी तुमच्या उत्तराची वाट पाहत आहे', '1 किसान आपके जवाब का इंतज़ार कर रहा है'))
          : w(l3('{n} farmers are waiting for your answer', '{n} शेतकरी तुमच्या उत्तराची वाट पाहत आहेत', '{n} किसान आपके जवाब का इंतज़ार कर रहे हैं'), { n: num(pendingReqCount) }),
        text: w(l3('Say yes or no, so they know where to bring the crop.', 'हो किंवा नाही सांगा, म्हणजे पीक कुठे आणायचे ते त्यांना कळेल.', 'हाँ या ना बताएँ, ताकि उन्हें पता चले कि फसल कहाँ लानी है।')),
        action: { label: w(l3('Answer now', 'आता उत्तर द्या', 'अभी जवाब दें')), onClick: () => { setStatusFilter('REQUESTED'); showList(); } },
      }
    : activeStoredCount > 0
      ? {
          icon: 'check',
          title: w(l3('No one is waiting', 'कोणीही वाट पाहत नाही', 'कोई इंतज़ार में नहीं है')),
          text: w(l3('See the crops you are keeping now.', 'आत्ता ठेवलेली पिके पहा.', 'अभी रखी हुई फसलें देखें।')),
          action: { label: w(l3('See stored crops', 'ठेवलेली पिके पहा', 'रखी फसलें देखें')), onClick: () => { setStatusFilter('ACTIVE'); showList(); } },
        }
      : {
          icon: 'warehouse',
          title: w(l3('Show farmers your free space', 'शेतकऱ्यांना मोकळी जागा दाखवा', 'किसानों को खाली जगह दिखाएँ')),
          text: w(l3('Check your rooms and price. Requests will come here.', 'खोल्या आणि दर तपासा. विनंत्या इथे येतील.', 'कमरे और दाम जाँचें। अनुरोध यहाँ आएँगे।')),
          action: { label: w(l3('My rooms', 'माझ्या खोल्या', 'मेरे कमरे')), to: '/store/details' },
        };

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/store/details"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:border-moss hover:text-moss"
            >
              <Icon name="warehouse" className="h-4 w-4" />
              <span>{w(l3('My rooms', 'माझ्या खोल्या', 'मेरे कमरे'))}</span>
            </Link>
            {isLockedOrg ? (
              <span className="inline-flex min-h-[44px] max-w-full items-center truncate rounded-sm border border-border bg-surface px-4 text-sm font-semibold text-soil">
                {hub.name} ({hub.block})
              </span>
            ) : (
              <Select
                aria-label={w(l3('Viewing as storage hub', 'शीतगृह निवडा', 'गोदाम चुनें'))}
                value={hub.hub_id}
                onChange={(e) => setProviderId('hubId', e.target.value)}
                wrapperClassName="min-w-[230px]"
                options={hubs.map((h) => ({ value: h.hub_id, label: `${h.name} (${h.block})` }))}
              />
            )}
          </div>
        }
      />

      <NextStep {...next} />
      <WelcomeRoad />

      <div className="grid grid-cols-3 divide-x divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75">
        <div className="px-4 py-4 sm:px-5">
          <div className="text-xs font-semibold text-ink-muted">
            {w(l3('Waiting for you', 'तुमच्या उत्तराची वाट', 'आपके जवाब का इंतज़ार'))}
          </div>
          <div className={`mt-1 sz-num text-2xl font-extrabold ${pendingReqCount > 0 ? 'text-ochre' : 'text-ink'}`}>
            {num(pendingReqCount)}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">
            {w(l3('Stored or approved', 'ठेवलेला माल', 'रखा हुआ माल'))}
          </div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">{num(activeStoredCount)}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">
            {w(l3('Space used', 'वापरलेली जागा', 'भरी जगह'))}
          </div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ink">
            {num(usedLoadQ.toFixed(1))} / {weight(totalCapQ)}
          </div>
        </div>
      </div>

      <div id="work-list" className="scroll-mt-24" />
      <SegmentedControl
        ariaLabel={w(l3('Filter bookings', 'बुकिंग गाळा', 'बुकिंग छाँटें'))}
        value={statusFilter}
        onChange={setStatusFilter}
        options={[
          { id: 'ALL', label: w(l3('All', 'सर्व', 'सब')), badge: bookings.length + wfBookings.length },
          { id: 'REQUESTED', label: w(l3('Waiting', 'प्रतीक्षेत', 'इंतज़ार')), badge: pendingReqCount },
          { id: 'ACTIVE', label: w(l3('Stored', 'साठवलेले', 'रखा हुआ')), badge: activeStoredCount },
          { id: 'CLOSED', label: w(l3('Done', 'पूर्ण', 'पूर्ण')) },
        ]}
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void loadBookings()} />}

      {initialLoading && bookings.length === 0 && wfBookings.length === 0 ? (
        <SkeletonCard rows={4} />
      ) : visibleFarmerBookings.length === 0 && visibleWfBookings.length === 0 ? (
        <EmptyState
          title={w(l3('No bookings here yet', 'इथे अजून बुकिंग नाहीत', 'यहाँ अभी कोई बुकिंग नहीं है'))}
          description={w(
            l3(
              'When a farmer or farmer company asks to store a crop, it shows up here.',
              'शेतकरी किंवा कंपनी पीक ठेवायची विनंती करेल तेव्हा ते इथे दिसेल.',
              'जब कोई किसान या कंपनी फसल रखने का अनुरोध करेगी, वह यहाँ दिखेगी।',
            ),
          )}
        />
      ) : visibleFarmerBookings.length > 0 ? (
        <div className="space-y-3">
          {visibleFarmerBookings.map((b) => {
            const ch = hub.chambers.find((c) => c.chamber_id === b.provider_id);
            const hubFree = hub.chambers.reduce(
              (s, c) => s + Math.max(0, c.capacity_q - c.occupied_q - (c.reserved_q ?? 0)),
              0,
            );
            const freeQ = ch
              ? Math.max(0, Number((ch.capacity_q - ch.occupied_q - (ch.reserved_q ?? 0)).toFixed(1)))
              : Number(hubFree.toFixed(1));
            const hasSpace = freeQ >= b.quantity_q;
            const hint = nextHint(b.status);
            return (
              <Card key={b.booking_id}>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <CropVisual crop={b.crop} size="sm" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-lg font-bold text-ink">
                          {crop(b.crop)} · <span className="sz-num">{weight(b.quantity_q)}</span>
                        </span>
                        <StatusPill
                          status={
                            b.status === 'REJECTED'
                              ? 'RED'
                              : b.status === 'REQUESTED'
                                ? 'AMBER'
                                : 'GREEN'
                          }
                          label={statusText(t, b.status)}
                        />
                      </div>
                      <p className="mt-1 text-sm text-ink-muted">
                        <strong className="text-ink">{b.requester_name || b.farmer_id}</strong> · {b.provider_name} ({freeQ} q {w(l3('free', 'मोकळे', 'खाली'))}) · {b.duration_days ?? 7}{' '}
                        {w(l3('days', 'दिवस', 'दिन'))}
                      </p>
                      {b.status === 'REQUESTED' && !hasSpace ? (
                        <p className="mt-1.5 text-sm font-semibold text-brick">
                          {w(
                            l3(
                              'Not enough free space ({free} q left for {need} q).',
                              'पुरेशी जागा नाही ({need} साठी फक्त {free} मोकळे).',
                              'पर्याप्त जगह नहीं है ({need} के लिए केवल {free} खाली)।',
                            ),
                            { free: String(freeQ), need: String(b.quantity_q) },
                          )}
                        </p>
                      ) : hint ? (
                        <p className={`mt-1.5 text-sm font-semibold ${b.status === 'REQUESTED' ? 'text-ochre' : 'text-moss-dark'}`}>
                          {hint}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {b.status === 'REQUESTED' && (
                      <>
                        <Button
                          variant="primary"
                          size="lg"
                          disabled={!hasSpace || busyId === b.booking_id}
                          onClick={() => void handleStatus(b.booking_id, 'STORED')}
                        >
                          {w(l3('Accept and store', 'स्वीकारा आणि ठेवा', 'स्वीकार करें और रखें'))}
                        </Button>
                        <Button
                          variant="warn"
                          size="lg"
                          disabled={busyId === b.booking_id}
                          onClick={() =>
                            setRejectTarget({
                              kind: 'farmer',
                              id: b.booking_id,
                              label: `${weight(b.quantity_q)} ${crop(b.crop)} (${b.requester_name || b.farmer_id})`,
                            })
                          }
                        >
                          {w(l3('Decline', 'नाही', 'मना करें'))}
                        </Button>
                      </>
                    )}

                    {b.status === 'STORED' && (
                      <Button
                        variant="secondary"
                        size="lg"
                        disabled={busyId === b.booking_id}
                        onClick={() => void handleStatus(b.booking_id, 'TAKEN_OUT')}
                      >
                        {w(l3('Mark taken out', 'बाहेर नेले', 'ले गए'))}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}

      {visibleWfBookings.length > 0 && (
        <div className="space-y-3 pt-2">
          <h2 className="font-heading text-base font-bold text-soil">
            {w(l3('Group and direct requests', 'गट आणि थेट विनंत्या', 'समूह और सीधी बुकिंग'))} ({visibleWfBookings.length})
          </h2>
          {visibleWfBookings.map((wb) => {
            const hint = nextHint(wb.status);
            return (
              <Card key={wb.booking_id}>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading text-lg font-bold text-ink">
                        {crop(wb.crop)} · <span className="sz-num">{weight(wb.requested_qty_q)}</span>
                      </span>
                      <StatusPill
                        status={
                          wb.status === 'REJECTED' || wb.status === 'CANCELLED'
                            ? 'RED'
                            : wb.status === 'REQUESTED'
                              ? 'AMBER'
                              : 'GREEN'
                        }
                        label={statusText(t, wb.status)}
                      />
                    </div>
                      <p className="mt-1 text-sm text-ink-muted">
                        <strong className="text-ink">{wb.farmer_name}</strong> · {hub.chambers.find((c) => c.chamber_id === wb.chamber_id)?.name ?? wb.chamber_id} · {num(wb.duration_days)}{' '}
                        {w(l3('days', 'दिवस', 'दिन'))}
                      </p>
                    {hint && (
                      <p className={`mt-1.5 text-sm font-semibold ${wb.status === 'REQUESTED' ? 'text-ochre' : 'text-moss-dark'}`}>
                        {hint}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {wb.status === 'REQUESTED' && (
                      <>
                        <Select
                          aria-label={w(l3('Choose room', 'खोली निवडा', 'कमरा चुनें'))}
                          value={chamberChoices[wb.booking_id] ?? wb.chamber_id}
                          onChange={(e) =>
                            setChamberChoices((prev) => ({ ...prev, [wb.booking_id]: e.target.value }))
                          }
                          wrapperClassName="min-w-[210px]"
                          options={hub.chambers.map((c) => {
                            const free = Math.max(0, c.capacity_q - c.occupied_q - (c.reserved_q ?? 0));
                            return {
                              value: c.chamber_id,
                              label: `${c.name} (${c.temp_c}°C · ${w(l3('{q} free', '{q} मोकळे', '{q} खाली'), { q: weight(free) })})`,
                            };
                          })}
                        />
                        <Button
                          variant="primary"
                          size="lg"
                          loading={busyId === wb.booking_id}
                          disabled={busyId === wb.booking_id}
                          onClick={() => void handleWfStatus(wb.booking_id, 'APPROVED', chamberChoices[wb.booking_id] ?? wb.chamber_id)}
                        >
                          {w(l3('Approve', 'मंजूर करा', 'मंज़ूर करें'))}
                        </Button>
                        <Button
                          variant="warn"
                          size="lg"
                          disabled={busyId === wb.booking_id}
                          onClick={() =>
                            setRejectTarget({
                              kind: 'wf',
                              id: wb.booking_id,
                              label: `${weight(wb.requested_qty_q)} ${crop(wb.crop)} (${wb.farmer_name})`,
                            })
                          }
                        >
                          {w(l3('Decline', 'नाही', 'मना करें'))}
                        </Button>
                      </>
                    )}
                    {wb.status === 'APPROVED' && (
                      <Button
                        variant="primary"
                        size="lg"
                        loading={busyId === wb.booking_id}
                        disabled={busyId === wb.booking_id}
                        onClick={() => void handleWfStatus(wb.booking_id, 'RECEIVED_IN_STORAGE')}
                      >
                        {w(l3('Mark arrived', 'माल आला', 'माल आया'))}
                      </Button>
                    )}
                    {(wb.status === 'RECEIVED_IN_STORAGE' || wb.status === 'RELEASE_REQUESTED') && (
                      <Button
                        variant="secondary"
                        size="lg"
                        loading={busyId === wb.booking_id}
                        disabled={busyId === wb.booking_id}
                        onClick={() => void handleWfStatus(wb.booking_id, 'RELEASED')}
                      >
                        {w(l3('Mark taken out', 'बाहेर नेले', 'ले गए'))}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {rejectTarget && (
        <ConfirmationDialog
          open={Boolean(rejectTarget)}
          onClose={() => {
            if (!busyId) setRejectTarget(null);
          }}
          onConfirm={async () => {
            const target = rejectTarget;
            if (target.kind === 'farmer') {
              await handleStatus(target.id, 'REJECTED');
            } else {
              await handleWfStatus(target.id, 'REJECTED');
            }
            setRejectTarget(null);
          }}
          title={w(l3('Decline this booking?', 'ही बुकिंग नाकारायची?', 'यह बुकिंग मना करें?'))}
          message={`${rejectTarget.label}. ${w(
            l3(
              'The held room space will be free again.',
              'राखून ठेवलेली जागा पुन्हा मोकळी होईल.',
              'रोकी गई जगह फिर से खाली हो जाएगी।',
            ),
          )}`}
          confirmLabel={w(l3('Yes, decline', 'हो, नाकारा', 'हाँ, मना करें'))}
          cancelLabel={w(l3('Keep waiting', 'ठेवा', 'रहने दें'))}
          variant="warn"
          loading={busyId === rejectTarget.id}
          error={error}
        />
      )}
    </div>
  );
};
