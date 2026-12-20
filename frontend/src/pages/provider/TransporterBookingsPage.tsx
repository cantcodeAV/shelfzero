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
  Select,
  SkeletonCard,
  StatusPill,
  Tabs,
} from '../../components/ui';
import { NextStep, type NextStepProps } from '../../components/guide/NextStep';
import { WelcomeRoad } from '../../components/guide/WelcomeRoad';
import { useShelfZeroState } from '../../hooks';
import { statusText } from '../../lib/providerWords';
import { l3, useWords } from '../../lib/words';
import { showList } from '../../lib/showList';
import { shelfZeroApi } from '../../services/api';
import type { FarmerBookingRecord, TransporterInfo } from '../../types/shelfzero';

export const TransporterBookingsPage: React.FC = () => {
  const t = useWords();
  const { w, crop, weight, num } = t;
  const { authSession, providerIds, setProviderId, refreshState, tickCount } = useShelfZeroState();
  const isLockedOrg = Boolean(authSession?.role === 'transport' && authSession?.org_id);
  const activeOwnerId = isLockedOrg && authSession?.org_id ? authSession.org_id : providerIds.transporterId;

  const [transporters, setTransporters] = useState<TransporterInfo[]>([]);
  const activeTrObj = transporters.find((tr) => tr.owner_id === activeOwnerId);
  const [bookings, setBookings] = useState<FarmerBookingRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [rejectConfirm, setRejectConfirm] = useState<FarmerBookingRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [trns, list] = await Promise.all([
        shelfZeroApi.getTransporters(),
        shelfZeroApi.getOwnerTransportBookings(activeOwnerId),
      ]);
      setTransporters(trns);
      setBookings(list);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : w(l3('Could not load pickups.', 'कामे उघडली नाहीत.', 'काम नहीं खुल सके।')),
      );
    } finally {
      setLoading(false);
    }
  }, [activeOwnerId, w]);

  useEffect(() => {
    void load();
  }, [load, tickCount]);

  useEffect(() => {
    const id = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(id);
  }, [load]);

  const handleStatus = async (bookingId: string, status: string) => {
    setBusyId(bookingId);
    setError(null);
    try {
      await shelfZeroApi.updateBookingStatus(bookingId, status);
      await Promise.all([load(), refreshState()]);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : w(l3('Could not update this job.', 'हे काम बदलता आले नाही.', 'यह काम अपडेट नहीं हुआ।')),
      );
    } finally {
      setBusyId(null);
    }
  };

  const nextStepText = (status: string) => {
    if (status === 'REQUESTED')
      return w(
        l3(
          'Say yes to hold space on your truck, or no to free it.',
          'ट्रकवर जागा ठेवायला हो म्हणा, नाहीतर नाही म्हणा.',
          'ट्रक में जगह रखने के लिए हाँ कहें, नहीं तो ना कहें।',
        ),
      );
    if (status === 'BOOKED')
      return w(
        l3(
          'Pick up the crop, then tap On the road.',
          'पीक उचला, मग वाटेत आहे दाबा.',
          'फसल उठाएँ, फिर रास्ते में है दबाएँ।',
        ),
      );
    if (status === 'IN_TRANSIT')
      return w(
        l3(
          'Drop off the crop, then tap Delivered.',
          'पीक पोहोचवा, मग पोहोचले दाबा.',
          'फसल पहुँचाएँ, फिर पहुँच गया दबाएँ।',
        ),
      );
    if (status === 'DELIVERED')
      return w(l3('Delivered. Nothing more to do.', 'पोहोचले. पुढचे काम नाही.', 'पहुँच गया। आगे कुछ नहीं करना।'));
    return '';
  };

  const requestedCount = bookings.filter((b) => b.status === 'REQUESTED').length;
  const bookedCount = bookings.filter((b) => b.status === 'BOOKED').length;
  const transitCount = bookings.filter((b) => b.status === 'IN_TRANSIT').length;
  const deliveredCount = bookings.filter((b) => b.status === 'DELIVERED').length;

  const visible = bookings.filter((b) => {
    if (statusFilter === 'REQUESTED') return b.status === 'REQUESTED';
    if (statusFilter === 'ACTIVE') return b.status === 'BOOKED' || b.status === 'IN_TRANSIT';
    if (statusFilter === 'DELIVERED') return b.status === 'DELIVERED';
    return true;
  });

  const next: NextStepProps = requestedCount > 0
    ? {
        icon: 'truck',
        urgent: true,
        title: requestedCount === 1
          ? w(l3('1 farmer needs a truck', '१ शेतकऱ्याला ट्रक हवा आहे', '1 किसान को ट्रक चाहिए'))
          : w(l3('{n} farmers need a truck', '{n} शेतकऱ्यांना ट्रक हवा आहे', '{n} किसानों को ट्रक चाहिए'), { n: num(requestedCount) }),
        text: w(l3('Say yes or no to each request.', 'प्रत्येक विनंतीला हो किंवा नाही सांगा.', 'हर अनुरोध को हाँ या ना बताएँ।')),
        action: { label: w(l3('Answer now', 'आता उत्तर द्या', 'अभी जवाब दें')), onClick: () => { setStatusFilter('REQUESTED'); showList(); } },
      }
    : bookedCount > 0
      ? {
          icon: 'pin',
          urgent: true,
          title: bookedCount === 1
            ? w(l3('1 load is ready to pick up', '१ माल उचलायला तयार आहे', '1 माल उठाने के लिए तैयार है'))
            : w(l3('{n} loads are ready to pick up', '{n} माल उचलायला तयार आहेत', '{n} माल उठाने के लिए तैयार हैं'), { n: num(bookedCount) }),
          text: w(l3('Press the button on the job when the crop is on your truck.', 'पीक ट्रकमध्ये भरल्यावर त्या कामाचे बटण दाबा.', 'फसल ट्रक में चढ़ जाए तो उस काम का बटन दबाएँ।')),
          action: { label: w(l3('See the pickup', 'उचलायचा माल पहा', 'उठाने का माल देखें')), onClick: () => { setStatusFilter('ACTIVE'); showList(); } },
        }
      : transitCount > 0
        ? {
            icon: 'truck',
            title: transitCount === 1
              ? w(l3('1 load is on the road', '१ माल वाटेत आहे', '1 माल रास्ते में है'))
              : w(l3('{n} loads are on the road', '{n} माल वाटेत आहेत', '{n} माल रास्ते में हैं'), { n: num(transitCount) }),
            text: w(l3('Tell us when it reaches, so everyone gets paid.', 'पोहोचल्यावर सांगा, म्हणजे सर्वांना पैसे मिळतील.', 'पहुँचने पर बताएँ, ताकि सबको पैसे मिलें।')),
            action: { label: w(l3('Mark as reached', 'पोहोचले असे नोंदवा', 'पहुँच गया दर्ज करें')), onClick: () => { setStatusFilter('ACTIVE'); showList(); } },
          }
        : {
            icon: 'truck',
            title: w(l3('Going somewhere with empty space?', 'रिकामा ट्रक घेऊन जात आहात?', 'खाली ट्रक लेकर जा रहे हैं?')),
            text: w(l3('Add your trip. Farmers on the way can fill it.', 'तुमची फेरी जोडा. वाटेतील शेतकरी जागा भरतील.', 'अपनी यात्रा जोड़ें। रास्ते के किसान जगह भर देंगे।')),
            action: { label: w(l3('Add a trip', 'फेरी जोडा', 'यात्रा जोड़ें')), to: '/transport/trips' },
          };

  return (
    <div data-no-translate="true" className="sz-shell">
      <PageHeader
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/transport/trips"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:border-moss hover:text-moss"
            >
              <Icon name="truck" className="h-4 w-4" />
              <span>{w(l3('My trips', 'माझ्या फेऱ्या', 'मेरी यात्राएँ'))}</span>
            </Link>
            {isLockedOrg ? (
              <span className="inline-flex min-h-[44px] max-w-full items-center truncate rounded-sm border border-border bg-surface px-4 text-sm font-semibold text-soil">
                {activeTrObj ? `${activeTrObj.name} (${activeTrObj.village})` : activeOwnerId}
              </span>
            ) : (
              <Select
                aria-label={w(l3('Viewing as transporter', 'वाहतूकदार निवडा', 'ट्रांसपोर्टर चुनें'))}
                value={activeOwnerId}
                onChange={(e) => setProviderId('transporterId', e.target.value)}
                options={transporters.map((tr) => ({
                  value: tr.owner_id,
                  label: `${tr.name} (${tr.village})`,
                }))}
                wrapperClassName="min-w-[240px]"
              />
            )}
          </div>
        }
      />

      {error && <ErrorState variant="inline" message={error} onRetry={() => void load()} />}

      <NextStep {...next} />
      <WelcomeRoad />

      <div className="grid grid-cols-2 divide-x divide-y divide-border/70 overflow-hidden rounded-lg bg-surface shadow-xs ring-1 ring-inset ring-border/75 sm:grid-cols-4 sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">
            {w(l3('Waiting for you', 'तुमच्या उत्तराची वाट', 'आपके जवाब का इंतज़ार'))}
          </div>
          <div className={`mt-1 sz-num text-2xl font-extrabold ${requestedCount > 0 ? 'text-ochre' : 'text-ink'}`}>
            {num(requestedCount)}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">
            {w(l3('To pick up', 'उचलायचा माल', 'उठाने का माल'))}
          </div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-ink">{num(bookedCount)}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">
            {w(l3('On the road', 'वाटेत आहे', 'रास्ते में'))}
          </div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-info">{num(transitCount)}</div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-semibold text-ink-muted">
            {w(l3('Delivered', 'पोहोचले', 'पहुँच गया'))}
          </div>
          <div className="mt-1 sz-num text-2xl font-extrabold text-moss-dark">{num(deliveredCount)}</div>
        </div>
      </div>

      <div id="work-list" className="scroll-mt-24" />
      <Tabs
        variant="segmented"
        ariaLabel={w(l3('Filter jobs', 'कामे गाळा', 'काम छाँटें'))}
        activeId={statusFilter}
        onChange={setStatusFilter}
        items={[
          { id: 'ALL', label: w(l3('All', 'सर्व', 'सब')), badge: bookings.length },
          { id: 'REQUESTED', label: w(l3('New requests', 'नवीन विनंत्या', 'नए अनुरोध')), badge: requestedCount },
          { id: 'ACTIVE', label: w(l3('To pick up / road', 'उचलणे / वाटेत', 'उठाना / रास्ते में')), badge: bookedCount + transitCount },
          { id: 'DELIVERED', label: w(l3('Delivered', 'पोहोचले', 'पहुँच गया')), badge: deliveredCount },
        ]}
      />

      {loading ? (
        <div className="space-y-3">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title={w(l3('No jobs here yet', 'इथे अजून कामे नाहीत', 'यहाँ अभी कोई काम नहीं है'))}
          description={w(
            l3(
              'When a farmer or farmer company books space on your trip, it appears here.',
              'शेतकरी किंवा कंपनी तुमच्या फेरीत जागा घेईल तेव्हा ते इथे दिसेल.',
              'जब कोई किसान या कंपनी आपकी यात्रा में जगह बुक करेगी, वह यहाँ दिखेगी।',
            ),
          )}
        />
      ) : (
        <div className="space-y-3">
          {visible.map((b) => {
            const hint = nextStepText(b.status);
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
                        <strong className="text-ink">{b.requester_name || b.farmer_id}</strong> ·{' '}
                        {w(l3('Pickup:', 'उचलण्याचे ठिकाण:', 'उठाने की जगह:'))} {b.pickup_location || 'Nashik'} ·{' '}
                        {b.provider_id}
                      </p>
                      {hint && (
                        <p className={`mt-1.5 text-sm font-semibold ${b.status === 'REQUESTED' ? 'text-ochre' : 'text-moss-dark'}`}>
                          {hint}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {b.requester_phone && (
                      <a
                        href={`tel:${b.requester_phone.replace(/[^+\d]/g, '')}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-3.5 text-sm font-semibold text-ink hover:border-moss"
                      >
                        <Icon name="phone" className="h-4 w-4 text-moss" />
                        <span>
                          {b.requester_type === 'aggregator'
                            ? w(l3('Call company', 'कंपनीला फोन', 'कंपनी को फ़ोन'))
                            : w(l3('Call farmer', 'शेतकऱ्याला फोन', 'किसान को फ़ोन'))}
                        </span>
                      </a>
                    )}

                    {b.status === 'REQUESTED' && (
                      <>
                        <Button
                          variant="primary"
                          size="lg"
                          disabled={busyId === b.booking_id}
                          onClick={() => void handleStatus(b.booking_id, 'BOOKED')}
                        >
                          {w(l3('Accept', 'हो, घ्या', 'स्वीकार करें'))}
                        </Button>
                        <Button
                          variant="warn"
                          size="lg"
                          disabled={busyId === b.booking_id}
                          onClick={() => setRejectConfirm(b)}
                        >
                          {w(l3('Decline', 'नाही', 'मना करें'))}
                        </Button>
                      </>
                    )}

                    {b.status === 'BOOKED' && (
                      <Button
                        variant="primary"
                        size="lg"
                        disabled={busyId === b.booking_id}
                        onClick={() => void handleStatus(b.booking_id, 'IN_TRANSIT')}
                      >
                        {w(l3('On the road', 'वाटेत आहे', 'रास्ते में है'))}
                      </Button>
                    )}

                    {b.status === 'IN_TRANSIT' && (
                      <Button
                        variant="primary"
                        size="lg"
                        disabled={busyId === b.booking_id}
                        onClick={() => void handleStatus(b.booking_id, 'DELIVERED')}
                      >
                        {w(l3('Delivered', 'पोहोचले', 'पहुँच गया'))}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(rejectConfirm)}
        onClose={() => setRejectConfirm(null)}
        onConfirm={async () => {
          if (!rejectConfirm) return;
          const id = rejectConfirm.booking_id;
          setRejectConfirm(null);
          await handleStatus(id, 'REJECTED');
        }}
        title={w(l3('Decline this pickup?', 'ही विनंती नाकारायची?', 'यह अनुरोध मना करें?'))}
        message={
          rejectConfirm
            ? `${crop(rejectConfirm.crop)} · ${weight(rejectConfirm.quantity_q)} — ${rejectConfirm.requester_name || rejectConfirm.farmer_id}. ${w(
                l3(
                  'The space goes back to your free space.',
                  'ही जागा पुन्हा मोकळी होईल.',
                  'यह जगह फिर से खाली हो जाएगी।',
                ),
              )}`
            : ''
        }
        confirmLabel={w(l3('Yes, decline', 'हो, नाकारा', 'हाँ, मना करें'))}
        cancelLabel={w(l3('Keep', 'ठेवा', 'रखें'))}
        variant="danger"
        loading={Boolean(rejectConfirm && busyId === rejectConfirm.booking_id)}
      />
    </div>
  );
};
