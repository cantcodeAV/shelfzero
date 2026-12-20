import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DemoExplorerPanel, getRoleHomeRoute } from '../components/auth/DemoExplorerPanel';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import { Button, ErrorState, Input, Listen, Tabs } from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import { l3, useWords } from '../lib/words';
import type { FarmerLanguage, ProductRole } from '../types/shelfzero';
import { FARMER_T } from '../utils/farmerTranslations';

const LANG_CHOICES: { code: FarmerLanguage; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'mr', label: 'मराठी' },
  { code: 'hi', label: 'हिंदी' },
];

const digitsOnly = (raw: string, max: number) => raw.replace(/\D+/g, '').slice(0, max);

const normalizeMobileForInput = (raw: string) => {
  const digits = raw.replace(/\D+/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
};

export const FarmerLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    authConfig,
    loginFarmer,
    loginFarmerPhone,
    registerFarmerAccount,
    registerFarmerPhone,
  } = useShelfZeroContext();
  const { language, setLanguage } = useSiteLanguage();
  const { w } = useWords();
  const t = FARMER_T[language];

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [method, setMethod] = useState<'phone' | 'email'>('phone');

  // Shared signup profile
  const [farmerName, setFarmerName] = useState('');
  const [village, setVillage] = useState('');

  // Mobile + 6-digit PIN (default for farmers)
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [showPin, setShowPin] = useState(false);

  // Email + password (kept for providers, operators, and email accounts)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const resetMessages = () => {
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    resetMessages();

    if (method === 'phone') {
      const mobile = normalizeMobileForInput(phone);
      if (!/^[6-9]\d{9}$/.test(mobile)) {
        setErrorMsg(
          w(
            l3(
              'Please enter your 10-digit mobile number.',
              'कृपया तुमचा १० अंकी मोबाईल नंबर टाका.',
              'कृपया अपना 10 अंकों का मोबाइल नंबर लिखें।',
            ),
          ),
        );
        return;
      }
      if (!/^\d{6}$/.test(pin)) {
        setErrorMsg(
          w(
            l3(
              'Your PIN must be 6 digits.',
              'तुमचा पिन ६ अंकांचा असावा.',
              'आपका पिन 6 अंकों का होना चाहिए।',
            ),
          ),
        );
        return;
      }
      if (tab === 'register') {
        if (!farmerName.trim()) {
          setErrorMsg(
            w(l3('Please enter your name.', 'कृपया तुमचे नाव लिहा.', 'कृपया अपना नाम लिखें।')),
          );
          return;
        }
        if (pin !== pinAgain) {
          setErrorMsg(
            w(
              l3(
                'Both PIN numbers must be the same.',
                'दोन्ही पिन सारखेच असावेत.',
                'दोनों पिन एक जैसे होने चाहिए।',
              ),
            ),
          );
          return;
        }
      }
    }

    setBusy(true);
    try {
      if (method === 'phone') {
        const mobile = normalizeMobileForInput(phone);
        if (tab === 'login') {
          const res = await loginFarmerPhone(mobile, pin);
          if (res.access_token) {
            navigate(getRoleHomeRoute((res.role as ProductRole) || 'farmer'));
          }
        } else {
          const res = await registerFarmerPhone(farmerName.trim(), mobile, pin, village.trim());
          if (res.access_token) {
            navigate('/farmer');
          }
        }
      } else if (tab === 'login') {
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
      setErrorMsg(
        err instanceof Error
          ? err.message
          : w(
              l3(
                'Sign in did not work. Please try again.',
                'आत जाता आले नाही. पुन्हा प्रयत्न करा.',
                'साइन इन नहीं हुआ। फिर कोशिश करें।',
              ),
            ),
      );
    } finally {
      setBusy(false);
    }
  };

  const voiceText =
    method === 'phone'
      ? tab === 'login'
        ? w(
            l3(
              'Welcome to ShelfZero. Enter your 10-digit mobile number and your 6-digit PIN to sign in. Never tell anyone your PIN. If you are new, tap New account. To try the app first, press Continue as Demo.',
              'शेल्व्हझिरो मध्ये आपले स्वागत आहे. तुमचा १० अंकी मोबाईल नंबर आणि ६ अंकी पिन टाकून आत या. तुमचा पिन कोणालाही सांगू नका. नवीन असाल तर नवीन खाते दाबा.',
              'शेल्फज़ीरो में आपका स्वागत है। अपना 10 अंकों का मोबाइल नंबर और 6 अंकों का पिन डालकर अंदर आएँ। अपना पिन किसी को न बताएँ। नए हैं तो नया खाता दबाएँ।',
            ),
          )
        : w(
            l3(
              'To make a new account, type your name, your village if you like, your 10-digit mobile number, and choose a 6-digit PIN twice. Never share your PIN with anyone.',
              'नवीन खाते बनवण्यासाठी तुमचे नाव, गाव, १० अंकी मोबाईल नंबर आणि ६ अंकी पिन दोनदा टाका. पिन कोणालाही सांगू नका.',
              'नया खाता बनाने के लिए अपना नाम, गाँव, 10 अंकों का मोबाइल नंबर और 6 अंकों का पिन दो बार डालें। पिन किसी को न बताएँ।',
            ),
          )
      : w(
          l3(
            'Enter your email and password to sign in, or switch back to mobile number and PIN below.',
            'ईमेल आणि पासवर्ड टाकून आत या, किंवा खाली मोबाईल नंबर आणि पिन निवडा.',
            'ईमेल और पासवर्ड डालकर साइन इन करें, या नीचे मोबाइल नंबर और पिन चुनें।',
          ),
        );

  const showExploreDemo = Boolean(authConfig?.demo_mode_enabled);

  return (
    <div
      data-no-translate="true"
      className="relative flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-8 text-ink"
    >
      {/* Top Back to Home + Listen + Language Selector */}
      <div className="mb-6 flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border border-border/80 bg-surface px-3.5 text-sm font-semibold text-ink shadow-xs transition-colors hover:border-moss hover:text-moss"
        >
          <Icon name="arrow-left" className="h-4 w-4" />
          <span>{w(l3('Home page', 'मुख्य पान', 'मुख्य पेज'))}</span>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Listen text={voiceText} />
          <div className="flex items-center gap-1 rounded-md border border-border/80 bg-surface p-1 shadow-xs">
            {LANG_CHOICES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLanguage(l.code)}
                className={`min-h-[44px] rounded-sm px-3.5 py-1.5 text-sm font-semibold transition-colors ${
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
          showExploreDemo
            ? 'max-w-5xl lg:grid lg:grid-cols-[420px_1fr] lg:items-start lg:gap-6'
            : 'max-w-md'
        } space-y-6 lg:space-y-0`}
      >
        {/* Main Sign In Card */}
        <div className="w-full overflow-hidden rounded-lg border border-border/80 bg-surface shadow-md">
          <div className="relative h-32 w-full overflow-hidden bg-moss-dark">
            <img
              src="/images/farm-sunrise.jpg"
              alt="Maharashtra Sahyadri farmland at sunrise"
              className="h-full w-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F2417]/85 via-[#0F2417]/35 to-transparent" />
            <div className="absolute bottom-3 left-5 right-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-surface/95 text-moss shadow-xs">
                <Icon name="sprout" className="h-5 w-5" />
              </div>
              <div className="text-left text-white">
                <h1 className="sz-editorial-title text-2xl font-bold">ShelfZero</h1>
                <p className="text-xs text-white/85">
                  {tab === 'register'
                    ? w(l3('Create a free account', 'मोफत खाते बनवा', 'मुफ़्त खाता बनाएँ'))
                    : method === 'phone'
                      ? w(l3('Sign in with your mobile number', 'मोबाईल नंबरने आत या', 'मोबाइल नंबर से साइन इन करें'))
                      : w(l3('Sign in with your email', 'ईमेलने आत या', 'ईमेल से साइन इन करें'))}
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-7">
            <Tabs
              variant="segmented"
              ariaLabel={w(l3('Account access mode', 'खाते पर्याय', 'खाता विकल्प'))}
              activeId={tab}
              onChange={(id) => {
                setTab(id as 'login' | 'register');
                setErrorMsg(null);
                if (id === 'register') setInfoMsg(null);
              }}
              items={[
                { id: 'login', label: w(l3('Sign in', 'आत या', 'साइन इन')) },
                { id: 'register', label: w(l3('New account', 'नवीन खाते', 'नया खाता')) },
              ]}
            />

            {errorMsg && <ErrorState variant="inline" className="mt-4" message={errorMsg} />}
            {infoMsg && (
              <div
                role="status"
                className="mt-4 rounded-md border border-moss bg-moss-tint px-3.5 py-2.5 text-sm font-semibold text-moss-dark"
              >
                {infoMsg}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
              {tab === 'register' && (
                <>
                  <Input
                    label={w(l3('Your name', 'तुमचे नाव', 'आपका नाम'))}
                    type="text"
                    required
                    value={farmerName}
                    onChange={(e) => setFarmerName(e.target.value)}
                    placeholder={w(l3('For example, Ramesh Patil', 'उदा. रमेश पाटील', 'जैसे, रमेश पाटिल'))}
                    className="!min-h-[52px] !text-base"
                  />

                  <Input
                    label={w(
                      l3(
                        'Your village (optional)',
                        'तुमचे गाव (ऐच्छिक)',
                        'आपका गाँव (ज़रूरी नहीं)',
                      ),
                    )}
                    type="text"
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder={w(l3('For example, Pimpalgaon', 'उदा. पिंपळगाव', 'जैसे, पिंपलगाँव'))}
                    className="!min-h-[52px] !text-base"
                  />
                </>
              )}

              {method === 'phone' ? (
                <>
                  <div>
                    <label
                      htmlFor="sz-phone"
                      className="mb-1.5 block text-sm font-semibold text-ink"
                    >
                      {w(l3('Mobile number', 'मोबाईल नंबर', 'मोबाइल नंबर'))}
                      <span aria-hidden="true" className="ml-1 text-brick">*</span>
                    </label>
                    <div className="flex min-h-[52px] items-center overflow-hidden rounded-md border border-border-strong bg-surface focus-within:border-moss focus-within:ring-2 focus-within:ring-moss/20">
                      <span className="select-none border-r border-border bg-soil-tint px-3.5 py-3 text-base font-bold text-ink-muted">
                        +91
                      </span>
                      <input
                        id="sz-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        required
                        value={phone}
                        onChange={(e) => setPhone(normalizeMobileForInput(e.target.value))}
                        placeholder="9876543210"
                        className="min-h-[52px] w-full bg-transparent px-3.5 text-lg font-semibold tracking-wider text-ink placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-muted/60 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <Input
                      label={
                        tab === 'register'
                          ? w(l3('Choose a 6-digit PIN', '६ अंकी पिन निवडा', '6 अंकों का पिन चुनें'))
                          : w(l3('Your 6-digit PIN', 'तुमचा ६ अंकी पिन', 'आपका 6 अंकों का पिन'))
                      }
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                      required
                      maxLength={6}
                      value={pin}
                      onChange={(e) => setPin(digitsOnly(e.target.value, 6))}
                      placeholder="••••••"
                      className="!min-h-[52px] !text-xl !font-bold !tracking-[0.3em]"
                      rightAdornment={
                        <button
                          type="button"
                          onClick={() => setShowPin((s) => !s)}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-1 text-xs font-bold text-moss hover:underline"
                        >
                          {showPin
                            ? w(l3('Hide', 'लपवा', 'छिपाएँ'))
                            : w(l3('Show', 'दाखवा', 'दिखाएँ'))}
                        </button>
                      }
                    />
                  </div>

                  {tab === 'register' && (
                    <Input
                      label={w(l3('Type the PIN again', 'पिन पुन्हा टाका', 'पिन फिर से डालें'))}
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="new-password"
                      required
                      maxLength={6}
                      value={pinAgain}
                      onChange={(e) => setPinAgain(digitsOnly(e.target.value, 6))}
                      placeholder="••••••"
                      className="!min-h-[52px] !text-xl !font-bold !tracking-[0.3em]"
                    />
                  )}
                </>
              ) : (
                <>
                  <Input
                    label={t.emailLabel}
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.emailPlaceholder}
                    autoComplete="email"
                    className="!min-h-[52px] !text-base"
                  />

                  <Input
                    label={t.passwordLabel}
                    type={showPw ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t.passwordPlaceholder}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    hint={
                      tab === 'register'
                        ? w(l3('At least 6 letters or numbers', 'किमान ६ अक्षरे किंवा अंक', 'कम से कम 6 अक्षर या अंक'))
                        : undefined
                    }
                    className="!min-h-[52px] !text-base"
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
                </>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={busy}
                className="!min-h-[52px] w-full !text-base"
              >
                <Icon name="shield" className="h-4 w-4" />
                <span>
                  {tab === 'login'
                    ? busy
                      ? w(l3('Signing in...', 'आत जात आहोत...', 'साइन इन हो रहा है...'))
                      : w(l3('Sign in', 'आत या', 'साइन इन करें'))
                    : busy
                      ? w(l3('Creating account...', 'खाते बनवत आहोत...', 'खाता बन रहा है...'))
                      : w(l3('Create account', 'खाते बनवा', 'खाता बनाएँ'))}
                </span>
              </Button>
            </form>

            {/* Switch between mobile+PIN and email+password */}
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => {
                  setMethod((m) => (m === 'phone' ? 'email' : 'phone'));
                  resetMessages();
                }}
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-ink-muted underline underline-offset-4 hover:text-ink"
              >
                {method === 'phone'
                  ? w(
                      l3(
                        'Use email and password instead',
                        'त्याऐवजी ईमेल आणि पासवर्ड वापरा',
                        'इसके बजाय ईमेल और पासवर्ड इस्तेमाल करें',
                      ),
                    )
                  : w(
                      l3(
                        'Use mobile number and PIN instead',
                        'त्याऐवजी मोबाईल नंबर आणि पिन वापरा',
                        'इसके बजाय मोबाइल नंबर और पिन इस्तेमाल करें',
                      ),
                    )}
              </button>
            </div>

            {/* Trust & Safety notes */}
            <div className="mt-3 space-y-2 rounded-md border border-border bg-bg px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
              <div className="flex items-start gap-2">
                <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0 text-moss" />
                <span>
                  {method === 'phone'
                    ? w(
                        l3(
                          'Never tell anyone your PIN. Nobody from ShelfZero will ask for it.',
                          'तुमचा पिन कोणालाही सांगू नका. ShelfZero कडून कोणीही तो विचारणार नाही.',
                          'अपना पिन किसी को न बताएँ। ShelfZero से कोई भी इसे नहीं माँगेगा।',
                        ),
                      )
                    : w(
                        l3(
                          'Your password is kept private and never shown to anyone.',
                          'तुमचा पासवर्ड गुप्त ठेवला जातो आणि कोणालाही दाखवला जात नाही.',
                          'आपका पासवर्ड गुप्त रखा जाता है और किसी को नहीं दिखाया जाता।',
                        ),
                      )}
                </span>
              </div>
              <p className="pl-6">
                {w(
                  l3(
                    'You never have to pay to add or sell a crop here.',
                    'इथे पीक जोडण्यासाठी किंवा विकण्यासाठी पैसे द्यावे लागत नाहीत.',
                    'यहाँ फसल जोड़ने या बेचने के लिए पैसे नहीं देने होते।',
                  ),
                )}
              </p>
              {method === 'phone' && tab === 'login' && (
                <p className="pl-6">
                  {w(
                    l3(
                      'Forgot your PIN? Call your farmer company for help.',
                      'पिन विसरलात? मदतीसाठी तुमच्या शेतकरी कंपनीला फोन करा.',
                      'पिन भूल गए? मदद के लिए अपनी किसान कंपनी को फ़ोन करें।',
                    ),
                  )}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Explore Demo & CONTINUE AS DEMO Panel (strictly gated by SHELFZERO_DEMO_MODE) */}
        {showExploreDemo && <DemoExplorerPanel />}
      </div>
    </div>
  );
};
