import type { Metadata } from 'next';
import { Architecture } from '@/components/Architecture';

export const metadata: Metadata = { title: 'Architecture | Leonardo Conde Feitosa' };

export default function ArchitecturePage() {
  return <Architecture />;
}
