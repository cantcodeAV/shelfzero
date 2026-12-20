import React, { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Button, EmptyState, Icon, Listen, PageHeader, SkeletonCard, ToastBanner, buttonClass } from '../../components/ui';
import { useCrop, useLive } from '../../lib/crops';
import { GRADE } from '../../lib/cropWords';
import { l3, useWords } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';

const FAILED = l3('It did not work. Please try again.', 'झाले नाही. पुन्हा प्रयत्न करा.', 'नहीं हुआ। फिर कोशिश करें।');

/** The crop's record to show a buyer: a QR code, what it shows, and proof that nothing was changed. */
export const RecordPage: React.FC = () => {
  const { lotId = '' } = useParams();
  const { w, cropWeight, dayIn, num } = useWords();
  const { data: crop, failed, reload } = useCrop(lotId);
  const load = useCallback(() => shelfZeroApi.getEnrichedPassport(lotId), [lotId]);
  const { data: record, reload: reloadRecord } = useLive(load);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<boolean | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const link = `${window.location.origin}/public/verify/${encodeURIComponent(lotId)}`;

  if (!crop)
    return (
      <div className="sz-flow !max-w-2xl">
        {failed ? (
          <EmptyState title={w(l3('This record could not be opened', 'ही नोंद उघडता आली नाही', 'यह रिकॉर्ड नहीं खुल सका'))} action={<Button variant="primary" onClick={() => void reload()}>{w(l3('Try again', 'पुन्हा प्रयत्न करा', 'फिर कोशिश करें'))}</Button>} />
        ) : (
          <SkeletonCard />
        )}
      </div>
    );

  const consent = record?.farmer_identity.consent;
  const setConsent = async (name: boolean, village: boolean) => {
    setSaving(true);
    setNote(null);
    try {
      await shelfZeroApi.updatePassportConsent(lotId, { share_farmer_name: name, share_village: village });
      await reloadRecord();
    } catch {
      setNote({ ok: false, text: w(FAILED) });
    } finally {
      setSaving(false);
    }
  };
  const check = async () => {
    setChecking(true);
    setNote(null);
    try {
      setChecked((await shelfZeroApi.auditPassport(lotId, false)).chain_valid);
    } catch {
      setNote({ ok: false, text: w(FAILED) });
    } finally {
      setChecking(false);
    }
  };
  const share = async () => {
    const text = w(l3('Record of {what}', '{what} ची नोंद', '{what} का रिकॉर्ड'), { what: cropWeight(crop.crop, crop.qty_q) });
    try {
      if (navigator.share) await navigator.share({ title: text, url: link });
      else {
        await navigator.clipboard.writeText(link);
        setNote({ ok: true, text: w(l3('Link copied. Paste it in a message.', 'लिंक कॉपी झाली. मेसेजमध्ये पेस्ट करा.', 'लिंक कॉपी हो गया। मैसेज में पेस्ट करें।')) });
      }
    } catch {
      // The person closed the share window.
    }
  };
  const toggle = (label: string, on: boolean, flip: () => void) => (
    <button type="button" role="switch" aria-checked={on} disabled={saving || !record} onClick={flip} className="flex min-h-[56px] w-full items-center justify-between gap-4 text-left text-base font-semibold disabled:opacity-60">
      <span>{label}</span>
      <span className="flex items-center gap-2.5">
        <span className="text-sm text-ink-muted">{on ? w(l3('Shown', 'दिसते', 'दिखता है')) : w(l3('Hidden', 'लपवले', 'छिपा है'))}</span>
        <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? 'bg-moss' : 'bg-border-strong'}`}>
          <span className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-surface transition-transform ${on ? 'translate-x-6' : ''}`} />
        </span>
      </span>
    </button>
  );

  return (
    <div data-no-translate="true" className="sz-flow !max-w-2xl">
      <PageHeader
        backTo={`/crop/${lotId}`}
        backLabel={w(l3('Back', 'मागे', 'पीछे'))}
        title={w(l3('Crop record', 'पिकाची नोंद', 'फसल का रिकॉर्ड'))}
        subtitle={[cropWeight(crop.crop, crop.qty_q), GRADE[crop.grade] && w(GRADE[crop.grade]), crop.harvest_ts && w(l3('Picked {day}', 'काढणी: {day}', 'तुड़ाई: {day}'), { day: dayIn(crop.harvest_ts) })].filter(Boolean).join(' · ')}
      />
      {note && <ToastBanner tone={note.ok ? 'success' : 'warn'} message={note.text} onDismiss={() => setNote(null)} />}

      <section className="sz-card p-4 text-center sm:p-6">
        <div className="mx-auto w-fit rounded-md border border-border bg-white p-4">
          <QRCodeSVG value={link} size={208} title={w(l3('QR code of this crop', 'या पिकाचा QR कोड', 'इस फसल का QR कोड'))} />
        </div>
        <p className="mx-auto mt-4 max-w-md text-base">
          {w(l3('Show this to a buyer. They scan it with a phone and see where the crop is from and how it was kept.', 'हा खरेदीदाराला दाखवा. ते फोनने स्कॅन करून पीक कुठले आहे आणि कसे ठेवले ते पाहतात.', 'इसे खरीदार को दिखाएँ। वे फ़ोन से स्कैन करके देखते हैं कि फसल कहाँ की है और कैसे रखी गई।'))}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2.5">
          <Button variant="primary" onClick={() => void share()}>{w(l3('Share', 'शेअर करा', 'शेयर करें'))}</Button>
          <a href={link} target="_blank" rel="noreferrer" className={buttonClass()}>{w(l3('See what they see', 'त्यांना काय दिसते ते पहा', 'देखें उन्हें क्या दिखता है'))}</a>
        </div>
      </section>

      <section className="sz-card p-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">{w(l3('You decide what others see', 'इतरांना काय दिसावे ते तुम्ही ठरवा', 'दूसरों को क्या दिखे, आप तय करें'))}</h2>
            <p className="mt-1 text-base text-ink-muted">{w(l3('Your phone number and money are never shown.', 'तुमचा फोन नंबर आणि पैसे कधीच दाखवले जात नाहीत.', 'आपका फ़ोन नंबर और पैसे कभी नहीं दिखाए जाते।'))}</p>
          </div>
          <Listen compact text={w(l3('You decide what others see. Your phone number and money are never shown.', 'इतरांना काय दिसावे ते तुम्ही ठरवा. तुमचा फोन नंबर आणि पैसे कधीच दाखवले जात नाहीत.', 'दूसरों को क्या दिखे, आप तय करें। आपका फ़ोन नंबर और पैसे कभी नहीं दिखाए जाते।'))} />
        </div>
        <div className="mt-3 divide-y divide-border">
          {toggle(w(l3('My name', 'माझे नाव', 'मेरा नाम')), Boolean(consent?.share_farmer_name), () => void setConsent(!consent?.share_farmer_name, Boolean(consent?.share_village)))}
          {toggle(w(l3('My village', 'माझे गाव', 'मेरा गाँव')), Boolean(consent?.share_village), () => void setConsent(Boolean(consent?.share_farmer_name), !consent?.share_village))}
        </div>
      </section>

      <section className="sz-card p-4 sm:p-6">
        <h2 className="text-xl font-bold">{w(l3('Was anything changed later?', 'नंतर काही बदलले का?', 'क्या बाद में कुछ बदला गया?'))}</h2>
        <p className="mt-1 text-base text-ink-muted">{w(l3('Every step of this crop is locked when it is written. This check finds any change.', 'या पिकाची प्रत्येक पायरी लिहिताच लॉक होते. कोणताही बदल या तपासणीत कळतो.', 'इस फसल का हर कदम लिखते ही लॉक हो जाता है। कोई भी बदलाव इस जाँच में पता चलता है।'))}</p>
        {checked !== null && (
          <p className={`mt-3 flex items-start gap-2 text-base font-bold ${checked ? 'text-moss' : 'text-brick'}`}>
            <Icon name={checked ? 'check' : 'alert'} className="mt-0.5 h-5 w-5 shrink-0" />
            {checked
              ? w(l3('All good. Nothing was changed in {n} entries.', 'सर्व ठीक. {n} नोंदींमध्ये काहीही बदललेले नाही.', 'सब ठीक। {n} प्रविष्टियों में कुछ नहीं बदला।'), { n: num(record?.structured_events.length ?? 0) })
              : w(l3('Something does not match. Call your farmer company before you sell with this record.', 'काहीतरी जुळत नाही. या नोंदीने विकण्याआधी शेतकरी कंपनीला फोन करा.', 'कुछ मेल नहीं खाता। इस रिकॉर्ड से बेचने से पहले किसान कंपनी को फ़ोन करें।'))}
          </p>
        )}
        <Button className="mt-4" loading={checking} onClick={() => void check()}>{w(l3('Check now', 'आता तपासा', 'अभी जाँचें'))}</Button>
      </section>

      <Link to={`/passport/${lotId}?full=1`} className="inline-flex min-h-[44px] items-center gap-2 text-base font-semibold text-ink-muted underline underline-offset-4 hover:text-ink">
        {w(l3('See every detail of this record', 'या नोंदीचे सर्व तपशील पहा', 'इस रिकॉर्ड की हर जानकारी देखें'))}
      </Link>
    </div>
  );
};
