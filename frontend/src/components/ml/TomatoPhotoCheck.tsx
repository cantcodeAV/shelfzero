import React, { useRef, useState } from 'react';
import { Icon } from '../ui/Icon';
import { shelfZeroApi } from '../../services/api';
import { fmtDigits } from '../../utils/farmerTranslations';
import type { FarmerLanguage, TomatoPhotoAssessResponse } from '../../types/shelfzero';

/* Tomato photo check backed by tomato-r3b-v1 (POST /api/ml/vision/assess).
   The model is good at unripe vs ripe on phone photos, but its damage (reject) detection failed on one independent
   photo set, so the result always carries a "check by hand" reminder and is never shown as proof of good quality. */

const COPY: Record<
  FarmerLanguage,
  {
    title: string;
    subtitle: string;
    experimentalBadge: string;
    inspectionRequired: string;
    uncertainBadge: string;
    button: string;
    checking: string;
    classes: Record<'unripe' | 'ripe' | 'reject', string>;
    sure: string;
    caution: string;
    failed: string;
    unavailable: string;
  }
> = {
  mr: {
    title: 'टोमॅटोचा फोटो तपासा',
    subtitle: 'एका टोमॅटोचा जवळून फोटो घ्या',
    experimentalBadge: 'प्रायोगिक · फक्त मॉडेल मदत (अंतिम प्रतवारी नाही)',
    inspectionRequired: 'प्रत्यक्ष मानवी तपासणी आवश्यक (अन्न सुरक्षा मंजुरी नाही)',
    uncertainBadge: 'अनिश्चित अंदाज — हाताने व डोळ्याने तपासा',
    button: 'फोटो घ्या किंवा निवडा',
    checking: 'तपासत आहे...',
    classes: { unripe: 'कच्चा (अजून पिकलेला नाही)', ripe: 'पिकलेला', reject: 'खराब किंवा नाकारण्याजोगा' },
    sure: 'मॉडेल अंदाज',
    caution: 'मऊ डाग, बुरशी किंवा वास असल्यास फोटो काहीही सांगो, टोमॅटो वेगळा ठेवा आणि प्रत्यक्ष तपासणी करा.',
    failed: 'फोटो तपासता आला नाही. विक्रीपूर्वी हाताने तपासणी करा.',
    unavailable: 'फोटो तपासणी सध्या उपलब्ध नाही. विक्रीपूर्वी प्रत्यक्ष तपासणी आवश्यक आहे.',
  },
  hi: {
    title: 'टमाटर की फोटो जांचें',
    subtitle: 'एक टमाटर की पास से फोटो लें',
    experimentalBadge: 'प्रायोगिक · केवल मॉडल सहायता (सत्यापित ग्रेड नहीं)',
    inspectionRequired: 'भौतिक निरीक्षण आवश्यक (खाद्य सुरक्षा स्वीकृति नहीं)',
    uncertainBadge: 'अनिश्चित परिणाम — हाथ से जांच जरूरी है',
    button: 'फोटो लें या चुनें',
    checking: 'जांच हो रही है...',
    classes: { unripe: 'कच्चा (अभी पका नहीं)', ripe: 'पका हुआ', reject: 'खराब या अस्वीकार योग्य' },
    sure: 'मॉडेल विश्वास',
    caution: 'नरम धब्बे, फफूंद या बदबू हो तो फोटो जो भी कहे, टमाटर अलग रखें और हाथ से जांच करें।',
    failed: 'फोटो जांच नहीं हो सकी। कृपया भौतिक जांच से पुष्टि करें।',
    unavailable: 'फोटो जांच अभी उपलब्ध नहीं है। बेचने से पहले हाथ से जांच करें।',
  },
  en: {
    title: 'Check a Tomato Photo',
    subtitle: 'Take a close photo of one tomato',
    experimentalBadge: 'Experimental · Model-Assisted Only (Not a Verified Grade)',
    inspectionRequired: 'Manual inspection required (cannot authorize food or feed safety)',
    uncertainBadge: 'Uncertain prediction — inspect batch physically',
    button: 'Take or choose a photo',
    checking: 'Checking...',
    classes: { unripe: 'Unripe (not ready yet)', ripe: 'Ripe (visual cue)', reject: 'Damaged or reject' },
    sure: 'Model confidence',
    caution: 'If you see soft spots, mould or a bad smell, set the tomato aside whatever the photo check says.',
    failed: 'Could not check the photo. Inspect produce manually before grading or selling.',
    unavailable: 'Photo model unavailable right now — rely on physical hand inspection before grading or selling.',
  },
};

const LEGACY: Record<string, 'unripe' | 'ripe' | 'reject'> = { raw: 'unripe', half_ripe: 'unripe', rotten: 'reject' };

export const TomatoPhotoCheck: React.FC<{ language: FarmerLanguage }> = ({ language }) => {
  const t = COPY[language];
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TomatoPhotoAssessResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? '');
      setPreview(dataUrl);
      setBusy(true);
      try {
        const res = await shelfZeroApi.assessTomatoPhoto(dataUrl.split(',', 2)[1] ?? '');
        if (!res.available) setError(t.unavailable);
        else setResult(res);
      } catch {
        setError(t.failed);
      } finally {
        setBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const cls = result?.predicted_class ? LEGACY[result.predicted_class] ?? (result.predicted_class as 'unripe' | 'ripe' | 'reject') : null;
  const tone =
    cls === 'reject' ? 'bg-brick-tint text-brick' : cls === 'ripe' ? 'bg-moss-tint text-moss' : 'bg-ochre-tint text-ochre';

  return (
    <div className="rounded-sm border border-border bg-bg p-4" data-testid="tomato-photo-check">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-soil">{t.title}</h2>
          <p className="text-sm text-ink-muted">{t.subtitle}</p>
        </div>
        <span className="rounded-full border border-ochre/40 bg-ochre-tint px-2.5 py-0.5 text-[11px] font-semibold text-ochre">
          {t.experimentalBadge}
        </span>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-soil px-5 text-base font-semibold text-surface hover:bg-soil-dark disabled:opacity-50"
        >
          <Icon name="eye" className="h-5 w-5" />
          <span>{busy ? t.checking : t.button}</span>
        </button>
        {preview && <img src={preview} alt="" className="h-20 w-20 rounded-sm border border-border object-cover" />}
        {result && cls && (
          <div className="flex flex-col gap-1">
            <span className={`w-fit rounded-full px-3 py-1 text-base font-semibold ${tone}`}>{t.classes[cls]}</span>
            <span className="text-sm text-ink-muted tabular-nums">
              {t.sure}: {fmtDigits(Math.round((result.confidence ?? 0) * 100), language)}%
              {result.uncertain ? ` · ${t.uncertainBadge}` : ''}
            </span>
          </div>
        )}
      </div>
      <p className="mt-2.5 text-xs font-semibold text-ink-muted">{t.inspectionRequired}</p>
      {result && <p className="mt-2 text-sm font-medium text-ochre">{t.caution}</p>}
      {error && <p className="mt-2 text-sm font-medium text-brick">{error}</p>}
    </div>
  );
};
