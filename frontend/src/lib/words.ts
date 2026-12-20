import { useMemo } from 'react';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import type { FarmerLanguage } from '../types/shelfzero';
import { toDevanagariDigits } from '../utils/i18n';

/** One sentence in all three languages. Always whole sentences, never joined word by word. */
export interface L3 {
  en: string;
  mr: string;
  hi: string;
}

export const l3 = (en: string, mr: string, hi: string): L3 => ({ en, mr, hi });

const LOCALE: Record<FarmerLanguage, string> = { en: 'en-IN', mr: 'mr-IN', hi: 'hi-IN' };

const CROP: Record<string, L3> = {
  tomato: l3('Tomato', 'टोमॅटो', 'टमाटर'),
  onion: l3('Onion', 'कांदा', 'प्याज'),
  potato: l3('Potato', 'बटाटा', 'आलू'),
};

export interface Words {
  lang: FarmerLanguage;
  /** Pick the sentence for the chosen language and fill {name} slots. */
  w: (text: L3, slots?: Record<string, string | number>) => string;
  num: (n: number | string) => string;
  money: (inr: number) => string;
  weight: (quintals: number) => string;
  crop: (crop: string) => string;
  /** "6 quintal tomato" */
  cropWeight: (crop: string, quintals: number) => string;
  km: (n: number) => string;
  /** Freshness left in words: "about 3 days". */
  timeLeft: (hours: number) => string;
  /** Today, Tomorrow, or 21 Dec. */
  day: (iso?: string | null) => string;
  /** The same, for the middle of a sentence: today, tomorrow, 21 Dec. */
  dayIn: (iso?: string | null) => string;
  /** Today, 6:00 am */
  dayTime: (iso?: string | null) => string;
}

export function makeWords(lang: FarmerLanguage): Words {
  const digits = (s: string) => (lang === 'en' ? s : toDevanagariDigits(s));
  const w: Words['w'] = (text, slots) => {
    const raw = text[lang] || text.en;
    if (!slots) return raw;
    return raw.replace(/\{(\w+)\}/g, (_, k: string) => (slots[k] === undefined ? '' : String(slots[k])));
  };
  const num: Words['num'] = (n) => digits(String(n));
  const money: Words['money'] = (inr) => {
    const r = Math.round(inr);
    return `${r < 0 ? '-' : ''}₹${digits(Math.abs(r).toLocaleString('en-IN'))}`;
  };
  const trim = (q: number) => String(Math.round(q * 10) / 10);
  const weight: Words['weight'] = (q) =>
    w(l3('{q} quintal', '{q} क्विंटल', '{q} क्विंटल'), { q: num(trim(q)) });
  const crop: Words['crop'] = (c) => {
    const found = CROP[(c || '').toLowerCase()];
    return found ? w(found) : c;
  };
  const day: Words['day'] = (iso) => {
    if (!iso) return '';
    const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
    if (Number.isNaN(d.getTime())) return iso;
    const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((start(d) - start(new Date())) / 86400000);
    if (diff === 0) return w(l3('Today', 'आज', 'आज'));
    if (diff === 1) return w(l3('Tomorrow', 'उद्या', 'कल'));
    if (diff === -1) return w(l3('Yesterday', 'काल', 'बीता कल'));
    return digits(d.toLocaleDateString(LOCALE[lang], { day: 'numeric', month: lang === 'en' ? 'short' : 'long' }));
  };
  return {
    lang,
    w,
    num,
    money,
    weight,
    crop,
    cropWeight: (c, q) => `${weight(q)} ${lang === 'en' ? crop(c).toLowerCase() : crop(c)}`,
    km: (n) => w(l3('{n} km', '{n} किमी', '{n} किमी'), { n: num(Math.round(n)) }),
    timeLeft: (hours) => {
      const h = Math.max(0, hours);
      if (h < 1) return w(l3('no time left', 'वेळ संपली', 'समय समाप्त'));
      if (h < 36) return w(l3('about {n} hours', 'सुमारे {n} तास', 'लगभग {n} घंटे'), { n: num(Math.round(h)) });
      return w(l3('about {n} days', 'सुमारे {n} दिवस', 'लगभग {n} दिन'), { n: num(Math.round(h / 24)) });
    },
    day,
    dayIn: (iso) => (/\d/.test(day(iso)) ? day(iso) : day(iso).toLowerCase()),
    dayTime: (iso) => {
      if (!iso) return '';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      const t = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
      const [clock, ap] = t.split(' ');
      const am = /a/i.test(ap ?? '');
      const part = am
        ? w(l3('{t} am', 'सकाळी {t}', 'सुबह {t}'), { t: digits(clock) })
        : d.getHours() >= 17
          ? w(l3('{t} pm', 'संध्याकाळी {t}', 'शाम {t}'), { t: digits(clock) })
          : w(l3('{t} pm', 'दुपारी {t}', 'दोपहर {t}'), { t: digits(clock) });
      return `${day(iso)}, ${part}`;
    },
  };
}

export function useWords(): Words {
  const { language } = useSiteLanguage();
  return useMemo(() => makeWords(language), [language]);
}
