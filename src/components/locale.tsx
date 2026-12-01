'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Language, Localized } from '@/demos/types';

export function pair(en: string, pt: string): Localized {
  return { en, 'pt-BR': pt };
}

const Locale = createContext({
  language: 'en' as Language,
  changeLanguage: (_language: Language) => {},
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>('en');
  useEffect(() => {
    try {
      if (window.localStorage.getItem('portfolio-language') === 'pt-BR') setLanguage('pt-BR');
    } catch {
      // The switch still works in this page when storage is unavailable.
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function changeLanguage(next: Language) {
    setLanguage(next);
    try {
      window.localStorage.setItem('portfolio-language', next);
    } catch {
      // Language persistence is optional.
    }
  }
  return <Locale.Provider value={{ language, changeLanguage }}>{children}</Locale.Provider>;
}

export function useLocale() {
  const { language, changeLanguage } = useContext(Locale);
  return {
    language, changeLanguage,
    text: (en: string, pt: string) => language === 'en' ? en : pt,
    label: (value: Localized) => value[language],
  };
}
