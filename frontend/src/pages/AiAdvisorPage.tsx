import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Breadcrumbs, Button, EmptyState, PageHeader, StatusPill } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';

const QUICK_QUESTIONS = [
  { type: 'attention_first', label: 'Which lot needs attention first?' },
  { type: 'suitable_buyer', label: 'Best buyer right now?' },
  { type: 'sell_or_store', label: 'Sell today or store?' },
  { type: 'share_vehicle', label: 'Share a truck?' },
  { type: 'compatible_storage', label: 'Safe cold storage nearby?' },
  { type: 'surplus_recovery', label: 'Rescue options?' },
];

export const AiAdvisorPage: React.FC = () => {
  const { lots } = useShelfZeroState();
  const [selectedLotId, setSelectedLotId] = useState<string>('');
  const [question, setQuestion] = useState<string>('');
  const [answer, setAnswer] = useState<Record<string, any> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialAskedRef = useRef(false);

  useEffect(() => {
    if (!selectedLotId && lots.length > 0) {
      setSelectedLotId(lots[0].lot_id);
    }
  }, [lots, selectedLotId]);

  const ask = useCallback(
    async (qType?: string, customText?: string, overrideLotId?: string) => {
      setBusy(true);
      setError(null);
      try {
        const res = await shelfZeroApi.queryAiAdvisor({
          question: customText ?? (question || qType || ''),
          question_type: qType,
          lot_id: (overrideLotId ?? selectedLotId) || undefined,
        });
        setAnswer(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Decision support query failed');
      } finally {
        setBusy(false);
      }
    },
    [question, selectedLotId],
  );

  useEffect(() => {
    if (!initialAskedRef.current && lots.length > 0 && selectedLotId) {
      initialAskedRef.current = true;
      void ask('attention_first', 'Which lots need attention first?', selectedLotId);
    }
  }, [lots, selectedLotId, ask]);

  return (
    <div className="sz-shell">
      <Breadcrumbs items={[{ label: 'Intelligence', to: '/' }, { label: 'Ask Advisor' }]} />
      <PageHeader
        eyebrow="Post-Harvest Advisor"
        title="Ask ShelfZero"
        subtitle="Clear answers grounded in freshness, market prices, storage safety, and shared trucks."
      />

      {error && (
        <div className="rounded-[14px] bg-brick-tint px-4 py-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      {/* CLEAN SINGLE PROMPT BAR */}
      <section className="rounded-[22px] bg-surface p-5 shadow-xs ring-1 ring-inset ring-border/75 sm:p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(undefined, question);
          }}
          className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
        >
          <select
            aria-label="Select lot context"
            value={selectedLotId}
            onChange={(e) => setSelectedLotId(e.target.value)}
            className="min-h-[46px] rounded-[12px] border border-border bg-bg px-3 text-sm font-semibold text-ink sm:w-64"
          >
            <option value="">All open batches</option>
            {lots.map((l) => (
              <option key={l.lot_id} value={l.lot_id}>
                {l.lot_id} · {l.crop} ({l.quantity_q}q)
              </option>
            ))}
          </select>
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask in English, Marathi, or Hindi..."
            className="min-h-[46px] flex-1 rounded-[12px] border border-border bg-bg px-4 text-sm text-ink"
          />
          <Button type="submit" variant="primary" disabled={busy} className="min-h-[46px] px-5">
            {busy ? 'Thinking...' : 'Ask'}
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q.type}
              type="button"
              disabled={busy}
              onClick={() => void ask(q.type, q.label)}
              className="rounded-full border border-border/80 bg-bg/70 px-3 py-1 text-xs font-semibold text-ink-muted transition-colors hover:border-moss hover:bg-moss-tint/50 hover:text-ink"
            >
              {q.label}
            </button>
          ))}
        </div>
      </section>

      {/* ONE FOCAL ANSWER STAGE */}
      {!answer ? (
        <EmptyState
          title="Ask a question above"
          description="ShelfZero recommends clear actions backed by freshness, market, and transport checks."
        />
      ) : (
        <section className="space-y-5 rounded-[24px] bg-surface p-6 shadow-sm ring-1 ring-inset ring-moss/25 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusPill
              status={answer.question_type === 'unsupported_query' ? 'AMBER' : 'GREEN'}
              label="Advisor Recommendation"
            />
            <span className="text-xs text-ink-muted">You review &amp; confirm before any action runs</span>
          </div>

          {(() => {
            const raw = String(answer.answer_summary ?? '');
            const isFefo = /^Priority FEFO order:/i.test(raw);
            if (isFefo) {
              const items = raw
                .replace(/^Priority FEFO order:\s*/i, '')
                .replace(/\.$/, '')
                .split(/\s*;\s*/)
                .map((chunk) => {
                  const m = chunk.match(/^([A-Z0-9-]+)\s*\(([^,]+),\s*(RED|AMBER|GREEN),\s*est\.\s*([^)]+)\)/i);
                  if (!m) return { lotId: '', crop: chunk, risk: 'GREEN', rsl: '' };
                  return {
                    lotId: m[1],
                    crop: m[2].charAt(0).toUpperCase() + m[2].slice(1),
                    risk: m[3].toUpperCase(),
                    rsl: m[4].replace(/\s*RSL/i, ''),
                  };
                });
              return (
                <div className="space-y-4">
                  <p className="font-heading text-xl font-extrabold leading-snug text-ink sm:text-2xl">
                    Check and sell these harvests in priority order
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {items.slice(0, 3).map((it, idx) => (
                      <div
                        key={it.lotId || idx}
                        className={`rounded-[16px] p-4 ring-1 ring-inset ${
                          it.risk === 'RED'
                            ? 'bg-brick-tint/60 ring-brick/30'
                            : it.risk === 'AMBER'
                              ? 'bg-ochre-tint/55 ring-ochre/30'
                              : 'bg-moss-tint/55 ring-moss/25'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                          <span>Priority #{idx + 1}</span>
                          {it.lotId && <span className="font-mono">{it.lotId}</span>}
                        </div>
                        <div className="mt-1 font-heading text-lg font-extrabold text-ink">{it.crop}</div>
                        {it.rsl && (
                          <div className={`mt-0.5 text-xs font-bold ${it.risk === 'RED' ? 'text-brick' : it.risk === 'AMBER' ? 'text-ochre' : 'text-moss-dark'}`}>
                            ~{it.rsl} fresh left · {it.risk === 'RED' ? 'Act First' : it.risk === 'AMBER' ? 'Watch' : 'Safe'}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            }
            return (
              <p className="font-heading text-xl font-extrabold leading-snug text-ink sm:text-2xl">
                {raw}
              </p>
            );
          })()}

          {answer.reasoning && (
            <p className="text-sm leading-relaxed text-ink-muted">{answer.reasoning}</p>
          )}

          {answer.suggested_next_step && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4">
              <div className="flex flex-wrap gap-2">
                {Array.isArray(answer.alternatives) &&
                  answer.alternatives.slice(0, 3).map((alt: Record<string, any>, idx: number) =>
                    alt.question_type ? (
                      <button
                        key={`${alt.question_type}-${idx}`}
                        type="button"
                        onClick={() => void ask(alt.question_type, alt.label)}
                        className="rounded-full border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-ink hover:border-moss"
                      >
                        {alt.label}
                      </button>
                    ) : null,
                  )}
              </div>

              <Link
                to={(() => {
                  const targetLot = answer.suggested_next_step.lot_id || selectedLotId;
                  const rt = answer.suggested_next_step.route || '/';
                  if (targetLot && (rt === '/intelligence' || rt === '/passport')) {
                    return `${rt}/${encodeURIComponent(targetLot)}`;
                  }
                  if (targetLot && rt === '/matching') {
                    return `${rt}?lotId=${encodeURIComponent(targetLot)}`;
                  }
                  return rt;
                })()}
                className="inline-flex min-h-[44px] items-center rounded-[12px] bg-moss px-5 text-sm font-bold text-surface hover:bg-moss-dark"
              >
                {answer.suggested_next_step.label} →
              </Link>
            </div>
          )}

          <details className="rounded-[14px] bg-wash/75 p-4 text-xs">
            <summary className="cursor-pointer font-bold text-moss-dark">
              Evidence, Uncertainty &amp; Sources
            </summary>
            <div className="mt-3 space-y-2.5 text-ink-muted">
              {(answer.evidence ?? []).length > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-ink">
                  {(answer.evidence ?? []).map((ev: string, i: number) => (
                    <li key={i}>{ev}</li>
                  ))}
                </ul>
              )}
              <div>
                <strong className="text-ink">Sources:</strong> {(answer.data_sources ?? []).join(' • ')}
              </div>
              {answer.uncertainty && (
                <div>
                  <strong className="text-ochre">Uncertainty:</strong> {answer.uncertainty}
                </div>
              )}
              {answer.model_disclosure && <div>{answer.model_disclosure}</div>}
            </div>
          </details>
        </section>
      )}
    </div>
  );
};
