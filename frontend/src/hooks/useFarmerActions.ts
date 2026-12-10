import { useCallback, useState } from 'react';
import { useShelfZeroContext } from '../context/ShelfZeroContext';
import type { FarmerLanguage, LotCreateRequest } from '../types/shelfzero';

export function useFarmerActions() {
  const { lots, whatsappMessages, kpis, createLot, createPresetSmallholders, approveRescue } =
    useShelfZeroContext();
  const [language, setLanguage] = useState<FarmerLanguage>('mr');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const logHarvest = useCallback(
    async (payload: LotCreateRequest) => {
      setSubmitting(true);
      setError(null);
      try {
        return await createLot(payload);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to log harvest lot');
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [createLot],
  );

  const approveWhatsAppRescue = useCallback(
    async (lotId: string, tier: 1 | 2 | 3 | 4 = 1) => {
      setSubmitting(true);
      setError(null);
      try {
        return await approveRescue(lotId, tier);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to approve rescue');
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [approveRescue],
  );

  const speakText = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === 'mr' ? 'mr-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      window.speechSynthesis.speak(utterance);
    },
    [language],
  );

  const logPresetSmallholders = useCallback(
    async (mode: 'mixed_corridor' | 'tomato_cluster' = 'mixed_corridor') => {
      setSubmitting(true);
      setError(null);
      try {
        return await createPresetSmallholders(mode);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to log preset lots');
        return null;
      } finally {
        setSubmitting(false);
      }
    },
    [createPresetSmallholders],
  );

  return {
    language,
    setLanguage,
    lots,
    whatsappMessages,
    kpis,
    submitting,
    error,
    logHarvest,
    logPresetSmallholders,
    approveWhatsAppRescue,
    speakText,
  };
}
