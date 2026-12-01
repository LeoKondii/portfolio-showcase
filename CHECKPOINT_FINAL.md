# Checkpoint final do portfolio-showcase

Status: CONCLUIDO

## Entrega local

- Quatro estúdios EN/PT-BR com modo guiado e inspetor técnico. `/architecture` compara os quatro padrões em um pedido de faturamento.
- Meridian usa fila, relógio, leases, retries e ledger em snapshot. O operador pode reenfileirar da DLQ sem trocar a chave.
- Harborline mostra os três grafos de n8n com 136 nós e 166 conexões. A simulação mostra os caminhos percorridos e distingue a falha de entrada do evento de erro injetado separadamente.
- Preparação para publicação em [DEPLOY_GITHUB_VERCEL.md](DEPLOY_GITHUB_VERCEL.md). Os campos de repositórios em [links.ts](src/config/links.ts) aguardam as URLs públicas.

## Verificação local

| Checagem | Evidência |
| --- | --- |
| TypeScript | `npx tsc --noEmit` passou. |
| Motores e rotas | `npm test` passou com 44 testes padrão e 45 com `HARBORLINE_WORKFLOW_DIR`, incluindo a comparação dos três exports n8n. |
| Build de produção | `npm run build` passou com a pasta `.next` recriada, seis páginas e quatro rotas dinâmicas. Node.js 24.20.0. |
| Chrome headless | `npm run start` em loopback e `npm run smoke`. Seis páginas em EN/PT-BR, a 1440 e 390 px. Zero erros de console e página e zero overflow horizontal. O 401 proposital de Northstar foi checado por HTTP fora da página. |
| Capturas e conteúdo | 28 [PNGs](docs/assets/) decodificados. Varredura de código e documentos sem U+2014, padrões comuns de credenciais ou caminhos absolutos da máquina. |

Os efeitos são sintéticos e o estado das demos reside no navegador. A verificação do build é local. A execução em Vercel e a importação real dos workflows em n8n ainda não foram testadas. Nenhum push ou deploy foi feito.

Em uma verificação HTTP adicional no build local, os 12 presets de Meridian e Harborline passaram pelas rotas de produção. Em Meridian, a rajada de 20 drenou a fila com 18 entregas, duas entradas na DLQ e zero efeitos duplicados. No Chrome, os atalhos entre Router, Handoff Recorder e Global Error Workflow funcionaram em 1440 e 390 px. As quatro rotas retomaram snapshots enviados a um segundo processo Next.js local.

## Preparação para publicar

A revisão local encerrou sem achados materiais abertos. A cópia de publicação foi ensaiada com um único commit e a mesma árvore rastreada. Na cópia passaram `npm ci --offline`, TypeScript, 44 testes e o build de produção. O bloco PowerShell também foi verificado com um destino já existente e parou antes de trocar a pasta de trabalho.
