import React from 'react';
import { useFarmerActions } from '../hooks';

export const FarmerLitePage: React.FC = () => {
  const { language, setLanguage, whatsappMessages, kpis, submitting, approveWhatsAppRescue } =
    useFarmerActions();

  return (
    <section data-route="/farmer">
      <h2>/farmer — Headless Placeholder</h2>
      <div>
        <button onClick={() => setLanguage('mr')}>मराठी</button>{' '}
        <button onClick={() => setLanguage('hi')}>हिंदी</button>{' '}
        <button onClick={() => setLanguage('en')}>English</button> (Active: {language})
      </div>
      {whatsappMessages.map((msg) => (
        <div key={msg.msg_id}>
          <p>
            [{msg.direction}] {language === 'mr' ? msg.message_mr : language === 'hi' ? msg.message_hi : msg.message_en}
          </p>
          {!msg.approved && msg.direction === 'OUTBOUND' && (
            <button disabled={submitting} onClick={() => void approveWhatsAppRescue(msg.lot_id, 1)}>
              Reply 1 (Approve Tier 1 Rescue)
            </button>
          )}
        </div>
      ))}
      <pre>{JSON.stringify({ loss_avoided_inr: kpis?.loss_avoided_inr, messages: whatsappMessages.length }, null, 2)}</pre>
    </section>
  );
};
