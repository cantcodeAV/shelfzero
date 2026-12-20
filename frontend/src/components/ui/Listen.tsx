import React, { useEffect } from 'react';
import { stopSpeaking, useSpeech } from '../../lib/speech';
import { l3, useWords } from '../../lib/words';
import { Icon } from './Icon';

interface ListenProps {
  text: string;
  compact?: boolean;
  className?: string;
}

/** Reads a sentence aloud, for people who prefer to listen. */
export const Listen: React.FC<ListenProps> = ({ text, compact = false, className = '' }) => {
  const { speak, stop, speaking, available } = useSpeech();
  const { w } = useWords();

  // A new question on the screen: stop reading the old one.
  useEffect(() => stopSpeaking, [text]);

  if (!available) return null;
  const label = speaking ? w(l3('Stop', 'थांबवा', 'रोकें')) : w(l3('Listen', 'ऐका', 'सुनें'));
  return (
    <button
      type="button"
      onClick={() => (speaking ? stop() : speak(text))}
      aria-label={label}
      aria-pressed={speaking}
      className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full border border-border-strong bg-surface text-sm font-semibold text-soil transition-colors hover:bg-soil-tint ${
        compact ? 'w-11' : 'px-4'
      } ${className}`}
    >
      <Icon name={speaking ? 'close' : 'speaker'} className="h-5 w-5" />
      {!compact && <span>{label}</span>}
    </button>
  );
};
