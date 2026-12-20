import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { l3, useWords } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { FarmerLanguage } from '../../types/shelfzero';
import { DemoExplorerPanel } from '../auth/DemoExplorerPanel';
import { useSiteLanguage } from '../common/GlobalLanguageTranslator';
import { Icon, type IconName } from '../ui/Icon';
import { Modal, ModalCloseButton } from '../ui/Modal';
import { Brand } from './Brand';
import { DemoTools } from './DemoTools';
import { ROLE_NAV } from './nav';

export const LANGUAGES: { code: FarmerLanguage; label: string }[] = [
  { code: 'mr', label: 'मराठी' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'en', label: 'English' },
];

interface TopBarProps {
  onOpenHelp: () => void;
  darkScreen: boolean;
  onToggleDarkScreen?: () => void;
}

const MenuRow: React.FC<{ icon: IconName; label: string; onClick: () => void; tone?: 'normal' | 'danger' }> = ({
  icon,
  label,
  onClick,
  tone = 'normal',
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex min-h-[48px] w-full items-center gap-3 rounded-sm px-3 text-left text-sm font-semibold ${
      tone === 'danger' ? 'text-brick hover:bg-brick-tint' : 'text-ink hover:bg-soil-tint'
    }`}
  >
    <Icon name={icon} className={`h-5 w-5 shrink-0 ${tone === 'danger' ? '' : 'text-ink-muted'}`} />
    {label}
  </button>
);

export const TopBar: React.FC<TopBarProps> = ({ onOpenHelp, darkScreen, onToggleDarkScreen }) => {
  const { productRole, authSession, authConfig, logoutFarmer, setAssumptionsOpen } = useShelfZeroState();
  const { language, setLanguage } = useSiteLanguage();
  const { w, num } = useWords();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState<'lang' | 'me' | null>(null);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [demoToolsOpen, setDemoToolsOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinPhone, setPinPhone] = useState('');
  const [pinVal, setPinVal] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [unread, setUnread] = useState(0);
  const barRef = useRef<HTMLElement>(null);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    const mobile = pinPhone.replace(/\D+/g, '').replace(/^91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setPinMsg({ ok: false, text: w(l3('Enter a valid 10-digit mobile number.', 'वैध १० अंकी मोबाईल नंबर टाका.', 'सही 10 अंकों का मोबाइल नंबर लिखें।')) });
      return;
    }
    if (!/^\d{6}$/.test(pinVal) || pinVal !== pinConfirm) {
      setPinMsg({ ok: false, text: w(l3('Both 6-digit PIN fields must match.', 'दोन्ही ६ अंकी पिन सारखेच असावेत.', 'दोनों 6 अंकों के पिन एक जैसे होने चाहिए।')) });
      return;
    }
    setPinBusy(true);
    try {
      const res = await shelfZeroApi.setFarmerPin(pinVal, mobile);
      setPinPhone('');
      setPinVal('');
      setPinConfirm('');
      setPinMsg({
        ok: true,
        text: w(l3('PIN saved for mobile ending in {last4}.', '{last4} ने संपणाऱ्या नंबरसाठी पिन जतन झाला.', '{last4} वाले मोबाइल नंबर के लिए पिन सहेजा गया।'), { last4: res.phone_last4 }),
      });
    } catch (err: unknown) {
      setPinMsg({ ok: false, text: err instanceof Error ? err.message : w(l3('Could not save PIN.', 'पिन जतन झाला नाही.', 'पिन सहेजा नहीं जा सका।')) });
    } finally {
      setPinBusy(false);
    }
  };

  const role = ROLE_NAV[productRole];
  const name = authSession?.farmer_name ?? w(role.title);
  const canSwitchDemo = Boolean(authSession?.is_demo && authConfig?.demo_mode_enabled);

  useEffect(() => {
    setOpen(null);
    let live = true;
    shelfZeroApi
      .getNotifications({ unread_only: true })
      .then((r) => live && setUnread(r.unread_count ?? 0))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [location.pathname, productRole]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const control =
    'inline-flex h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-ink transition-colors hover:bg-soil-tint';
  const menuBox = 'absolute right-0 top-full z-50 mt-2 rounded-md border border-border bg-surface p-2 shadow-lg';

  return (
    <header ref={barRef} data-no-translate="true" className="sticky top-0 z-40 border-b border-border bg-surface text-ink">
      <div className="flex min-h-[60px] items-center justify-between gap-2 px-3 sm:min-h-nav sm:px-6">
        <Brand to={role.home} label={w(l3('ShelfZero, go to first page', 'ShelfZero, पहिल्या पानावर जा', 'ShelfZero, पहले पेज पर जाएँ'))} />

        <div className="flex items-center gap-0.5 sm:gap-2">
          {canSwitchDemo && (
            <>
              <button
                type="button"
                onClick={() => setDemoToolsOpen(true)}
                className={`${control} hidden border border-border px-3.5 xl:inline-flex`}
              >
                <Icon name="sliders" className="h-4 w-4 text-marigold-deep" />
                {w(l3('Demo tools', 'डेमो साधने', 'डेमो टूल'))}
              </button>
              <button
                type="button"
                onClick={() => setSwitchOpen(true)}
                className={`${control} hidden border border-border-strong px-4 lg:inline-flex`}
              >
                <Icon name="refresh" className="h-4 w-4 text-ink-muted" />
                {w(l3('Switch account', 'खाते बदला', 'खाता बदलें'))}
              </button>
            </>
          )}

          <button type="button" onClick={onOpenHelp} className={`${control} px-3 sm:px-4`}>
            <Icon name="help" className="h-6 w-6 text-moss" />
            <span className="hidden sm:inline">{w(l3('Help', 'मदत', 'मदद'))}</span>
            <span className="sr-only sm:hidden">{w(l3('Help', 'मदत', 'मदद'))}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              aria-expanded={open === 'lang'}
              aria-label={w(l3('Change language', 'भाषा बदला', 'भाषा बदलें'))}
              onClick={() => setOpen(open === 'lang' ? null : 'lang')}
              className={`${control} px-2.5 sm:px-4`}
            >
              <Icon name="globe" className="h-5 w-5 text-moss" />
              <span>{LANGUAGES.find((l) => l.code === language)?.label}</span>
            </button>
            {open === 'lang' && (
              <div className={`${menuBox} w-48`}>
                {LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    lang={l.code}
                    onClick={() => {
                      setLanguage(l.code);
                      setOpen(null);
                    }}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-sm px-3 text-base font-semibold ${
                      l.code === language ? 'bg-moss-tint text-moss-dark' : 'text-ink hover:bg-soil-tint'
                    }`}
                  >
                    {l.label}
                    {l.code === language && <Icon name="check" className="h-5 w-5" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <Link
            to="/notifications"
            aria-label={w(l3('Messages, {n} new', 'संदेश, {n} नवीन', 'संदेश, {n} नए'), { n: num(unread) })}
            className={`${control} relative w-11`}
          >
            <Icon name="bell" className="h-6 w-6" />
            {unread > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brick px-1 text-xs font-bold leading-none text-white">
                {num(unread > 9 ? '9+' : unread)}
              </span>
            )}
          </Link>

          <div className="relative">
            <button
              type="button"
              aria-expanded={open === 'me'}
              aria-label={w(l3('My account', 'माझे खाते', 'मेरा खाता'))}
              onClick={() => setOpen(open === 'me' ? null : 'me')}
              className={`${control} pl-1 pr-1 md:pr-3`}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-soil text-bg">
                <Icon name="user" className="h-5 w-5" />
              </span>
              <span className="hidden max-w-[11rem] truncate md:inline">{name}</span>
              <Icon name="chevron-down" className="hidden h-4 w-4 text-ink-muted md:block" />
            </button>
            {open === 'me' && (
              <div className={`${menuBox} w-72`}>
                <div className="mb-1 border-b border-border px-3 pb-3 pt-1">
                  <div className="text-base font-bold">{name}</div>
                  <div className="text-sm text-ink-muted">
                    {w(role.title)}
                    {authSession?.village ? `, ${authSession.village}` : ''}
                  </div>
                </div>
                {canSwitchDemo && (
                  <MenuRow
                    icon="refresh"
                    label={w(l3('Switch demo account', 'डेमो खाते बदला', 'डेमो खाता बदलें'))}
                    onClick={() => {
                      setOpen(null);
                      setSwitchOpen(true);
                    }}
                  />
                )}
                {onToggleDarkScreen && (
                  <MenuRow
                    icon={darkScreen ? 'sun' : 'moon'}
                    label={
                      darkScreen
                        ? w(l3('Use light screen', 'उजळ स्क्रीन वापरा', 'हल्की स्क्रीन रखें'))
                        : w(l3('Use dark screen', 'गडद स्क्रीन वापरा', 'गहरी स्क्रीन रखें'))
                    }
                    onClick={onToggleDarkScreen}
                  />
                )}
                <MenuRow
                  icon="info"
                  label={w(l3('Where our numbers come from', 'आमचे आकडे कुठून येतात', 'हमारे आँकड़े कहाँ से आते हैं'))}
                  onClick={() => {
                    setOpen(null);
                    setAssumptionsOpen(true);
                  }}
                />
                {!authSession?.is_demo && (
                  <MenuRow
                    icon="lock"
                    label={w(l3('Mobile & PIN sign-in', 'मोबाईल आणि पिन लॉगिन', 'मोबाइल और पिन साइन इन'))}
                    onClick={() => {
                      setOpen(null);
                      setPinMsg(null);
                      setPinOpen(true);
                    }}
                  />
                )}
                {authSession?.is_demo && (
                  <MenuRow
                    icon="sliders"
                    label={w(l3('Demo tools', 'डेमो साधने', 'डेमो टूल'))}
                    onClick={() => {
                      setOpen(null);
                      setDemoToolsOpen(true);
                    }}
                  />
                )}
                <Link
                  to="/"
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-sm px-3 text-sm font-semibold text-ink hover:bg-soil-tint"
                >
                  <Icon name="sprout" className="h-5 w-5 text-ink-muted" />
                  {w(l3('About ShelfZero', 'ShelfZero बद्दल', 'ShelfZero के बारे में'))}
                </Link>
                <MenuRow
                  icon="logout"
                  tone="danger"
                  label={w(l3('Sign out', 'बाहेर पडा', 'बाहर निकलें'))}
                  onClick={() => {
                    setOpen(null);
                    logoutFarmer();
                    navigate('/login', { replace: true });
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={switchOpen}
        onClose={() => setSwitchOpen(false)}
        title={w(l3('Switch demo account', 'डेमो खाते बदला', 'डेमो खाता बदलें'))}
        maxWidthClass="max-w-2xl"
      >
        <div className="relative overflow-y-auto p-5 sm:p-6">
          <div className="absolute right-4 top-4 z-10">
            <ModalCloseButton onClick={() => setSwitchOpen(false)} />
          </div>
          <DemoExplorerPanel onSuccess={() => setSwitchOpen(false)} />
        </div>
      </Modal>
      <DemoTools open={demoToolsOpen} onClose={() => setDemoToolsOpen(false)} />
      <Modal
        open={pinOpen}
        onClose={() => !pinBusy && setPinOpen(false)}
        title={w(l3('Mobile & PIN sign-in', 'मोबाईल आणि पिन लॉगिन', 'मोबाइल और पिन साइन इन'))}
        maxWidthClass="max-w-md"
      >
        <div data-no-translate="true" className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3 border-b border-border/60 pb-3">
            <div>
              <h2 className="font-heading text-lg font-bold text-ink">
                {w(l3('Mobile & PIN sign-in', 'मोबाईल आणि पिन लॉगिन', 'मोबाइल और पिन साइन इन'))}
              </h2>
              <p className="mt-0.5 text-sm text-ink-muted">
                {w(l3('Add or update your 6-digit PIN for quick sign-in.', 'जलद लॉगिनसाठी ६ अंकी पिन सेट किंवा बदला.', 'त्वरित साइन इन के लिए 6 अंकों का पिन सेट या बदलें।'))}
              </p>
            </div>
            <ModalCloseButton onClick={() => setPinOpen(false)} />
          </div>
          {pinMsg && (
            <div
              role="status"
              className={`mb-3 rounded-sm border px-3 py-2 text-sm font-semibold ${
                pinMsg.ok ? 'border-moss/40 bg-moss-tint text-moss-dark' : 'border-brick/40 bg-brick-tint text-brick'
              }`}
            >
              {pinMsg.text}
            </div>
          )}
          <form onSubmit={(e) => void handleSavePin(e)} className="space-y-3">
            <label className="block text-sm font-bold text-ink">
              {w(l3('Mobile number', 'मोबाईल नंबर', 'मोबाइल नंबर'))}
              <input
                type="tel"
                inputMode="tel"
                value={pinPhone}
                onChange={(e) => setPinPhone(e.target.value.replace(/\D+/g, '').slice(0, 12))}
                placeholder="9876543210"
                className="mt-1 min-h-[46px] w-full rounded-sm border border-border-strong bg-surface px-3 text-base font-normal text-ink"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-bold text-ink">
                {w(l3('6-digit PIN', '६ अंकी पिन', '6 अंकों का पिन'))}
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinVal}
                  onChange={(e) => setPinVal(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="mt-1 min-h-[46px] w-full rounded-sm border border-border-strong bg-surface px-3 text-base tracking-[0.25em] text-ink"
                />
              </label>
              <label className="block text-sm font-bold text-ink">
                {w(l3('Confirm PIN', 'पिन पुन्हा टाका', 'पिन दोहराएँ'))}
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  placeholder="••••••"
                  className="mt-1 min-h-[46px] w-full rounded-sm border border-border-strong bg-surface px-3 text-base tracking-[0.25em] text-ink"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPinOpen(false)}
                className="min-h-[42px] rounded-sm border border-border-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-soil-tint"
              >
                {w(l3('Close', 'बंद करा', 'बंद करें'))}
              </button>
              <button
                type="submit"
                disabled={pinBusy}
                className="min-h-[42px] rounded-sm bg-moss px-4 text-sm font-semibold text-on-moss hover:bg-moss-dark disabled:opacity-60"
              >
                {pinBusy ? w(l3('Saving...', 'जतन होत आहे...', 'सहेजा जा रहा है...')) : w(l3('Save PIN', 'पिन जतन करा', 'पिन सहेजें'))}
              </button>
            </div>
          </form>
        </div>
      </Modal>
    </header>
  );
};
