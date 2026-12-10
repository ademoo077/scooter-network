import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppLang } from '../i18n';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceDictation(
  lang: AppLang,
  onTranscript: (text: string) => void
) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechCtor()));
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const callbackRef = useRef(onTranscript);
  callbackRef.current = onTranscript;

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    recognitionRef.current = null;
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    if (recognitionRef.current) {
      stop();
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = lang === 'ar' ? 'ar-DZ' : 'fr-FR';
      rec.continuous = false;
      rec.interimResults = false;
      rec.onresult = (ev) => {
        let finalText = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          if (res?.isFinal && res[0]?.transcript) {
            finalText += `${res[0].transcript} `;
          }
        }
        const cleaned = finalText.trim();
        if (cleaned) {
          callbackRef.current(cleaned);
        }
      };
      rec.onerror = () => {
        recognitionRef.current = null;
        setListening(false);
      };
      rec.onend = () => {
        recognitionRef.current = null;
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
    }
  }, [lang, stop]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        try {
          recognitionRef.current?.abort();
        } catch {
          // ignore abort errors
        }
        recognitionRef.current = null;
        setListening(false);
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore abort errors
      }
      recognitionRef.current = null;
    };
  }, []);

  return { supported, listening, start, stop };
}
