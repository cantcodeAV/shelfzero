import React, { useState } from 'react';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { Icon } from '../components/ui/Icon';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import type { FarmerLanguage } from '../types/shelfzero';
import { FARMER_T } from '../utils/farmerTranslations';

const LANG_CHOICES: { code: FarmerLanguage; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'mr', label: 'मराठी' },
  { code: 'hi', label: 'हिंदी' },
];

export const FarmerLoginPage: React.FC = () => {
  const { authConfig, loginFarmer, registerFarmerAccount, startGuestSession, setRole } =
    useShelfZeroContext();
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
        await loginFarmer(email.trim(), password);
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
        }
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string, demoPassword: string) => {
    if (busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setEmail(demoEmail);
    setPassword(demoPassword);
    setBusy(true);
    try {
      await loginFarmer(demoEmail, demoPassword);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-no-translate="true"
      className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-[#F7F4EA] via-[#F4F8F2] to-[#E4EFE0] px-4 py-8 text-ink"
    >
      {/* Top Language Selector */}
      <div className="mb-5 flex items-center gap-2 rounded-full border border-border bg-surface p-1 shadow-sm">
        {LANG_CHOICES.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => setLanguage(l.code)}
            className={`rounded-full px-4 py-1.5 text-sm font-bold transition-colors ${
              language === l.code
                ? 'bg-[#2D6A3E] text-surface'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>

      {/* Main Auth Card */}
      <div className="w-full max-w-md rounded-[20px] border border-border bg-surface p-6 shadow-md sm:p-8">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-[14px] bg-[#2D6A3E] text-surface shadow-sm">
            <Icon name="sprout" className="h-7 w-7" />
          </div>
          <h1 className="mt-3 font-heading text-2xl font-bold tracking-tight text-[#1E4D2B]">
            ShelfZero
          </h1>
          <p className="mt-1 text-sm text-ink-muted">{t.loginSubtitle}</p>
        </div>

        {/* Sign In / Create Account Tabs */}
        <div className="mt-6 grid grid-cols-2 rounded-[12px] border border-border bg-bg p-1">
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

        {/* Status Messages */}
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

        {/* Form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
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
                  className="mt-1 min-h-[46px] w-full rounded-[10px] border border-border bg-bg px-3.5 text-base text-ink focus:border-[#2D6A3E] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-ink">{t.newFarmerVillagePlaceholder}</span>
                <input
                  type="text"
                  value={village}
                  onChange={(e) => setVillage(e.target.value)}
                  placeholder={t.newFarmerVillagePlaceholder}
                  className="mt-1 min-h-[46px] w-full rounded-[10px] border border-border bg-bg px-3.5 text-base text-ink focus:border-[#2D6A3E] focus:outline-none"
                />
              </label>
            </>
          )}

          <label className="block">
            <span className="text-sm font-semibold text-ink">{t.emailLabel}</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              className="mt-1 min-h-[46px] w-full rounded-[10px] border border-border bg-bg px-3.5 text-base text-ink focus:border-[#2D6A3E] focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-sm font-semibold text-ink">{t.passwordLabel}</span>
            <div className="relative mt-1">
              <input
                type={showPw ? 'text' : 'password'}
                required
                minLength={tab === 'register' ? 6 : 1}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.passwordPlaceholder}
                className="min-h-[46px] w-full rounded-[10px] border border-border bg-bg pl-3.5 pr-16 text-base text-ink focus:border-[#2D6A3E] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-bold text-moss hover:bg-moss-tint"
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
            className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#2D6A3E] px-6 text-base font-bold text-surface shadow-sm hover:bg-[#1E4D2B] disabled:opacity-60"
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
        <div className="mt-4 flex items-center justify-center gap-1.5 rounded-[10px] bg-bg px-3 py-2 text-center text-xs font-semibold text-[#1E4D2B]">
          <Icon name="shield" className="h-3.5 w-3.5 shrink-0 text-[#2D6A3E]" />
          <span>
            {authConfig?.supabase_configured ? t.securityBadgeSupabase : t.securityBadgeLocal}
          </span>
        </div>

        {/* Local Dev Quick Login Buttons (hidden automatically once Supabase is configured) */}
        {(authConfig?.demo_accounts_enabled ?? true) && tab === 'login' && (
          <div className="mt-4 border-t border-border pt-3">
            <div className="mb-2 text-center text-xs font-semibold text-ink-muted">
              {t.quickDemoLabel}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void quickDemoLogin('ramesh@shelfzero.in', 'farmer123')}
                className="rounded-[10px] border border-border bg-bg px-2.5 py-2 text-xs font-bold text-ink hover:border-[#2D6A3E] hover:bg-moss-tint/60"
              >
                <div>Ramesh Patil</div>
                <div className="font-mono text-[11px] text-[#2D6A3E]">FRM-1001</div>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void quickDemoLogin('sunita@shelfzero.in', 'farmer123')}
                className="rounded-[10px] border border-border bg-bg px-2.5 py-2 text-xs font-bold text-ink hover:border-[#2D6A3E] hover:bg-moss-tint/60"
              >
                <div>Sunita Deshmukh</div>
                <div className="font-mono text-[11px] text-[#2D6A3E]">FRM-1002</div>
              </button>
            </div>
          </div>
        )}

        {/* Direct Access & Operator Demo View Links */}
        <div className="mt-4 flex flex-col items-center gap-2 border-t border-border pt-3 text-center">
          <button
            type="button"
            disabled={busy}
            onClick={() => void startGuestSession()}
            className="text-sm font-bold text-[#2D6A3E] underline-offset-2 hover:underline"
          >
            {t.continueDirectBtn}
          </button>
          <button
            type="button"
            onClick={() => setRole('command_operator')}
            className="text-xs font-semibold text-ink-muted underline-offset-2 hover:text-ink hover:underline"
          >
            {t.switchOperator}
          </button>
        </div>
      </div>
    </div>
  );
};
