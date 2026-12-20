import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShelfZeroContext } from '../../context/ShelfZeroContext';
import { l3, useWords } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { FarmerProfile, ProductRole } from '../../types/shelfzero';
import { ROLE_NAV } from '../layout/nav';
import { ErrorState, Icon, type IconName } from '../ui';

const ROLES: { role: ProductRole; icon: IconName }[] = [
  { role: 'farmer', icon: 'sprout' },
  { role: 'aggregator', icon: 'users' },
  { role: 'buyer', icon: 'store' },
  { role: 'storage', icon: 'warehouse' },
  { role: 'transport', icon: 'truck' },
  { role: 'operator', icon: 'eye' },
];

export const getRoleHomeRoute = (role: ProductRole): string => ROLE_NAV[role]?.home ?? '/farmer';

/** Try the app as any of the six roles, without an account. Two taps: who you are, then which person. */
export const DemoExplorerPanel: React.FC<{ onSuccess?: () => void }> = ({ onSuccess }) => {
  const navigate = useNavigate();
  const { w } = useWords();
  const { authConfig, continueAsDemo, loginWithDemoAccount } = useShelfZeroContext();
  const enabled = Boolean(authConfig?.demo_mode_enabled);

  const [accounts, setAccounts] = useState<FarmerProfile[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [role, setRole] = useState<ProductRole>('farmer');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setLoading(true);
    shelfZeroApi
      .getDemoAccounts()
      .then((rows) => {
        if (live) setAccounts(rows);
      })
      .catch(() => undefined)
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [enabled]);

  if (!enabled) return null;

  const people = accounts.filter((a) => (a.role || 'farmer') === role);

  const enter = async (account: FarmerProfile | null) => {
    if (busyId) return;
    setProblem(null);
    setBusyId(account?.farmer_id ?? 'guest');
    try {
      const res = account ? await loginWithDemoAccount(role, account.farmer_id) : await continueAsDemo();
      onSuccess?.();
      navigate(getRoleHomeRoute((res.role as ProductRole) || role));
    } catch {
      setProblem(
        w(l3('The demo did not open. Please try again.', 'डेमो उघडला नाही. पुन्हा प्रयत्न करा.', 'डेमो नहीं खुला। फिर कोशिश करें।')),
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div data-no-translate="true" className="space-y-5">
      <div className="pr-14">
        <h2 className="text-xl font-extrabold">{w(l3('Look around first', 'आधी पाहून घ्या', 'पहले देख लें'))}</h2>
        <p className="mt-1 text-sm text-ink-muted">
          {w(
            l3(
              'Pretend crops and pretend money. Nothing here is real.',
              'खोटी पिके आणि खोटे पैसे. इथे काहीही खरे नाही.',
              'नकली फसलें और नकली पैसे। यहाँ कुछ भी असली नहीं है।',
            ),
          )}
        </p>
      </div>

      <div role="radiogroup" aria-label={w(l3('I am a', 'मी आहे', 'मैं हूँ'))} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {ROLES.map((r) => {
          const on = r.role === role;
          return (
            <button
              key={r.role}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setRole(r.role)}
              className={`flex min-h-[64px] items-center gap-3 rounded-md border-2 px-3 text-left text-sm font-semibold leading-snug transition-colors ${
                on ? 'border-moss bg-moss-tint text-moss-dark' : 'border-border bg-surface hover:border-border-strong'
              }`}
            >
              <Icon name={r.icon} className="h-6 w-6 shrink-0 text-moss" />
              {w(ROLE_NAV[r.role].title)}
            </button>
          );
        })}
      </div>

      {problem && <ErrorState variant="inline" message={problem} />}

      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink-muted">
          {w(l3('Open the app as', 'या नावाने ॲप उघडा', 'इस नाम से ऐप खोलें'))}
        </p>
        {loading ? (
          <div className="rounded-md border border-border bg-surface px-4 py-4 text-sm text-ink-muted">
            {w(l3('Loading demo accounts...', 'डेमो खाती उघडत आहेत...', 'डेमो खाते खुल रहे हैं...'))}
          </div>
        ) : people.length === 0 && role !== 'farmer' ? (
          <div className="rounded-md border border-border bg-surface px-4 py-4 text-sm text-ink-muted">
            {w(l3('No demo account for this role yet.', 'या कामासाठी डेमो खाते नाही.', 'इस भूमिका के लिए अभी डेमो खाता नहीं है।'))}
          </div>
        ) : (
          (people.length > 0 ? people : [null]).map((p) => (
            <button
              key={p?.farmer_id ?? 'guest'}
              type="button"
              disabled={busyId !== null}
              onClick={() => void enter(p)}
              className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-md border border-border bg-surface px-4 text-left transition-colors hover:border-moss hover:bg-moss-tint disabled:opacity-60"
            >
              <span>
                <span className="block text-base font-bold">
                  {p?.farmer_name ?? w(l3('Demo farmer', 'डेमो शेतकरी', 'डेमो किसान'))}
                </span>
                {p?.village && <span className="block text-sm text-ink-muted">{p.village}</span>}
              </span>
              <Icon
                name={busyId === (p?.farmer_id ?? 'guest') ? 'refresh' : 'arrow-right'}
                className={`h-5 w-5 shrink-0 text-moss ${busyId === (p?.farmer_id ?? 'guest') ? 'animate-spin' : ''}`}
              />
            </button>
          ))
        )}
      </div>
    </div>
  );
};
