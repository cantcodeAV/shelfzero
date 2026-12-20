import { useCallback, useEffect, useState } from 'react';
import { useSiteLanguage } from '../components/common/GlobalLanguageTranslator';
import type { FarmerLanguage } from '../types/shelfzero';

const hasSpeech = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Best installed voice. Hindi voices read Marathi text well, so they stand in when no Marathi voice exists. */
function pickVoice(lang: FarmerLanguage): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const order = lang === 'mr' ? ['mr', 'hi'] : lang === 'hi' ? ['hi', 'mr'] : ['en-IN', 'en'];
  for (const code of order) {
    const hit = voices.find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(code.toLowerCase()));
    if (hit) return hit;
  }
  return null;
}

export function stopSpeaking(): void {
  if (hasSpeech()) window.speechSynthesis.cancel();
}

/** Reads text aloud in the language chosen for the site. */
export function useSpeech() {
  const { language } = useSiteLanguage();
  const [speaking, setSpeaking] = useState(false);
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
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(language);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? (language === 'mr' ? 'mr-IN' : language === 'hi' ? 'hi-IN' : 'en-IN');
      u.rate = 0.92;
      u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(u);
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
