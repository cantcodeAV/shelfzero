import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShelfZeroState } from '../../hooks';
import { useSpeech } from '../../lib/speech';
import { guessRoute } from '../../lib/voiceRoutes';
import { l3, useWords, type L3 } from '../../lib/words';
import { shelfZeroApi } from '../../services/api';
import type { VoiceParseResponse } from '../../types/shelfzero';
import { startWavRecording, type WavRecordingSession } from '../../utils/audioWavRecorder';
import { SERVICES_ITEM, pageName } from '../layout/nav';
import { Button, Icon } from '../ui';

type Slots = VoiceParseResponse['slots'];

interface Heard {
  text: string;
  slots: Slots | null;
  routes: string[];
}

const EXAMPLES: L3[] = [
  l3('6 quintal tomato for Pune', '६ क्विंटल टोमॅटो पुण्यासाठी', '६ क्विंटल टमाटर पुणे के लिए'),
  l3('I need a truck', 'मला ट्रक पाहिजे', 'मुझे ट्रक चाहिए'),
  l3('Where is my money?', 'माझे पैसे कुठे आहेत?', 'मेरे पैसे कहाँ हैं?'),
];

const ADD_HARVEST = l3('Add a harvest', 'नवीन पीक जोडा', 'नई फसल जोड़ें');
const MAX_SECONDS = 7;

/** Speak or type in any of the three languages. Always shows what was heard before doing anything. */
export const VoiceAssistant: React.FC<{ onLeave?: () => void }> = ({ onLeave }) => {
  const { productRole } = useShelfZeroState();
  const { lang, w, crop, cropWeight } = useWords();
  const { speak } = useSpeech();
  const navigate = useNavigate();

  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const [heard, setHeard] = useState<Heard | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const recorder = useRef<WavRecordingSession | null>(null);
  const timer = useRef<number | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    shelfZeroApi
      .getVoiceStatus()
      .then((s) => alive.current && setWarning(s.accuracy_warning ?? null))
      .catch(() => undefined);
    return () => {
      alive.current = false;
      if (timer.current !== null) window.clearTimeout(timer.current);
      void recorder.current?.stop().catch(() => undefined);
      recorder.current = null;
    };
  }, []);

  const go = (to: string) => {
    onLeave?.();
    navigate(to);
  };

  const understand = async (text: string, slots: Slots | null) => {
    const routes: string[] = [];
    const first = guessRoute(text);
    if (first) routes.push(first);
    try {
      const res = await shelfZeroApi.voiceSearch(text, lang);
      const extra = (res.suggested_routes ?? []) as { route: string }[];
      for (const r of extra) if (r.route !== '/intelligence' && !routes.includes(r.route)) routes.push(r.route);
    } catch {
      // The local guess is enough when search is not reachable.
    }
    if (!alive.current) return;
    setHeard({ text, slots, routes: routes.slice(0, 3) });
    const qty = slots?.qty_quintals ?? slots?.raw_qty;
    if (slots?.crop && qty) {
      speak(
        w(l3('You said {x}. Is that right?', 'तुम्ही म्हणालात {x}. बरोबर आहे का?', 'आपने कहा {x}। क्या यह सही है?'), {
          x: cropWeight(slots.crop, qty),
        }),
      );
    }
  };

  const couldNotHear = (detail?: string | null) =>
    setProblem(
      detail && lang === 'en'
        ? detail
        : w(
            l3(
              'Sorry, that was not clear. Try again in a quiet place, or type below.',
              'माफ करा, नीट ऐकू आले नाही. शांत जागी पुन्हा बोला किंवा खाली लिहा.',
              'माफ़ करें, साफ़ सुनाई नहीं दिया। शांत जगह फिर बोलें या नीचे लिखें।',
            ),
          ),
    );

  const finish = async () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    const session = recorder.current;
    recorder.current = null;
    setListening(false);
    if (!session) return;
    setBusy(true);
    try {
      const res = await shelfZeroApi.transcribeVoiceAudio(await session.stop(), lang);
      if (!alive.current) return;
      if (res.accuracy_guard_triggered || res.requires_typed_input || !res.transcript) couldNotHear(res.error_message);
      else await understand(res.transcript, res.slots);
    } catch {
      if (alive.current) couldNotHear();
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const toggleMic = async () => {
    if (listening) return void finish();
    setProblem(null);
    setHeard(null);
    try {
      recorder.current = await startWavRecording();
      if (!alive.current) return void recorder.current.stop();
      setListening(true);
      timer.current = window.setTimeout(() => void finish(), MAX_SECONDS * 1000);
    } catch {
      setProblem(
        w(
          l3(
            'We cannot use the microphone. Allow it in your phone settings, or type below.',
            'मायक्रोफोन वापरता येत नाही. फोनच्या सेटिंगमध्ये परवानगी द्या किंवा खाली लिहा.',
            'माइक्रोफ़ोन इस्तेमाल नहीं हो पा रहा। फ़ोन की सेटिंग में अनुमति दें या नीचे लिखें।',
          ),
        ),
      );
    }
  };

  const sendText = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    setProblem(null);
    setHeard(null);
    setBusy(true);
    try {
      const res = await shelfZeroApi.parseVoiceUtterance(text, lang);
      await understand(text, res.slots);
    } catch {
      if (alive.current) await understand(text, null);
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const qty = heard?.slots?.qty_quintals ?? heard?.slots?.raw_qty ?? null;
  const isHarvest = Boolean(productRole === 'farmer' && heard?.slots?.crop && !heard.routes.some((r) => r !== '/add' && r !== '/decisions'));

  const harvestLink = () => {
    const p = new URLSearchParams();
    if (heard?.slots?.crop) p.set('crop', heard.slots.crop);
    if (qty) p.set('qty', String(qty));
    if (heard?.slots?.mandi) p.set('mandi', heard.slots.mandi);
    return `/add?${p.toString()}`;
  };

  return (
    <div data-no-translate="true" className="space-y-4">
      <div className="flex flex-col items-center text-center">
        <button
          type="button"
          onClick={() => void toggleMic()}
          disabled={busy}
          aria-pressed={listening}
          className={`flex h-24 w-24 items-center justify-center rounded-full disabled:opacity-60 ${
            listening ? 'animate-pulse bg-brick text-white' : 'sz-next'
          }`}
        >
          <Icon name="mic" className="h-11 w-11" />
          <span className="sr-only">{w(l3('Speak', 'बोला', 'बोलें'))}</span>
        </button>
        <p aria-live="polite" className="mt-3 text-base font-semibold">
          {busy
            ? w(l3('One moment...', 'एक क्षण...', 'एक पल...'))
            : listening
              ? w(l3('Listening. Tap again when you finish.', 'ऐकत आहे. बोलून झाले की पुन्हा दाबा.', 'सुन रहे हैं। बोलकर फिर दबाएँ।'))
              : w(l3('Tap and speak', 'दाबा आणि बोला', 'दबाएँ और बोलें'))}
        </p>
      </div>

      {problem && <p role="alert" className="rounded-md bg-ochre-tint px-4 py-3 text-sm">{problem}</p>}

      {heard && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-sm text-ink-muted">{w(l3('We heard', 'आम्ही ऐकले', 'हमने सुना'))}</p>
          <p className="text-lg font-bold">“{heard.text}”</p>
          <div className="mt-3 grid gap-2">
            {isHarvest && (
              <Button variant="next" fullWidth onClick={() => go(harvestLink())}>
                <Icon name="plus" className="h-5 w-5" />
                {qty
                  ? w(l3('Add {x}', '{x} जोडा', '{x} जोड़ें'), { x: cropWeight(heard.slots!.crop!, qty) })
                  : w(l3('Add {x}', '{x} जोडा', '{x} जोड़ें'), { x: crop(heard.slots!.crop!) })}
              </Button>
            )}
            {heard.routes.map((r, i) => {
              const name = r === '/add' ? ADD_HARVEST : pageName(r, productRole);
              if (!name || (r === '/add' && isHarvest)) return null;
              return (
                <Button key={r} variant={i === 0 && !isHarvest ? 'next' : 'secondary'} fullWidth onClick={() => go(r)}>
                  {w(name)}
                  <Icon name="arrow-right" className="h-5 w-5" />
                </Button>
              );
            })}
            {!isHarvest && heard.routes.length === 0 && (
              <Button fullWidth onClick={() => go('/services')}>
                {w(SERVICES_ITEM.label)}
                <Icon name="arrow-right" className="h-5 w-5" />
              </Button>
            )}
            <Button variant="ghost" fullWidth onClick={() => void toggleMic()}>
              {w(l3('No, let me say it again', 'नाही, पुन्हा बोलतो', 'नहीं, फिर से बोलना है'))}
            </Button>
          </div>
        </div>
      )}

      {!heard && !listening && (
        <div className="flex flex-wrap justify-center gap-2">
          {EXAMPLES.map((e) => (
            <button
              key={e.en}
              type="button"
              disabled={busy}
              onClick={() => void sendText(w(e))}
              className="min-h-[44px] rounded-full border border-border-strong bg-surface px-4 text-sm font-medium hover:bg-soil-tint"
            >
              {w(e)}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendText(typed);
        }}
        className="flex gap-2"
      >
        <label className="sr-only" htmlFor="voice-typed">
          {w(l3('Or type here', 'किंवा इथे लिहा', 'या यहाँ लिखें'))}
        </label>
        <input
          id="voice-typed"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={w(l3('Or type here', 'किंवा इथे लिहा', 'या यहाँ लिखें'))}
          className="min-h-[50px] min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-4 text-sm text-ink placeholder:text-ink-muted"
        />
        <Button type="submit" disabled={!typed.trim() || busy} aria-label={w(l3('Send', 'पाठवा', 'भेजें'))}>
          <Icon name="send" className="h-5 w-5" />
        </Button>
      </form>
      {warning && lang === 'en' && <p className="text-xs text-ink-muted">{warning}</p>}
    </div>
  );
};
