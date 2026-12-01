# Portfolio showcase: foundation

Status: CONCLUIDO

Registro histórico da fundação, com dois estúdios ativos. O estado atual e os testes das quatro demos ficam no [checkpoint final](CHECKPOINT_FINAL.md).

## Etapas entregues

1. Fundação Next.js App Router com TypeScript, Node.js 24 e Git local. As referências de posicionamento e os motores originais foram inspecionados.
2. Northstar e LedgerFlow com rotas stateless, snapshots versionados, cenários determinísticos, HMAC-SHA256 real no webhook sintético e serviços externos simulados.
3. Home em EN/PT-BR, quatro páginas de projeto, modo guiado, inspeção HTTP, trace e tabelas. Meridian e Harborline têm páginas introdutórias e pontos de extensão documentados em `docs/DEMO_CONTRACT.md`.
4. Verificação final da versão de produção em loopback.

## Evidência

| Verificação | Resultado |
| --- | --- |
| `npx tsc --noEmit` | Passou |
| `npm test` | 14 testes de motor e handlers de rota passaram |
| `npm run build` | Passou. Home e quatro projetos pré-renderizados, duas rotas de API dinâmicas. |
| `npm run start -- --hostname 127.0.0.1 --port 3178` e `npm run smoke` com `BASE_URL` nesse endereço | Chrome headless em 1440 e 390 px, EN e PT-BR. 12 interações de cenário por combinação, 48 no total. Sem exceções de JavaScript nem erros inesperados de console. Cada combinação registrou um diagnóstico do HTTP 401 esperado pelo caso de HMAC adulterado. Sem overflow horizontal de página nem U+2014 no texto renderizado. |
| Revisão visual | Capturas da Home e dos estúdios gravadas em `test-output/`, ignorado pelo Git. |

A verificação cobre dados sintéticos e a aplicação local. CRM, consultas de conta e faturamento, filas de revisão e falhas de serviço são simulações. O deploy na Vercel ficou pendente.
