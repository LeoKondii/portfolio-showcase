'use client';

import Link from 'next/link';
import { useLocale } from '@/components/locale';

export default function NotFound() {
  const { text } = useLocale();
  return <main id="main" className="wrap overview">
    <h1>{text('Page not found', 'Página não encontrada')}</h1>
    <Link href="/#projects">{text('Back to projects', 'Voltar aos projetos')}</Link>
  </main>;
}
