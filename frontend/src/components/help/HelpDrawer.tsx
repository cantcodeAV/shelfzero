import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { l3, useWords } from '../../lib/words';
import { ROLE_NAV, SERVICES_ITEM } from '../layout/nav';
import { CallCard, Drawer, Icon, Listen, ModalCloseButton, buttonClass } from '../ui';
import { HOW_IT_WORKS, STAY_SAFE } from './howItWorks';
import { ShowPathAgain } from '../guide/PathBar';
import { useNearestFpo } from './useNearestFpo';
import { VoiceAssistant } from './VoiceAssistant';

const HelpBody: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { productRole, authConfig, setAssumptionsOpen } = useShelfZeroState();
  const { w, num, km } = useWords();
  const location = useLocation();
  const fpo = useNearestFpo();
  const nav = ROLE_NAV[productRole];
  const here = [...nav.main, ...nav.more].find((i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`));
  const steps = HOW_IT_WORKS[productRole];
  const farmer = productRole === 'farmer';
  const helpline = authConfig?.helpline_phone;

  return (
    <div data-no-translate="true" className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 className="text-xl font-extrabold">{w(l3('Help', 'मदत', 'मदद'))}</h2>
        <ModalCloseButton onClick={onClose} label={w(l3('Close', 'बंद करा', 'बंद करें'))} />
      </div>

      <div className="flex-1 space-y-8 overflow-y-auto bg-bg px-5 py-6">
        {farmer && <VoiceAssistant onLeave={onClose} />}

        {((farmer && fpo) || helpline) && (
          <section>
            <h3 className="mb-3 text-lg font-bold">{w(l3('Talk to a person', 'माणसाशी बोला', 'किसी से बात करें'))}</h3>
            <div className="space-y-2.5">
              {helpline && (
                <CallCard
                  icon="help"
                  name={w(l3('ShelfZero helpline', 'ShelfZero मदत क्रमांक', 'ShelfZero हेल्पलाइन'))}
                  role={w(l3('For any question', 'कोणत्याही प्रश्नासाठी', 'किसी भी सवाल के लिए'))}
                  phone={helpline}
                />
              )}
              {farmer && fpo && (
                <CallCard
                  icon="users"
                  name={fpo.name}
                  role={w(l3('Farmer company near you, {d} away', 'तुमच्या जवळची शेतकरी कंपनी, {d} अंतर', 'आपके पास की किसान कंपनी, {d} दूर'), {
                    d: km(fpo.distance_km),
                  })}
                  phone={fpo.phone}
                />
              )}
            </div>
          </section>
        )}

        {here && (
          <section className="rounded-md bg-surface px-4 py-3.5">
            <p className="text-sm text-ink-muted">{w(l3('You are here', 'तुम्ही इथे आहात', 'आप यहाँ हैं'))}</p>
            <p className="text-base font-bold">{w(here.label)}</p>
            <p className="text-sm">{w(here.about)}</p>
          </section>
        )}

        <section>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-lg font-bold">{w(l3('How it works', 'हे कसे चालते', 'यह कैसे काम करता है'))}</h3>
            <Listen compact text={steps.map((s) => `${w(s.title)}. ${w(s.text)}`).join(' ')} />
          </div>
          <ol className="space-y-4">
            {steps.map((s, i) => (
              <li key={s.title.en} className="flex gap-3.5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-moss-tint text-moss">
                  <Icon name={s.icon} className="h-6 w-6" />
                </span>
                <div>
                  <p className="text-base font-bold">
                    {num(i + 1)}. {w(s.title)}
                  </p>
                  <p className="text-sm text-ink-muted">{w(s.text)}</p>
                </div>
              </li>
            ))}
          </ol>
          <ShowPathAgain className="mt-3" />
        </section>

        {farmer && (
          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold">{w(l3('Stay safe', 'सुरक्षित रहा', 'सुरक्षित रहें'))}</h3>
              <Listen compact text={STAY_SAFE.map((s) => w(s)).join(' ')} />
            </div>
            <ul className="space-y-2.5">
              {STAY_SAFE.map((s) => (
                <li key={s.en} className="flex gap-3 text-sm">
                  <Icon name="shield" className="mt-0.5 h-5 w-5 shrink-0 text-moss" />
                  <span>{w(s)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="grid gap-2 border-t border-border bg-surface px-5 py-4">
        <Link to="/services" onClick={onClose} className={buttonClass({ fullWidth: true })}>
          <Icon name="grid" className="h-5 w-5" />
          {w(SERVICES_ITEM.label)}
        </Link>
        <button
          type="button"
          onClick={() => {
            onClose();
            setAssumptionsOpen(true);
          }}
          className="min-h-[44px] text-sm font-semibold text-ink-muted hover:text-ink"
        >
          {w(l3('Where our numbers come from', 'आमचे आकडे कुठून येतात', 'हमारे आँकड़े कहाँ से आते हैं'))}
        </button>
      </div>
    </div>
  );
};

/** One help panel for the whole app. Opens over the page, so nobody loses their place. */
export const HelpDrawer: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { w } = useWords();
  return (
    <Drawer open={open} onClose={onClose} title={w(l3('Help', 'मदत', 'मदद'))} maxWidthClass="max-w-md">
      <HelpBody onClose={onClose} />
    </Drawer>
  );
};
