import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, PageHeader, StatusPill } from '../components/ui';
import { useShelfZeroState } from '../hooks';
import { shelfZeroApi } from '../services/api';

const QUICK_QUESTIONS = [
  { type: 'attention_first', label: 'Which lots need attention first?' },
  { type: 'suitable_buyer', label: 'Which buyer is suitable for this lot?' },
  { type: 'sell_or_store', label: 'Should the farmer sell or store?' },
  { type: 'share_vehicle', label: 'Can nearby farmers share a vehicle?' },
  { type: 'highway_closure', label: 'What happens if the highway closes?' },
  { type: 'compatible_storage', label: 'Which storage facilities are compatible?' },
  { type: 'surplus_recovery', label: 'What recovery options exist for surplus?' },
];

export const AiAdvisorPage: React.FC = () => {
  const { lots } = useShelfZeroState();
  const [selectedLotId, setSelectedLotId] = useState<string>('');
  const [question, setQuestion] = useState<string>('');
  const [answer, setAnswer] = useState<Record<string, any> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedLotId && lots.length > 0) {
      setSelectedLotId(lots[0].lot_id);
    }
  }, [lots, selectedLotId]);

  const ask = async (qType?: string, customText?: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await shelfZeroApi.queryAiAdvisor({
        question: customText ?? (question || qType || ''),
        question_type: qType,
        lot_id: selectedLotId || undefined,
      });
      setAnswer(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Decision support query failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full space-y-5 p-4 sm:p-6">
      <PageHeader
        title="Explainable AI Decision Support"
        subtitle="Grounded recommendations composed from Q10 biology, Market Matcher, Storage Advisor, Pooling Planner, Weather, and What-If engines."
      />

      {error && (
        <div className="rounded-sm border border-brick bg-brick-tint p-3 text-sm font-semibold text-brick">
          {error}
        </div>
      )}

      <Card title="Ask a Post-Harvest Decision Question">
        <div className="flex flex-wrap gap-2">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q.type}
              type="button"
              disabled={busy}
              onClick={() => void ask(q.type, q.label)}
              className="rounded-full border border-border bg-bg px-3.5 py-1.5 text-xs font-bold text-ink hover:border-moss hover:bg-moss-tint"
            >
              {q.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(undefined, question);
          }}
          className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end"
        >
          <label className="block sm:w-64">
            <span className="text-xs font-bold text-ink-muted">Lot Context (Optional)</span>
            <select
              value={selectedLotId}
              onChange={(e) => setSelectedLotId(e.target.value)}
              className="mt-1 block min-h-[42px] w-full rounded border border-border bg-bg px-3 text-sm text-ink"
            >
              <option value="">Auto-select highest FEFO risk lot</option>
              {lots.map((l) => (
                <option key={l.lot_id} value={l.lot_id}>
                  {l.lot_id} • {l.crop} ({l.quantity_q}q)
                </option>
              ))}
            </select>
          </label>
          <label className="block flex-1">
            <span className="text-xs font-bold text-ink-muted">Custom Question (English / Marathi / Hindi)</span>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Should I sell LOT-DEMO-101 today or store in evaporative cooling?"
              className="mt-1 block min-h-[42px] w-full rounded border border-border bg-bg px-3 text-sm text-ink"
            />
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? 'Analyzing...' : 'Get Explainable Advice'}
          </Button>
        </form>
      </Card>

      {!answer ? (
        <EmptyState
          title="Select a question above"
          description="Every recommendation lists supporting evidence, live data sources, assumptions, uncertainty, and never auto-executes transactions without confirmation."
        />
      ) : (
        <Card title="Decision Support Explanation">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusPill status="GREEN" label={`Type: ${answer.question_type}`} />
              <span className="text-xs font-semibold text-ink-muted">
                {answer.model_disclosure}
              </span>
            </div>

            <div className="rounded-sm border border-moss bg-moss-tint/30 p-4 text-base font-bold text-ink">
              {answer.answer_summary}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-sm border border-border bg-bg p-3.5">
                <div className="mb-1.5 text-xs font-bold uppercase text-ink-muted">Supporting Evidence</div>
                <ul className="list-disc space-y-1 pl-4 text-xs text-ink">
                  {(answer.evidence ?? []).map((ev: string, i: number) => (
                    <li key={i}>{ev}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-sm border border-border bg-bg p-3.5 space-y-2 text-xs">
                <div>
                  <span className="font-bold text-ink-muted">Data Sources:</span>{' '}
                  {(answer.data_sources ?? []).join(' • ')}
                </div>
                <div>
                  <span className="font-bold text-ink-muted">Assumptions:</span>{' '}
                  {(answer.assumptions ?? []).join(' ')}
                </div>
                <div>
                  <span className="font-bold text-ochre">Uncertainty:</span> {answer.uncertainty}
                </div>
              </div>
            </div>

            {answer.suggested_next_step && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-surface p-3">
                <span className="text-xs font-semibold text-ink-muted">
                  Next step requires your explicit review & confirmation:
                </span>
                <Link
                  to={
                    selectedLotId &&
                    (answer.suggested_next_step.route === '/matching' ||
                      answer.suggested_next_step.route === '/intelligence' ||
                      answer.suggested_next_step.route === '/passport')
                      ? `${answer.suggested_next_step.route}?lotId=${encodeURIComponent(selectedLotId)}`
                      : answer.suggested_next_step.route || '/'
                  }
                  className="inline-flex min-h-[38px] items-center rounded-full bg-moss px-4 text-xs font-bold text-surface hover:bg-[#1E4D2B]"
                >
                  {answer.suggested_next_step.label} →
                </Link>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
};
