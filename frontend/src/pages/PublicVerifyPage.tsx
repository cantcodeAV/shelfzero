import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Button, Card, ErrorState, Input, SkeletonCard, StatusPill } from '../components/ui';
import { shelfZeroApi } from '../services/api';
import type { EnrichedPassportView } from '../types/shelfzero';
import { GRADE } from '../lib/cropWords';
import { historyLine, RECORD_PROMISE, roleName } from '../lib/history';
import { stageText, statusText } from '../lib/providerWords';
import { l3, useWords } from '../lib/words';
import { friendlyDateTime, friendlyPlace } from '../utils/friendlyNames';

export const PublicVerifyPage: React.FC = () => {
  const { lotId } = useParams<{ lotId?: string }>();
  const navigate = useNavigate();
  const words = useWords();
  const { w } = words;
  const [lookupId, setLookupId] = useState<string>('');
  const [data, setData] = useState<EnrichedPassportView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!lotId) {
      setLoading(false);
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    shelfZeroApi
      .getPublicVerifyPassport(lotId)
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Verification lookup failed'))
      .finally(() => setLoading(false));
  }, [lotId]);

  return (
    <div className="min-h-screen bg-bg p-4 text-ink sm:p-8">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-5">
          <div>
            <div className="text-xs font-bold text-moss">
              <span data-no-translate="true">{w(l3('ShelfZero crop record', 'ShelfZero पीक नोंद', 'ShelfZero फसल रिकॉर्ड'))}</span>
            </div>
            <h1 className="font-heading text-2xl font-bold text-soil">
              <span data-no-translate="true">{data ? words.cropWeight(data.crop, data.quantity_q) : w(l3('Check a crop', 'पीक तपासा', 'फसल जाँचें'))}</span>
            </h1>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-[40px] items-center rounded-full border border-border bg-bg px-4 text-sm font-semibold text-soil hover:bg-soil-tint"
          >
            Back to ShelfZero
          </Link>
        </header>

        {loading ? (
          <SkeletonCard rows={4} />
        ) : !lotId ? (
          <Card>
            <h2 data-no-translate="true" className="font-heading text-lg font-bold text-soil">{w(l3('Where did this crop come from?', 'हे पीक कुठून आले?', 'यह फसल कहाँ से आई?'))}</h2>
            <p className="mt-1 text-sm text-ink-muted">
              <span data-no-translate="true">{w(l3('Type the crop number printed next to the QR code. You will see where it grew, who carried it and who checked it.', 'QR कोडशेजारील पीक क्रमांक लिहा. ते कुठे पिकले, कोणी नेले आणि कोणी तपासले ते दिसेल.', 'QR कोड के पास छपा फसल नंबर लिखें। यह कहाँ उगी, कौन ले गया और किसने जाँची, सब दिखेगा।'))}</span>
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (lookupId.trim()) {
                  navigate(`/public/verify/${encodeURIComponent(lookupId.trim())}`);
                }
              }}
              className="mt-4 flex flex-wrap items-end gap-2"
            >
              <Input
                aria-label={w(l3('Crop number', 'पीक क्रमांक', 'फसल नंबर'))}
                type="text"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
                placeholder={w(l3('Crop number, like LOT-DEMO-101', 'पीक क्रमांक, उदा. LOT-DEMO-101', 'फसल नंबर, जैसे LOT-DEMO-101'))}
                wrapperClassName="min-w-[220px] flex-1"
                required
              />
              <Button type="submit" variant="primary">
                <span data-no-translate="true">{w(l3('See the record', 'नोंद पहा', 'रिकॉर्ड देखें'))}</span>
              </Button>
            </form>
          </Card>
        ) : error || !data ? (
          <ErrorState
            variant="card"
            title={w(l3('No crop with this number', 'या क्रमांकाचे पीक नाही', 'इस नंबर की कोई फसल नहीं'))}
            message={error ?? w(l3('Check the number and try again.', 'क्रमांक तपासून पुन्हा प्रयत्न करा.', 'नंबर देखकर फिर कोशिश करें।'))}
          />
        ) : (
          <>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill
                      status={data.chain_valid ? 'GREEN' : 'RED'}
                      label={data.chain_valid ? w(l3('Checked, no line was changed', 'तपासले, एकही ओळ बदललेली नाही', 'जाँच हो गई, कोई बात बदली नहीं')) : w(l3('Something was changed', 'काहीतरी बदलले आहे', 'कुछ बदला गया है'))}
                    />
                    <span className="rounded-full bg-soil-tint px-3 py-0.5 text-xs font-semibold text-soil">
                      <span data-no-translate="true">{w(l3('Looks', 'दर्जा', 'हालत'))}: {GRADE[data.grade] ? w(GRADE[data.grade]) : data.grade}</span>
                    </span>
                    <span className="rounded-full border border-border bg-bg px-3 py-0.5 text-xs font-semibold text-ink-muted">
                      <span data-no-translate="true">{data.public_redacted ? w(l3('Some details are private', 'काही माहिती खासगी आहे', 'कुछ जानकारी निजी है')) : w(l3('All details shown', 'सर्व माहिती दिसते', 'सारी जानकारी दिखती है'))}</span>
                    </span>
                  </div>
                  <p className="text-sm text-ink">
                    <span data-no-translate="true">{w(l3('Kind:', 'जात:', 'किस्म:'))}</span>{' '}
                    <strong>
                      {data.variety}
                      {data.variety_recorded ? '' : ' (not checked)'}
                    </strong>{' '}
                    · <span data-no-translate="true">{w(l3('Farmer:', 'शेतकरी:', 'किसान:'))}</span> <strong>{data.farmer_identity.farmer_name}</strong> ({data.farmer_identity.village})
                  </p>
                  {!data.variety_recorded && data.category_reference_variety && (
                    <p className="text-xs text-ink-muted">
                      Usual kind for this crop: {data.category_reference_variety}
                    </p>
                  )}
                  <p className="text-xs text-ink-muted">
                    <span data-no-translate="true">{w(l3('Crop number:', 'पीक क्रमांक:', 'फसल नंबर:'))}</span> <strong>{data.root_lot_id}</strong>
                    {data.parent_lot_id ? ` (part of ${data.parent_lot_id})` : ''} · <span data-no-translate="true">{data.observations.observation_mode === 'CHAMBER_TELEMETRY_LOGGED' ? w(l3('Heat and moisture, measured:', 'तापमान व ओलावा, मोजलेले:', 'तापमान और नमी, नापी हुई:')) : w(l3('Heat and moisture, our estimate:', 'तापमान व ओलावा, आमचा अंदाज:', 'तापमान और नमी, हमारा अंदाज़ा:'))}</span> {data.observations.latest_temp_c}°C / {data.observations.latest_rh_pct}% · <span data-no-translate="true">{w(l3('Money:', 'पैसे:', 'पैसे:'))}</span>{' '}
                    <span data-no-translate="true">{['NOT_SETTLED', 'PENDING'].includes(data.settlement_status) ? w(l3('not paid yet', 'अजून दिले नाही', 'अभी नहीं दिया')) : statusText(words, data.settlement_status)}</span> · Security code:{' '}
                    <span className="font-mono">{data.latest_hash?.slice(0, 16) || 'None'}</span>
                  </p>
                </div>

                <div className="rounded-md border border-border bg-bg p-2">
                  <QRCodeSVG value={window.location.href} size={96} />
                </div>
              </div>

              <div className="mt-4 rounded-md border border-ochre bg-ochre-tint p-3 text-xs text-ink">
                <p data-no-translate="true" className="text-sm">{w(RECORD_PROMISE)}</p>
                <details className="mt-1.5">
                  <summary data-no-translate="true" className="cursor-pointer font-semibold text-ochre">{w(l3('How the check works', 'तपासणी कशी होते', 'जाँच कैसे होती है'))}</summary>
                  <p className="mt-1">{data.integrity_disclaimer}</p>
                </details>
              </div>
            </Card>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Card>
                <h2 className="mb-2 border-b border-border pb-2 font-heading text-base font-semibold text-soil">
                  <span data-no-translate="true">{w(l3('Quality checks', 'दर्जा तपासणी', 'हालत की जाँच'))}</span> ({data.inspections.length})
                </h2>
                {data.inspections.length === 0 ? (
                  <p className="text-xs text-ink-muted">Nobody has checked this crop yet.</p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {data.inspections.map((ins) => (
                      <div key={ins.inspection_id} className="rounded-sm border border-border bg-bg px-3 py-2">
                        <div className="font-semibold text-ink">
                          <span data-no-translate="true">{GRADE[ins.grade] ? w(GRADE[ins.grade]) : ins.grade} · {ins.edible_ok ? w(l3('Safe to eat', 'खाण्यास सुरक्षित', 'खाने लायक')) : w(l3('Not for eating', 'खाण्यासाठी नाही', 'खाने के लिए नहीं'))}</span>{' '}
                          {ins.notes ? `: ${ins.notes}` : ''}
                        </div>
                        <div className="text-ink-muted">
                          {ins.inspection_id} · {friendlyDateTime(ins.created_at)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <h2 className="mb-2 border-b border-border pb-2 font-heading text-base font-semibold text-soil">
                  <span data-no-translate="true">{w(l3('Storage, trucks and delivery', 'साठवण, ट्रक आणि पोहोच', 'रखना, ट्रक और पहुँच'))}</span> ({data.storage_events.length + data.transport_events.length + data.buyer_delivery_status.length})
                </h2>
                {data.storage_events.length === 0 &&
                data.transport_events.length === 0 &&
                data.buyer_delivery_status.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    This crop has not moved yet.
                  </p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {data.storage_events.map((s) => (
                      <div key={s.booking_id} className="rounded-sm border border-border bg-bg px-3 py-1.5">
                        Storage: <strong>{friendlyPlace(s.chamber_id)}</strong> (<span data-no-translate="true">{statusText(words, s.status)}</span>)
                      </div>
                    ))}
                    {data.transport_events.map((t) => (
                      <div key={t.trip_id} className="rounded-sm border border-border bg-bg px-3 py-1.5">
                        Truck: <strong>{friendlyPlace(t.origin_id)} → {friendlyPlace(t.destination_id)}</strong> (<span data-no-translate="true">{statusText(words, t.status)}</span>)
                      </div>
                    ))}
                    {data.buyer_delivery_status.map((b) => (
                      <div key={b.order_id} className="rounded-sm border border-border bg-bg px-3 py-1.5">
                        <span data-no-translate="true">{w(l3('Buyer:', 'खरेदीदार:', 'खरीदार:'))}</span> <strong data-no-translate="true">{statusText(words, b.status)}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            <Card>
              <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
                <span data-no-translate="true">{w(l3('What happened to this crop', 'या पिकाचे काय झाले', 'इस फसल के साथ क्या हुआ'))}</span> ({data.structured_events.length})
              </h2>
              {data.structured_events.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Nothing recorded yet.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.structured_events.map((ev) => (
                    <div key={ev.event_id} className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-bg px-3 py-2">
                      <div>
                        <span className="mr-2 rounded-xs bg-soil-tint px-2 py-0.5 font-semibold text-soil">
                          <span data-no-translate="true">{stageText(words, ev.event_type)} · {roleName(words, ev.organization)}</span>
                        </span>
                        <span data-no-translate="true" className="text-sm text-ink">{historyLine(words, ev.details)}</span>
                        <details className="mt-0.5 text-ink-muted">
                          <summary className="cursor-pointer">Details</summary>
                          Written by: {ev.actor} · Source: {ev.source} · Number: {ev.evidence_ref} · As it was written: {ev.details}
                        </details>
                      </div>
                      <span className="text-ink-muted">{friendlyDateTime(ev.ts)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}
      </div>
    </div>
  );
};
