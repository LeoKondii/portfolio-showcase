'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { links } from '@/config/links';
import { LocaleProvider, useLocale } from './locale';

function Frame({ children }: { children: ReactNode }) {
  const { language, text, changeLanguage } = useLocale();
  const pathname = usePathname();
  const home = pathname === '/';
  return <>
    <a className="skip" href="#main">{text('Skip to content', 'Pular para o conteúdo')}</a>
    <header className="wrap masthead">
      <Link className="wordmark" href="/">
        <span className="brand-mark" aria-hidden="true">LC</span>
        <span>Leonardo Conde Feitosa</span>
      </Link>
      <nav aria-label={text('Main navigation', 'Navegação principal')}>
        <Link href={home ? '#projects' : '/#projects'}>{text('Projects', 'Projetos')}</Link>
        <Link href="/architecture" aria-current={pathname === '/architecture' ? 'page' : undefined}>{text('Architecture', 'Arquitetura')}</Link>
        <Link href={home ? '#contact' : '/#contact'}>{text('Contact', 'Contato')}</Link>
      </nav>
      <div className="switch" role="group" aria-label={text('Language', 'Idioma')}>
        <button lang="en" onClick={() => changeLanguage('en')} aria-pressed={language === 'en'}>EN</button>
        <button lang="pt-BR" onClick={() => changeLanguage('pt-BR')} aria-pressed={language === 'pt-BR'}>PT-BR</button>
      </div>
    </header>
    {children}
    <footer className="wrap footer">
      <span>{text('Leonardo Conde Feitosa, Brazil', 'Leonardo Conde Feitosa, Brasil')}</span>
      <a href={links.github}>GitHub</a>
    </footer>
  </>;
}

export function Shell({ children }: { children: ReactNode }) {
  return <LocaleProvider><Frame>{children}</Frame></LocaleProvider>;
}
