import { useEffect, useRef } from 'react';
import { wordLetter } from '../ai/client';
import { AI_ON } from '../ai/switch';
import { LETTER_NEVER_BY_AI } from '../core/ai-checks';
import { enquirySentence, type LetterContext } from '../core/letters';
import { useApp } from './app';

/**
 * Asks for the wording of one letter, once. Sample mode, personal-details letters and reports read
 * without the AI use the template straight away. Whatever happens, there is always a letter.
 */
export function useWording(key: string, ctx: LetterContext): { busy: boolean; cancel: () => void } {
  const { session, setSession, saved } = useApp();
  const s = session!;
  const controller = useRef<AbortController | null>(null);
  const needed = AI_ON && s.sample === null && !s.aiOff && ctx.report.personal.name !== null
    && ctx.flag.error_type !== LETTER_NEVER_BY_AI && s.wording[key] === undefined;

  useEffect(() => {
    if (!needed) return;
    const stop = new AbortController();
    controller.current = stop;
    let left = false;
    // The wait lets React's development double-run settle, so one letter is one request.
    const timer = setTimeout(() => {
      void wordLetter(ctx, { visitor: saved.visitor, run: s.run }, stop.signal)
        .catch(() => null)
        .then((w) => {
          if (left) return;
          const extra = enquirySentence(ctx);
          setSession((x) => ({ ...x, wording: { ...x.wording,
            [key]: w ? { what: w.what + (extra ? ` ${extra}` : ''), ask: w.ask } : 'failed' } }));
        });
    }, 0);
    return () => {
      left = true;
      clearTimeout(timer);
      stop.abort();
    };
    // One request per letter: `needed` turns false as soon as there is a result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needed, key]);
  return { busy: needed, cancel: () => controller.current?.abort() };
}
