import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { FarmerLanguage } from '../../types/shelfzero';
import { translateText, translateWhole } from '../../utils/i18n';

interface SiteLanguageContextValue {
  language: FarmerLanguage;
  setLanguage: (lang: FarmerLanguage) => void;
}

const SiteLanguageContext = createContext<SiteLanguageContextValue>({
  language: 'en',
  setLanguage: () => undefined,
});

export function useSiteLanguage(): SiteLanguageContextValue {
  return useContext(SiteLanguageContext);
}

interface TextCacheEntry {
  raw: string;
  applied: string;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE']);

export const SiteLanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<FarmerLanguage>(() => {
    try {
      const saved = window.localStorage.getItem('shelfzero_language');
      if (saved === 'en' || saved === 'mr' || saved === 'hi') return saved;
    } catch {
      // ignore storage errors
    }
    return 'en';
  });

  const setLanguage = (lang: FarmerLanguage) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem('shelfzero_language', lang);
    } catch {
      // ignore storage errors
    }
  };

  return (
    <SiteLanguageContext.Provider value={{ language, setLanguage }}>
      {children}
      <GlobalLanguageTranslator />
    </SiteLanguageContext.Provider>
  );
};

/**
 * Full-site language & Devanagari numeral translator.
 * Covers Text nodes (including <option> and SVG/chart <text>) plus <input placeholder>.
 * Preserves original English in WeakMaps so switching back to English is lossless.
 */
export const GlobalLanguageTranslator: React.FC = () => {
  const { language } = useSiteLanguage();
  const textCacheRef = useRef<WeakMap<Text, TextCacheEntry>>(new WeakMap());
  const placeholderCacheRef = useRef<WeakMap<HTMLInputElement, TextCacheEntry>>(new WeakMap());
  const labelCacheRef = useRef<WeakMap<Element, TextCacheEntry>>(new WeakMap());

  useEffect(() => {
    const textCache = textCacheRef.current;
    const phCache = placeholderCacheRef.current;
    const labelCache = labelCacheRef.current;

    const processTextNode = (node: Text) => {
      const parent = node.parentElement;
      if (!parent) return;
      if (SKIP_TAGS.has(parent.tagName)) return;
      // Text the page already wrote in the chosen language: only whole known phrases and names are changed there.
      const written = Boolean(parent.closest('[data-no-translate="true"]'));

      const current = node.nodeValue ?? '';
      if (!current.trim()) return;

      let entry = textCache.get(node);
      if (!entry) {
        entry = { raw: current, applied: current };
        textCache.set(node, entry);
      } else if (current !== entry.applied) {
        entry.raw = current;
      }

      const target = language === 'en' ? entry.raw : written ? translateWhole(entry.raw, language) : translateText(entry.raw, language);
      if (node.nodeValue !== target) {
        entry.applied = target;
        node.nodeValue = target;
      } else {
        entry.applied = target;
      }
    };

    const processInputs = (root: ParentNode) => {
      const inputs = root.querySelectorAll?.('input[placeholder]') ?? [];
      inputs.forEach((el) => {
        const input = el as HTMLInputElement;
        if (input.closest('[data-no-translate="true"]')) return;
        const current = input.placeholder;
        if (!current) return;
        let entry = phCache.get(input);
        if (!entry) {
          entry = { raw: current, applied: current };
          phCache.set(input, entry);
        } else if (current !== entry.applied) {
          entry.raw = current;
        }
        const target = language === 'en' ? entry.raw : translateText(entry.raw, language);
        if (input.placeholder !== target) {
          entry.applied = target;
          input.placeholder = target;
        }
      });
      // Names read out by a screen reader.
      const named = root.querySelectorAll?.('[aria-label]') ?? [];
      named.forEach((el) => {
        if (el.closest('[data-no-translate="true"]')) return;
        const current = el.getAttribute('aria-label') ?? '';
        if (!current.trim()) return;
        let entry = labelCache.get(el);
        if (!entry) {
          entry = { raw: current, applied: current };
          labelCache.set(el, entry);
        } else if (current !== entry.applied) {
          entry.raw = current;
        }
        const target = language === 'en' ? entry.raw : translateText(entry.raw, language);
        entry.applied = target;
        if (current !== target) el.setAttribute('aria-label', target);
      });
    };

    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) {
        processTextNode(root as Text);
        return;
      }
      if (root.nodeType === Node.ELEMENT_NODE) {
        processInputs(root as Element);
      }
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n = walker.nextNode();
      while (n) {
        processTextNode(n as Text);
        n = walker.nextNode();
      }
    };

    document.documentElement.lang = language;
    walk(document.body);

    // Secondary sweep catches async Recharts SVG labels / portals mounted shortly after toggle
    const timer = window.setTimeout(() => walk(document.body), 180);

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target.nodeType === Node.TEXT_NODE) {
          processTextNode(m.target as Text);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((added) => walk(added));
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [language]);

  return null;
};
