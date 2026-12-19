import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DemoExplorerPanel, getRoleHomeRoute } from '../components/auth/DemoExplorerPanel';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { Button, ErrorState, Input, Tabs } from '../components/ui';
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
              window.speechSynthesis.cancel();
              const msg =
                language === 'mr'
                  ? 'शेल्व्हझिरो मध्ये आपले स्वागत आहे. तुमचा ईमेल आणि पासवर्ड टाकून लॉगिन करा, किंवा त्वरित डेमो पाहण्यासाठी हिरवे कंटिन्यू ॲज डेमो बटण दाबा.'
                  : language === 'hi'
                    ? 'शेल्फज़ीरो में आपका स्वागत है। अपना ईमेल और पासवर्ड डालकर साइन इन करें, या तुरंत डेमो देखने के लिए हरा कंटिन्यू ऐज़ डेमो बटन दबाएं।'
                    : 'Welcome to ShelfZero. Enter your email and password to sign in, or press Continue as Demo on the right for instant guided access.';
              const u = new SpeechSynthesisUtterance(msg);
              u.lang = language === 'mr' ? 'mr-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
              window.speechSynthesis.speak(u);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border border-border/80 bg-surface px-3.5 text-xs font-semibold text-moss-dark shadow-xs transition-colors hover:border-moss hover:bg-moss-tint/40"
          >
            <Icon name="speaker" className="h-4 w-4" />
            <span>{language === 'mr' ? 'ऐकून घ्या' : language === 'hi' ? 'आवाज़ में सुनें' : 'Voice Guide'}</span>
          </button>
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
                <h1 className="sz-editorial-title text-2xl font-bold tracking-tight">ShelfZero</h1>
                <p className="text-xs text-white/85">{t.loginSubtitle}</p>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-7">

          {/* Sign In / Create Account Tabs */}
          <Tabs
            variant="segmented"
            ariaLabel="Account access mode"
            activeId={tab}
            onChange={(id) => {
              setTab(id as 'login' | 'register');
              setErrorMsg(null);
              if (id === 'register') setInfoMsg(null);
            }}
            items={[
              { id: 'login', label: t.loginTab },
              { id: 'register', label: t.registerTab },
            ]}
          />

          {errorMsg && <ErrorState variant="inline" className="mt-4" message={errorMsg} />}
          {infoMsg && (
            <div
              role="status"
              className="mt-4 rounded-[12px] border border-moss bg-moss-tint px-3.5 py-2.5 text-sm font-semibold text-moss-dark"
            >
              {infoMsg}
            </div>
          )}

          {/* Normal Login / Signup Form */}
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
            {tab === 'register' && (
              <>
                <Input
                  label={t.newFarmerNamePlaceholder}
                  type="text"
                  required
                  value={farmerName}
                  onChange={(e) => setFarmerName(e.target.value)}
                  placeholder={t.newFarmerNamePlaceholder}
                />

                <Input
                  label={t.newFarmerVillagePlaceholder}
                  type="text"
                  value={village}
                  onChange={(e) => setVillage(e.target.value)}
                  placeholder={t.newFarmerVillagePlaceholder}
                />
              </>
            )}

            <Input
              label={t.emailLabel}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              autoComplete="email"
            />

            <div>
              <Input
                label={t.passwordLabel}
                type={showPw ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t.passwordPlaceholder}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                hint={tab === 'register' ? t.passwordHint : undefined}
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    className="text-xs font-bold text-moss hover:underline"
                  >
                    {showPw ? t.hidePassword : t.showPassword}
                  </button>
                }
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={busy}
              className="w-full"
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
            </Button>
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
