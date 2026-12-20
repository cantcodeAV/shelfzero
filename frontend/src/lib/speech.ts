import { useCallback, useEffect, useRef, useState } from 'react';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import type { FarmerLanguage } from '../types/shelfzero';

const hasSpeech = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

const LOCALE: Record<FarmerLanguage, string> = { en: 'en-IN', mr: 'mr-IN', hi: 'hi-IN' };

/** Indian voices first. Hindi voices read Marathi text well, so they stand in when no Marathi voice exists. */
const VOICE_ORDER: Record<FarmerLanguage, string[]> = {
  en: ['en-in', 'en-gb', 'en'],
  mr: ['mr', 'hi'],
  hi: ['hi', 'mr'],
};

/** Browser-made voices ("Natural", "Google") sound far more human than the older ones built into Windows. */
const voiceQuality = (v: SpeechSynthesisVoice) => (/natural/i.test(v.name) ? 2 : /google/i.test(v.name) ? 1 : 0);

function pickVoice(lang: FarmerLanguage): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  for (const code of VOICE_ORDER[lang]) {
    const hits = voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(code));
    if (hits.length) return hits.reduce((best, v) => (voiceQuality(v) > voiceQuality(best) ? v : best));
  }
  return null;
}

/** Chrome loads its voices late. Speaking before that uses the American default voice. */
function whenVoicesReady(): Promise<void> {
  const synth = window.speechSynthesis;
  if (synth.getVoices().length > 0) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timer);
      synth.removeEventListener?.('voiceschanged', done);
      resolve();
    };
    const timer = window.setTimeout(done, 1500);
    synth.addEventListener?.('voiceschanged', done);
  });
}

let speechTurn = 0;

/** Reads text aloud with the best Indian voice on this device. The only place the app should speak from. */
export async function speakText(text: string, lang: FarmerLanguage, onDone?: () => void): Promise<void> {
  if (!hasSpeech() || !text.trim()) {
    onDone?.();
    return;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const turn = ++speechTurn;
  await whenVoicesReady();
  if (turn !== speechTurn) {
    onDone?.(); // stopped, or something newer is being read
    return;
  }
  const voice = pickVoice(lang);
  // One sentence at a time: Chrome cuts its online voices off after about 15 seconds.
  const parts = text.replace(/([.!?।])\s+/g, '$1\n').split('\n').filter((p) => p.trim());
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? LOCALE[lang];
    u.rate = 0.92;
    if (i === parts.length - 1) u.onend = () => onDone?.();
    u.onerror = () => onDone?.();
    synth.speak(u);
  });
}

export function stopSpeaking(): void {
  speechTurn += 1;
  if (hasSpeech()) window.speechSynthesis.cancel();
}

/** Reads text aloud in the language chosen for the site. */
export function useSpeech() {
  const { language } = useSiteLanguage();
  const [speaking, setSpeaking] = useState(false);
  const mine = useRef(0);
  const [voicesReady, setVoicesReady] = useState(() => hasSpeech() && window.speechSynthesis.getVoices().length > 0);

  useEffect(() => {
    if (!hasSpeech()) return;
    const onVoices = () => setVoicesReady(window.speechSynthesis.getVoices().length > 0);
    onVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', onVoices);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!hasSpeech() || !text.trim()) return;
      const id = ++mine.current;
      setSpeaking(true);
      void speakText(text, language, () => {
        if (mine.current === id) setSpeaking(false);
      });
    },
    [language],
  );

  const stop = useCallback(() => {
    stopSpeaking();
    setSpeaking(false);
  }, []);

  /** False when this device has no voice for the chosen language, so the button can be hidden. */
  const available = hasSpeech() && (!voicesReady || pickVoice(language) !== null);

  return { speak, stop, speaking, available };
}
