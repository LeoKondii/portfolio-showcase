import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/manrope';
import '@fontsource-variable/source-sans-3';
import { Shell } from '@/components/Shell';
import './styles.css';

export const metadata: Metadata = {
  title: {
    default: 'Leonardo Conde Feitosa | Portfolio',
    template: '%s | Leonardo Conde Feitosa',
  },
  description: 'Interactive demos of backend integrations and support automation.',
  icons: '/mark.svg',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><Shell>{children}</Shell></body></html>;
}
