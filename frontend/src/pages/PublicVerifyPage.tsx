import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Button, Card, StatusPill } from '../components/ui';
import { shelfZeroApi } from '../services/api';
import type { EnrichedPassportView } from '../types/shelfzero';
import { friendlyCrop, friendlyDateTime, friendlyStage } from '../utils/friendlyNames';

export const PublicVerifyPage: React.FC = () => {
  const { lotId } = useParams<{ lotId?: string }>();
  const navigate = useNavigate();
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
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-surface p-5">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-moss">
              ShelfZero Public QR Quality Verification
            </div>
            <h1 className="font-heading text-2xl font-bold text-soil">
              {data ? `${data.lot_id} · ${friendlyCrop(data.crop)}` : 'Crop Verification Record'}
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
          <Card>
            <p className="py-4 text-sm text-ink-muted">Verifying cryptographic traceability ledger...</p>
          </Card>
        ) : !lotId ? (
          <Card>
            <h2 className="font-heading text-lg font-bold text-soil">Verify a Harvest Lot Passport</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Enter a public ShelfZero Lot ID (for example from a QR label or bill of lading) to inspect its public traceability hash chain.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (lookupId.trim()) {
                  navigate(`/public/verify/${encodeURIComponent(lookupId.trim())}`);
                }
              }}
              className="mt-4 flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
                placeholder="Enter Lot ID (e.g. LOT-DEMO-101)"
                className="min-h-[44px] min-w-[220px] flex-1 rounded-sm border border-border bg-bg px-3 text-sm text-ink"
                required
              />
              <Button type="submit" variant="primary">
                Verify Record
              </Button>
            </form>
          </Card>
        ) : error || !data ? (
          <Card>
            <p className="py-4 text-sm font-semibold text-brick">{error ?? 'Record not found.'}</p>
          </Card>
        ) : (
          <>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill
                      status={data.chain_valid ? 'GREEN' : 'RED'}
                      label={data.chain_valid ? 'HASH CHAIN VERIFIED' : 'CHAIN MISMATCH'}
                    />
                    <span className="rounded-full bg-soil-tint px-3 py-0.5 text-xs font-semibold text-soil">
                      Grade {data.grade} · {data.quantity_q}q
                    </span>
                    <span className="rounded-full border border-border bg-bg px-3 py-0.5 text-xs font-semibold text-ink-muted">
                      Privacy Redacted: {data.public_redacted ? 'Active' : 'Full'}
                    </span>
                  </div>
                  <p className="text-sm text-ink">
                    Variety: <strong>{data.variety}</strong> · Producer:{' '}
                    <strong>{data.farmer_identity.farmer_name}</strong> ({data.farmer_identity.village})
                  </p>
                  <p className="text-xs text-ink-muted">
                    Root Lot Lineage: <strong>{data.root_lot_id}</strong>
                    {data.parent_lot_id ? ` (split from ${data.parent_lot_id})` : ''} · Latest Conditions:{' '}
                    {data.observations.latest_temp_c}°C / {data.observations.latest_rh_pct}% RH · Settlement:{' '}
                    {data.settlement_status}
                  </p>
                </div>

                <div className="rounded-[12px] border border-border bg-bg p-2">
                  <QRCodeSVG value={window.location.href} size={96} />
                </div>
              </div>

              <div className="mt-4 rounded-[12px] border border-ochre bg-ochre-tint p-3 text-xs text-ink">
                <strong>Verification Scope Notice:</strong> {data.integrity_disclaimer}
              </div>
            </Card>

            <Card>
              <h2 className="mb-3 border-b border-border pb-2 font-heading text-lg font-semibold text-soil">
                Structured Provenance &amp; Custody Events ({data.structured_events.length})
              </h2>
              <div className="space-y-2 text-xs">
                {data.structured_events.map((ev) => (
                  <div key={ev.event_id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border bg-bg px-3 py-2">
                    <div>
                      <span className="mr-2 rounded-[6px] bg-soil-tint px-2 py-0.5 font-semibold text-soil">
                        {friendlyStage(ev.event_type)} ({ev.organization})
                      </span>
                      <span className="text-ink">{ev.details}</span>
                      <div className="mt-0.5 text-ink-muted">
                        Actor: {ev.actor} · Source: {ev.source} · Ref: {ev.evidence_ref}
                      </div>
                    </div>
                    <span className="text-ink-muted">{friendlyDateTime(ev.ts)}</span>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
};
