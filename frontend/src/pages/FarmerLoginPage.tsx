import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DemoExplorerPanel, getRoleHomeRoute } from '../components/auth/DemoExplorerPanel';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { Icon } from '../components/ui/Icon';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import type { FarmerLanguage, ProductRole } from '../types/shelfzero';
import { FARMER_T } from '../utils/farmerTranslations';

const LANG_CHOICES: { code: FarmerLanguage; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'mr', label: 'मराठी' },
  { code: 'hi', label: 'हिंदी' },
];

export const FarmerLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { authConfig, loginFarmer, registerFarmerAccount } = useShelfZeroContext();
  const { language, setLanguage } = useSiteLanguage();
  const t = FARMER_T[language];

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [farmerName, setFarmerName] = useState('');
  const [village, setVillage] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      if (tab === 'login') {
        const res = await loginFarmer(email.trim(), password);
        if (res.access_token) {
          navigate(getRoleHomeRoute((res.role as ProductRole) || 'farmer'));
        }
      } else {
        const res = await registerFarmerAccount(
          farmerName.trim(),
          email.trim(),
          password,
          village.trim(),
        );
        if (res.requires_email_confirmation) {
          setInfoMsg(t.confirmEmailNotice);
          setTab('login');
        } else if (res.access_token) {
          navigate('/farmer');
        }
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const showExploreDemo = Boolean(authConfig?.demo_mode_enabled);

  return (
    <div
      data-no-translate="true"
      className="relative flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-8 text-ink"
    >
      {/* Top Back to Home + Language Selector */}
      <div className="mb-6 flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-border/80 bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs transition-colors hover:border-moss hover:text-moss"
        >
          <span>←</span>
          <span>ShelfZero Overview</span>
        </Link>
        <div className="flex items-center gap-1 rounded-[12px] border border-border/80 bg-surface p-1 shadow-xs">
          {LANG_CHOICES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setLanguage(l.code)}
              className={`rounded-[9px] px-4 py-1.5 text-sm font-semibold transition-colors ${
                language === l.code
                  ? 'bg-moss text-surface shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`w-full ${
          showExploreDemo ? 'max-w-5xl lg:grid lg:grid-cols-[410px_1fr] lg:items-start lg:gap-6' : 'max-w-md'
        } space-y-6 lg:space-y-0`}
      >
        {/* Main Production / Normal Auth Card with Editorial Farmland Visual Header */}
        <div className="w-full overflow-hidden rounded-[20px] border border-border/80 bg-surface shadow-md">
          <div className="relative h-32 w-full overflow-hidden bg-moss-dark">
            <img
              src="/images/farm-sunrise.jpg"
              alt="Maharashtra Sahyadri terraced farmland at sunrise"
              className="h-full w-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F2417]/85 via-[#0F2417]/35 to-transparent" />
            <div className="absolute bottom-3 left-5 right-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-surface/95 text-moss shadow-xs">
                <Icon name="sprout" className="h-5 w-5" />
              </div>
              <div className="text-left text-white">
                <h1 className="font-heading text-xl font-bold tracking-tight">ShelfZero</h1>
                <p className="text-xs text-white/85">{t.loginSubtitle}</p>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-7">

          {/* Sign In / Create Account Tabs */}
          <div className="grid grid-cols-2 rounded-[10px] border border-border/70 bg-bg p-1">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setErrorMsg(null);
              }}
              className={`min-h-[42px] rounded-[9px] text-sm font-bold transition-colors ${
                tab === 'login' ? 'bg-[#2D6A3E] text-surface shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.loginTab}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`min-h-[42px] rounded-[9px] text-sm font-bold transition-colors ${
                tab === 'register'
                  ? 'bg-[#2D6A3E] text-surface shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.registerTab}
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 rounded-[10px] border border-brick bg-brick-tint px-3.5 py-2.5 text-sm font-semibold text-brick"
            >
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div
              role="status"
              className="mt-4 rounded-[10px] border border-[#2D6A3E] bg-moss-tint px-3.5 py-2.5 text-sm font-semibold text-[#1E4D2B]"
            >
              {infoMsg}
            </div>
          )}

          {/* Normal Login / Signup Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
            {tab === 'register' && (
              <>
                <label className="block">
                  <span className="text-sm font-semibold text-ink">{t.newFarmerNamePlaceholder}</span>
                  <input
                    type="text"
                    required
                    value={farmerName}
                    onChange={(e) => setFarmerName(e.target.value)}
                    placeholder={t.newFarmerNamePlaceholder}
                    className="mt-1 min-h-[44px] w-full rounded-[10px] border border-border bg-bg px-3.5 text-base text-ink focus:border-[#2D6A3E] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-ink">{t.newFarmerVillagePlaceholder}</span>
                  <input
                    type="text"
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder={t.newFarmerVillagePlaceholder}
                    className="mt-1 min-h-[44px] w-full rounded-[10px] border border-border bg-bg px-3.5 text-base text-ink focus:border-[#2D6A3E] focus:outline-none"
                  />
                </label>
              </>
            )}

            <label className="block">
              <span className="text-sm font-semibold text-ink">{t.emailLabel}</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t.emailPlaceholder}
                autoComplete="email"
                className="mt-1 min-h-[44px] w-full rounded-[10px] border border-border bg-bg px-3.5 text-base text-ink focus:border-[#2D6A3E] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-ink">{t.passwordLabel}</span>
              <div className="relative mt-1">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                  className="min-h-[44px] w-full rounded-[10px] border border-border bg-bg px-3.5 pr-16 text-base text-ink focus:border-[#2D6A3E] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#2D6A3E] hover:underline"
                >
                  {showPw ? t.hidePassword : t.showPassword}
                </button>
              </div>
              {tab === 'register' && (
                <span className="mt-1 block text-xs text-ink-muted">{t.passwordHint}</span>
              )}
            </label>

            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] bg-moss px-6 text-base font-bold text-surface shadow-xs transition-colors hover:bg-moss-dark disabled:opacity-60"
            >
              <Icon name="shield" className="h-4 w-4" />
              <span>
                {tab === 'login'
                  ? busy
                    ? t.signingInBtn
                    : t.signInBtn
                  : busy
                    ? t.creatingAccountBtn
                    : t.createAccountBtn}
              </span>
            </button>
          </form>

          {/* Encrypted Storage Status Badge */}
          <div className="mt-4 flex items-center justify-center gap-1.5 rounded-[10px] bg-bg px-3 py-2 text-center text-xs font-medium text-ink-muted">
            <Icon name="shield" className="h-3.5 w-3.5 shrink-0 text-moss" />
            <span>
              {authConfig?.supabase_configured ? t.securityBadgeSupabase : t.securityBadgeLocal}
            </span>
          </div>
          </div>
        </div>

        {/* Explore Demo & CONTINUE AS DEMO Panel (strictly gated by SHELFZERO_DEMO_MODE) */}
        {showExploreDemo && <DemoExplorerPanel title="Explore Demo" />}
      </div>
    </div>
  );
};
