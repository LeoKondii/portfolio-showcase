import { notFound } from 'next/navigation';
import { ProjectPage } from '@/components/ProjectPage';
import { projects } from '@/demos/registry';

type Params = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return projects.map(({ id }) => ({ id }));
}

export async function generateMetadata({ params }: Params) {
  const { id } = await params;
  return { title: projects.find((project) => project.id === id)?.name };
}

export default async function Page({ params }: Params) {
  const { id } = await params;
  const project = projects.find((item) => item.id === id);
  if (!project) notFound();
  return <ProjectPage project={project} />;
}
