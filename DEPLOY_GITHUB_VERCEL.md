# Publicar a vitrine no GitHub e na Vercel

## 1. Publicar os quatro repositórios de origem

Esta tabela mapeia o nome da pasta local, o nome sugerido no GitHub e a chave de configuração da vitrine.

| Projeto | Pasta e nome sugerido no GitHub | Chave |
| --- | --- | --- |
| Northstar | `whatsapp-crm-handoff-demo` | `northstar` |
| LedgerFlow | `ai-support-triage-agent-py` | `ledgerflow` |
| Meridian | `webhook-etl-worker-ts` | `meridian` |
| Harborline | `n8n-whatsapp-crm-kit` | `harborline` |

1. Em cada pasta, confira `git status --short`, `git log --oneline` e `git remote -v`. Revise arquivos e histórico para confirmar que só há dados sintéticos e que o conteúdo pode ser público. No kit n8n, publique os exports com as credenciais de exemplo e a documentação de configuração. Se houver credenciais reais em qualquer commit, pare antes do push.
2. No GitHub, crie um repositório público vazio para cada projeto ainda local. Deixe README, licença e gitignore desmarcados para publicar o histórico existente.
3. No terminal aberto na raiz do projeto, rode os comandos abaixo com a URL copiada da tela Quick Setup. Se `origin` já existir e apontar ao repositório correto, pule a segunda linha. Se apontar a outro destino, confirme o repositório antes de mudar o remoto.

```sh
git branch --show-current
git remote add origin https://github.com/SEU-USUARIO/NOME-DO-REPOSITORIO.git
git remote -v
git push -u origin HEAD
```

4. Abra cada repositório em uma janela sem login para confirmar visibilidade e README. Copie suas quatro URLs públicas sem o sufixo `.git`.

Referência: [GitHub Docs: publicar um repositório local](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github?platform=windows).

## 2. Preparar uma cópia da vitrine para publicação

1. Na raiz do repositório local `portfolio-showcase`, confirme com `git status --short` que o checkpoint final e os arquivos a publicar estão em commits. Gere um ZIP com os arquivos rastreados da revisão final e extraia em uma pasta nova. Isso preserva o histórico de trabalho no repositório original e deixa apenas a revisão pública na cópia.

```powershell
& {
  $ErrorActionPreference = 'Stop'
  $destination = '../portfolio-showcase-public'
  if (Test-Path -LiteralPath $destination) { throw 'Escolha um destino novo.' }
  $archive = Join-Path $env:TEMP ('portfolio-showcase-' + [guid]::NewGuid() + '.zip')
  try {
    git archive --format=zip --output="$archive" HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao exportar a revisão.' }
    Expand-Archive -LiteralPath $archive -DestinationPath $destination
  } finally {
    if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive }
  }
  Set-Location -LiteralPath $destination
  git init -b main
  if ($LASTEXITCODE -ne 0) { throw 'Falha ao iniciar o repositório da cópia.' }
}
```

2. Na cópia, edite [src/config/links.ts](src/config/links.ts). Preencha `links.repositories` de acordo com a tabela da primeira etapa. Campos vazios escondem o link no estúdio. Confira também os endereços do perfil GitHub e do LinkedIn.
3. Use Node.js 24 e rode a validação local.

```sh
npm ci
npx tsc --noEmit
npm test
npm run build
```

4. Configure a identidade de Git da cópia com seu nome e um e-mail associado à sua conta GitHub, incluindo o endereço noreply da conta se preferir. A Vercel usa o autor do commit para verificar acesso ao projeto. Revise o conteúdo inteiro antes de criar o primeiro commit público.

```sh
git config --local user.name "SEU NOME"
git config --local user.email "SEU EMAIL NO GITHUB"
git add --all
git diff --cached --stat
git diff --cached
git commit -m "Publish portfolio showcase"
git log --oneline
```

5. Confirme que `git log --oneline` mostra um único commit e que os arquivos desse commit podem ser públicos. Crie o repositório público vazio `portfolio-showcase`. No terminal da cópia `portfolio-showcase-public`, configure o remoto e publique a branch.

```sh
git remote add origin https://github.com/SEU-USUARIO/portfolio-showcase.git
git remote -v
git push -u origin main
```

Faça as próximas atualizações públicas a partir dessa cópia para preservar o histórico que você publicar.

## 3. Importar o projeto na Vercel

1. Entre na Vercel com acesso aos repositórios do GitHub. Em **Add New > Project**, selecione **Import** em `portfolio-showcase`. Se o projeto não aparecer, confira o acesso da integração Vercel a esse repositório no GitHub.
2. Mantenha **Framework Preset** como **Next.js**, **Root Directory** na raiz do repositório e os comandos de instalação, build e saída nos padrões do framework. `package.json` já fixa Node.js 24.x. O projeto funciona sem variáveis de ambiente e sem `vercel.json`.
3. Clique em **Deploy**. Verifique o build na aba **Deployments** e confirme a branch de produção em **Settings > Git**. Abra o domínio atribuído em **Domains** sem login.

Referências: [Next.js na Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs), [runtimes Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), [integração Git](https://vercel.com/docs/git).

## 4. Verificar o deploy de produção

1. Abra a Home e **Arquitetura**. Nas quatro páginas de projeto, abra **Ver repositório de origem** e confirme o destino.
2. Execute o smoke test local contra o domínio de produção. Substitua a URL de exemplo. Use uma instalação local de Chrome e configure `CHROME_PATH` se necessário.

```powershell
$env:BASE_URL = 'https://SEU-PROJETO.vercel.app'
npm.cmd run smoke
```

3. A suíte confirma trocas POST nas quatro rotas abaixo. Se falhar, abra **Inspetor técnico** na página correspondente e confira a resposta. Compare o horário da requisição com os logs de funções da Vercel.

| Rota | Resultado a conferir |
| --- | --- |
| `/api/demos/northstar` | Reenvio mantém um único chamado. A checagem HTTP isolada de assinatura adulterada recebe 401. |
| `/api/demos/ledgerflow` | Contestação e chamada fora da conta seguem para revisão com HTTP 202. |
| `/api/demos/meridian` | Reenfileirar e entregar preserva a chave anterior. O ledger da simulação mostra zero efeitos duplicados. |
| `/api/demos/harborline` | Simulação de indisponibilidade mantém duas origens de falha. Cada etapa do trace seleciona um nó real do export. |

Os efeitos em CRM, folha, WhatsApp e atendimento humano são simulados. O smoke em produção valida as rotas hospedadas com dados sintéticos. A importação e execução dos workflows em uma instância n8n exigem a configuração descrita no repositório Harborline.
