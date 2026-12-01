'use client';

import Link from 'next/link';
import { links } from '@/config/links';
import { projects } from '@/demos/registry';
import { useLocale } from './locale';

export function Home() {
  const { text, label } = useLocale();
  return <main id="main">
    <section className="wrap hero">
      <div className="hero-copy">
        <p className="role">{text('Backend developer / Support automation', 'Desenvolvedor backend / Automação de atendimento')}</p>
        <h1>{text('How support automation handles failure', 'Como a automação de atendimento lida com falhas')}</h1>
        <p className="lede">{text(
          'I connect support workflows and agents to CRMs and APIs. In these demos you can see what happens when a webhook arrives twice, a lookup fails or a case needs a person.',
          'Conecto fluxos de atendimento e agentes a CRMs e APIs. Nas demos, você pode ver o que acontece quando um webhook chega duas vezes, uma consulta falha ou um caso precisa de uma pessoa.',
        )}</p>
        <a className="button primary" href="#projects">{text('Explore the projects', 'Explorar os projetos')} <span aria-hidden="true">↓</span></a>
      </div>
      <figure className="sample-flow">
        <figcaption>
          <span className="live-dot" aria-hidden="true" />
          {text('Northstar decision map', 'Mapa de decisões do Northstar')}
        </figcaption>
        <div className="map-core">
          <div className="map-node"><span>01</span>{text('Signed message arrives', 'Mensagem assinada chega')}</div>
          <span className="map-line" aria-hidden="true" />
          <div className="map-node"><span>02</span>{text('Verify, deduplicate and triage', 'Verificar assinatura, duplicidade e urgência')}</div>
          <div className="map-fork" aria-hidden="true" />
          <div className="map-branch">
            <div><small>{text('Routine', 'Rotina')}</small><strong>{text('Create CRM ticket', 'Criar chamado no CRM')}</strong></div>
            <div className="map-human"><small>{text('Urgent or retries exhausted', 'Urgente ou sem novas tentativas')}</small><strong>{text('Queue for a person', 'Encaminhar para uma pessoa')}</strong></div>
          </div>
        </div>
        <Link href="/projects/northstar">{text('Run this workflow', 'Executar este fluxo')} <span aria-hidden="true">↗</span></Link>
      </figure>
    </section>

    <section className="tour">
      <div className="wrap tour-layout">
        <h2>{text('Try a demo in two minutes', 'Experimente uma demo em dois minutos')}</h2>
        <ol>
          <li>{text('Open a project and select a scenario.', 'Abra um projeto e selecione um cenário.')}</li>
          <li>{text('Run it and follow the steps. Try a retry or replay scenario.', 'Execute e acompanhe as etapas. Experimente uma nova tentativa ou um reenvio.')}</li>
          <li>{text('Open the Technical Inspector to check the HTTP response and trace.', 'Abra o Inspetor Técnico para conferir a resposta HTTP e o trace.')}</li>
        </ol>
      </div>
    </section>

    <section id="projects" className="wrap projects">
      <h2>{text('Projects', 'Projetos')}</h2>
      <p className="section-intro">{text(
        'Four technical demonstrations of real engineering processes, using fictional companies and synthetic data.',
        'Quatro demonstrações técnicas de processos reais de engenharia, com empresas fictícias e dados sintéticos.',
      )}</p>
      <div className="project-grid">
        {projects.map((project) => <article className="project-card" key={project.id}>
          <div className="card-top"><span>{label(project.area)}</span><span className={project.studio ? 'available' : ''}>
            {project.studio ? text('Interactive', 'Interativo') : text('Overview', 'Visão geral')}
          </span></div>
          <h3>{project.name}</h3>
          <p>{label(project.summary)}</p>
          <p className="pipeline">{label(project.pipeline)}</p>
          <Link href={'/projects/' + project.id}>{project.studio ? text('Open studio', 'Abrir estúdio') : text('Read overview', 'Ver processo')} <span aria-hidden="true">↗</span></Link>
        </article>)}
      </div>
    </section>

    <section id="contact" className="wrap contact">
      <div>
        <h2>{text('Work with me', 'Trabalhe comigo')}</h2>
        <p>{text(
          'Tell me which workflow you want to improve, the systems it touches and what should happen when one of them fails. We can define a first paid milestone with acceptance tests.',
          'Conte qual fluxo você quer melhorar, quais sistemas ele envolve e o que deve acontecer se um deles falhar. Podemos definir uma primeira etapa remunerada com testes de aceitação.',
        )}</p>
        <a className="button primary" href={links.linkedin}>{text('Message me on LinkedIn', 'Fale comigo no LinkedIn')}</a>
      </div>
      <dl>
        <div><dt>{text('Workflow or integration audit', 'Auditoria de fluxo ou integração')}</dt>
          <dd>{text('Review a workflow and prioritize fixes with acceptance checks.', 'Revise um fluxo e priorize correções com critérios de aceitação.')}</dd></div>
        <div><dt>{text('Webhook to CRM integration', 'Integração de webhook com CRM')}</dt>
          <dd>{text('Connect one event to a CRM action and test retries and failed writes.', 'Conecte um evento a uma ação no CRM e teste novas tentativas e falhas de gravação.')}</dd></div>
        <div><dt>{text('Support triage prototype', 'Protótipo de triagem de atendimento')}</dt>
          <dd>{text('Test a routing policy with read-only lookups and human review.', 'Teste uma política de roteamento com consultas de leitura e revisão humana.')}</dd></div>
      </dl>
    </section>
  </main>;
}
