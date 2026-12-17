import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../ui/Icon';
import { useShelfZeroContext } from '../../context/ShelfZeroContext';
import { shelfZeroApi } from '../../services/api';
import type { FarmerProfile, ProductRole } from '../../types/shelfzero';

export const DEMO_ROLE_CARDS: {
  role: ProductRole;
  title: string;
  subtitle: string;
  countLabel: string;
  icon: IconName;
  homeRoute: string;
}[] = [
  {
    role: 'farmer',
    title: 'Farmer',
    subtitle: 'Log harvests, check freshness & join collectives',
    countLabel: '3 accounts',
    icon: 'sprout',
    homeRoute: '/farmer',
  },
  {
    role: 'aggregator',
    title: 'FPO / Aggregator',
    subtitle: 'Accept farmer listings, pool stock & settle',
    countLabel: '2 accounts',
    icon: 'home',
    homeRoute: '/agg/listings',
  },
  {
    role: 'buyer',
    title: 'Buyer',
    subtitle: 'Post demands, bid on consignments & confirm receipt',
    countLabel: '2 accounts',
    icon: 'check-box',
    homeRoute: '/buyer',
  },
  {
    role: 'storage',
    title: 'Storage Owner',
    subtitle: 'Manage chambers, tariffs & farmer bookings',
    countLabel: '2 accounts',
    icon: 'warehouse',
    homeRoute: '/store/details',
  },
  {
    role: 'transport',
    title: 'Transporter',
    subtitle: 'Manage reefer trips, vehicle loads & deliveries',
    countLabel: '2 accounts',
    icon: 'truck',
    homeRoute: '/transport/trips',
  },
  {
    role: 'operator',
    title: 'Network Operator',
    subtitle: 'Corridor monitoring, alerts & audit oversight',
    countLabel: '2 accounts',
    icon: 'shield',
    homeRoute: '/command',
  },
];

export const getRoleHomeRoute = (role: ProductRole): string => {
  return DEMO_ROLE_CARDS.find((c) => c.role === role)?.homeRoute ?? '/farmer';
};

interface DemoExplorerPanelProps {
  onSuccess?: () => void;
  title?: string;
}

export const DemoExplorerPanel: React.FC<DemoExplorerPanelProps> = ({
  onSuccess,
  title = 'Explore Demo',
}) => {
  const navigate = useNavigate();
  const { authConfig, continueAsDemo, loginFarmer } = useShelfZeroContext();

  const [accounts, setAccounts] = useState<FarmerProfile[]>([]);
  const [selectedRole, setSelectedRole] = useState<ProductRole>('farmer');
  const [selectedEmail, setSelectedEmail] = useState<string>('farmer.demo2@shelfzero.local');
  const [demoPassword, setDemoPassword] = useState<string>('');
  const [showPw, setShowPw] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!authConfig?.demo_mode_enabled) {
      setAccounts([]);
      return;
    }
    let active = true;
    void shelfZeroApi
      .getDemoAccounts()
      .then((rows) => {
        if (active) setAccounts(rows);
      })
      .catch(() => {
        if (active) setAccounts([]);
      });
    return () => {
      active = false;
    };
  }, [authConfig?.demo_mode_enabled]);

  if (!authConfig?.demo_mode_enabled) {
    return null;
  }

  const roleAccounts = accounts.filter((a) => (a.role || 'farmer') === selectedRole);
  const activeAccount =
    roleAccounts.find((a) => a.email === selectedEmail) ??
    accounts.find((a) => a.email === selectedEmail) ??
    roleAccounts[0] ??
    null;

  const handleSelectRole = (nextRole: ProductRole) => {
    setSelectedRole(nextRole);
    setErrorMsg(null);
    const matching = accounts.filter((a) => (a.role || 'farmer') === nextRole);
    const preferred =
      nextRole === 'farmer'
        ? matching.find((a) => a.email !== 'farmer.demo1@shelfzero.local') ?? matching[0]
        : matching[0];
    if (preferred?.email) {
      setSelectedEmail(preferred.email);
    }
  };

  const handleContinueAsDemo = async () => {
    if (busy) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await continueAsDemo();
      onSuccess?.();
      navigate('/farmer');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start demo session');
    } finally {
      setBusy(false);
    }
  };

  const handleAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !activeAccount?.email) return;
    setErrorMsg(null);
    if (!demoPassword) {
      setErrorMsg('Please enter the configured shared demo password (SHELFZERO_DEMO_ACCOUNT_PASSWORD).');
      return;
    }
    setBusy(true);
    try {
      const res = await loginFarmer(activeAccount.email, demoPassword);
      setDemoPassword('');
      onSuccess?.();
      navigate(getRoleHomeRoute((res.role as ProductRole) || selectedRole));
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-no-translate="true"
      className="w-full rounded-[20px] border border-border/80 bg-surface p-5 shadow-md sm:p-6"
    >
      {/* Prominent 1-Click Direct Primary Demo Action */}
      <div className="rounded-[14px] border border-moss/20 bg-moss-tint/55 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-moss">
              <span className="h-1.5 w-1.5 rounded-full bg-moss" />
              <span>One-Click Farmer Demo</span>
            </div>
            <h2 className="mt-1 font-heading text-lg font-bold text-ink">
              Instant Walkthrough Access
            </h2>
            <p className="text-xs text-ink-muted">
              Signs in via server-signed demo session as{' '}
              <span className="font-mono font-semibold text-ink">farmer.demo1@shelfzero.local</span>
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleContinueAsDemo()}
            className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-[10px] bg-moss px-5 text-sm font-bold tracking-wide text-surface shadow-xs transition-colors hover:bg-moss-dark disabled:opacity-60"
          >
            <Icon name="sprout" className="h-4 w-4" />
            <span>CONTINUE AS DEMO</span>
          </button>
        </div>
      </div>

      {/* Explore Demo Section (6 Selectable Role Cards -> 2-3 Accounts Each) */}
      <div className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-bold text-[#1E4D2B]">{title}</h3>
            <p className="text-xs text-ink-muted">
              Select any of the 6 supply-chain roles to sign in across 13 isolated demo accounts.
            </p>
          </div>
          <span className="rounded-full border border-border bg-bg px-2.5 py-1 text-xs font-semibold text-ink-muted">
            {accounts.length || 13} accounts • 6 roles
          </span>
        </div>

        {/* Six Selectable Role Cards */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {DEMO_ROLE_CARDS.map((card) => {
            const active = selectedRole === card.role;
            return (
              <button
                key={card.role}
                type="button"
                onClick={() => handleSelectRole(card.role)}
                className={`flex flex-col items-start rounded-[12px] border p-3 text-left transition-all ${
                  active
                    ? 'border-[#2D6A3E] bg-[#EFF7EF] shadow-sm ring-1 ring-[#2D6A3E]'
                    : 'border-border bg-bg hover:border-[#2D6A3E]/50 hover:bg-surface'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-[8px] ${
                      active ? 'bg-moss text-surface' : 'bg-moss-tint text-moss'
                    }`}
                  >
                    <Icon name={card.icon} className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-semibold text-ink-muted">
                    {card.countLabel}
                  </span>
                </div>
                <div className="mt-2 text-sm font-bold text-ink">{card.title}</div>
                <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-muted">
                  {card.subtitle}
                </div>
              </button>
            );
          })}
        </div>

        {/* Accounts for Selected Role */}
        <div className="mt-4 rounded-[14px] border border-border bg-bg/60 p-3.5">
          <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-ink-muted">
            {DEMO_ROLE_CARDS.find((c) => c.role === selectedRole)?.title} Accounts
          </div>

          <div className="space-y-2">
            {roleAccounts.map((acct) => {
              const isSelected = activeAccount?.farmer_id === acct.farmer_id;
              return (
                <div
                  key={acct.farmer_id}
                  onClick={() => {
                    setSelectedEmail(acct.email || '');
                    setErrorMsg(null);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedEmail(acct.email || '');
                    }
                  }}
                  className={`flex cursor-pointer flex-col justify-between gap-2 rounded-[10px] border px-3 py-2.5 transition-colors sm:flex-row sm:items-center ${
                    isSelected
                      ? 'border-[#2D6A3E] bg-surface shadow-sm'
                      : 'border-border bg-surface/70 hover:border-[#2D6A3E]/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{acct.farmer_name}</span>
                      <span className="rounded-full bg-[#EFF7EF] px-2 py-0.5 font-mono text-[11px] font-bold text-[#1E4D2B]">
                        {acct.farmer_id}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-ink-muted">
                      <span className="font-mono">{acct.email}</span>
                      {acct.village ? ` • ${acct.village}` : ''}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                      isSelected
                        ? 'bg-[#2D6A3E] text-surface'
                        : 'border border-border bg-bg text-ink-muted'
                    }`}
                  >
                    {isSelected ? 'Selected' : 'Select'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Server-Verified Shared Password Login Form */}
          {activeAccount && (
            <form onSubmit={(e) => void handleAccountLogin(e)} className="mt-3 border-t border-border pt-3">
              {errorMsg && (
                <div
                  role="alert"
                  className="mb-2.5 rounded-[8px] border border-brick bg-brick-tint px-3 py-2 text-xs font-semibold text-brick"
                >
                  {errorMsg}
                </div>
              )}
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-ink">
                  Sign in as <span className="font-mono text-[#1E4D2B]">{activeAccount.email}</span>
                </span>
                <span className="text-ink-muted">Shared demo password</span>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={demoPassword}
                    onChange={(e) => setDemoPassword(e.target.value)}
                    placeholder="Enter configured demo password"
                    aria-label="Demo shared password"
                    required
                    className="min-h-[42px] w-full rounded-[10px] border border-border bg-surface px-3 pr-14 text-sm text-ink focus:border-[#2D6A3E] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#2D6A3E] hover:underline"
                  >
                    {showPw ? 'Hide' : 'Show'}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[42px] shrink-0 rounded-[10px] bg-[#2D6A3E] px-5 text-sm font-bold text-surface hover:bg-[#1E4D2B] disabled:opacity-60"
                >
                  {busy ? 'Signing in...' : `Login as ${activeAccount.farmer_id}`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
