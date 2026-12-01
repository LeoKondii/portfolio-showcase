'use client';

import Link from 'next/link';
import type { Project } from '@/demos/types';
import { useLocale } from './locale';
import { NorthstarStudio } from './NorthstarStudio';
import { LedgerflowStudio } from './LedgerflowStudio';
import { MeridianStudio } from './MeridianStudio';
import { HarborlineStudio } from './HarborlineStudio';
import { links } from '@/config/links';

export function ProjectPage({ project }: { project: Project }) {
  const { text, label } = useLocale();
  const repository = links.repositories[project.id];
  return <main id="main" className="wrap project-page">
    <header className="project-heading">
      <Link className="back" href="/#projects">{text('← All projects', '← Todos os projetos')}</Link>
      <p className="role">{label(project.area)}</p>
      <h1>{project.name}</h1>
      <p className="lede">{label(project.summary)}</p>
      {repository && <a href={repository}>{text('View source repository', 'Ver repositório de origem')}</a>}
      <p className="hint">{text('Technical demo. Fictional company and synthetic data.', 'Demonstração técnica. Empresa fictícia e dados sintéticos.')}</p>
    </header>
    {project.id === 'northstar' && <NorthstarStudio />}
    {project.id === 'ledgerflow' && <LedgerflowStudio />}
    {project.id === 'meridian' && <MeridianStudio />}
    {project.id === 'harborline' && <HarborlineStudio />}
  </main>;
}
