# Chamados SLA

[![Demo ao vivo](https://img.shields.io/badge/Demo%20ao%20vivo-GitHub%20Pages-1b2333?logo=github)](https://felipemadson.github.io/chamados-sla/)
[![Backend](https://github.com/felipemadson/chamados-sla/actions/workflows/backend.yml/badge.svg)](https://github.com/felipemadson/chamados-sla/actions/workflows/backend.yml)
[![Frontend](https://github.com/felipemadson/chamados-sla/actions/workflows/frontend.yml/badge.svg)](https://github.com/felipemadson/chamados-sla/actions/workflows/frontend.yml)

![Fluxo de atendimento no Chamados SLA: login, fila por prazo, sugestão da base e publicação revisada](docs/demo.gif)

**[Demo ao vivo](https://felipemadson.github.io/chamados-sla/)**: entre como `atendente.demo` (já preenchido) e atenda a fila. A demo roda **100% no navegador**, com uma API simulada em memória e dados fictícios; nada é salvo em servidor. O backend real (FastAPI + PostgreSQL) roda localmente, como descrito abaixo.

Central de chamados de TI com **prazo (SLA) por prioridade** e **resposta sempre revisada por uma pessoa**.

## Problema e solução

Filas de suporte perdem prazos quando ninguém vê o que está para vencer, e respostas automáticas sem revisão arriscam informar errado. Este projeto ordena a fila por prazo (alta 4 h, média 24 h, baixa 72 h, em horas corridas), sugere uma resposta a partir da base de conhecimento e **só publica depois que o atendente aceita, edita ou descarta** a sugestão.

## Arquitetura

```text
Navegador (React + Vite) --HTTPS/JSON, JWT em memória--> API FastAPI --> PostgreSQL 16
                                                           |-> MockProvider (sugestão, base de artigos)
                                                           '-> webhook opcional (n8n) ao encerrar
```

- `backend/`: API FastAPI, migrações Alembic, seed de demonstração ([README](backend/README.md)).
- `frontend/`: interface React 19 + TypeScript (seção abaixo).
- `docs/`: [contrato da API](docs/api.md) e [decisões (ADRs)](docs/adr/). `n8n/`: fluxo opcional de notificação.

**Stack:** Python 3.12, FastAPI, SQLAlchemy, Alembic, PostgreSQL 16, Argon2, React 19, TypeScript, Vite, TanStack Query, Vitest, Playwright, Docker Compose, GitHub Actions.

## Como rodar

**Com Docker** (API + banco): copie `.env.example` para `.env`, preencha `POSTGRES_PASSWORD`, `JWT_SECRET` (`python -c "import secrets; print(secrets.token_urlsafe(48))"`) e as senhas de demonstração (12 a 128 caracteres; nenhuma senha vem no repositório) e rode:

```sh
docker compose up --build -d --wait
docker compose exec api python -m app.seed
curl http://127.0.0.1:8000/health
```

**Sem Docker:** use um PostgreSQL local e siga o [backend/README.md](backend/README.md) (`pip install -r dev.txt`, `alembic upgrade head`, `uvicorn`). Depois suba o frontend como descrito abaixo. Contas de demonstração: `solicitante.demo` e `atendente.demo`, com as senhas que você definiu no `.env`.

## Frontend

**Stack:** React 19, TypeScript, Vite, React Router 7, TanStack Query, CSS Modules, lucide-react e IBM Plex Sans. Testes com Vitest + Testing Library e Playwright; lint com oxlint.

### Como rodar

Suba a API e a seed (ver [backend/README.md](backend/README.md)) e, em outro terminal:

```sh
cd frontend
npm ci
npm run dev        # http://localhost:5174 (já liberado em `CORS_ORIGINS` no .env.example)
```

`VITE_API_URL` aponta para a API (padrão `http://127.0.0.1:8000`). Os logins de demonstração são `solicitante.demo` e `atendente.demo`, com as senhas definidas em `backend/.env`.

### Demo no GitHub Pages

`VITE_DEMO=true npm run build` troca o cliente HTTP por `src/demo/server.ts`, que segue [docs/api.md](docs/api.md) com a mesma seed (1 chamado estourado, 2 em risco, 1 no prazo) e o `MockProvider`. No build normal os módulos da demo viram stubs vazios, então a senha fictícia e a API simulada não entram no bundle. O Pages usa `base` `/chamados-sla/`, CSP em meta tag e um `404.html` que devolve o app para rotas profundas ([workflow](.github/workflows/pages.yml)).

### Scripts

| Script | O que faz |
| --- | --- |
| `npm run dev` / `preview` | servidor de desenvolvimento / build de produção local |
| `npm run typecheck` · `lint` · `test` | tsc, oxlint (`--deny-warnings`), Vitest |
| `npm run build` | typecheck + build de produção |
| `npm run e2e` | Playwright contra a **API real** (senhas via `E2E_*_PASSWORD` ou `backend/.env`) |
| `npm run check` | typecheck + lint + test + build |
| `node scripts/demo-data.ts` | popula chamados de exemplo pela API pública (exige Node 22.18+, que executa `.ts` nativamente; o CI usa o Node LTS) |
| `node scripts/screenshots.ts` | regenera os prints abaixo |

### Decisões

- **JWT somente em memória.** O token nunca vai para `localStorage`/`sessionStorage`: recarregar a página exige novo login, em troca de menos superfície para XSS ([ADR 004](docs/adr/004-login.md)).
- **TanStack Query** para estado de servidor: cache, revalidação da fila e invalidação após cada ação (assumir, sugerir, publicar, encerrar).
- **Estados completos** em todas as telas: carregando, vazio, erro (com nova tentativa e aviso de limite `Retry-After`) e sucesso.
- **Revisão humana:** a sugestão nunca é enviada sozinha; o atendente aceita, edita ou descarta.
- **Acessível:** navegação por teclado, foco visível, link "pular para o conteúdo", rótulos em todos os campos.
- **Produção:** o build exige `VITE_API_URL` (sem ela a aplicação falha com erro claro em vez de usar `127.0.0.1`). Configure também uma **Content-Security-Policy** no host estático (por exemplo `default-src 'self'; connect-src 'self' <URL da API>`), pois o Vite não a define.
- **Sugestões simuladas:** nesta demonstração a sugestão vem do `MockProvider` do backend (texto montado a partir de um artigo da base, sem modelo de linguagem externo) e a interface a marca como "Sugestão simulada".

### Telas

Dados fictícios de demonstração. Desktop 1440 px e mobile 390 px.

| | Desktop | Mobile |
| --- | --- | --- |
| Login | ![Login](docs/screenshots/01-login-desktop.png) | ![Login](docs/screenshots/01-login-mobile.png) |
| Fila por prazo | ![Fila](docs/screenshots/02-fila-desktop.png) | ![Fila](docs/screenshots/02-fila-mobile.png) |
| Detalhe com sugestão | ![Detalhe](docs/screenshots/03-detalhe-sugestao-desktop.png) | ![Detalhe](docs/screenshots/03-detalhe-sugestao-mobile.png) |
| Base de conhecimento | ![Base](docs/screenshots/04-base-conhecimento-desktop.png) | ![Base](docs/screenshots/04-base-conhecimento-mobile.png) |

## Segurança

Senhas com Argon2; JWT somente em memória no navegador; limites de login por IP e conta ([ADR 004](docs/adr/004-login.md)); CORS com origens explícitas; webhook exige https; segredos só por variável de ambiente (`.env` fora do Git); contêiner sem root. No CI: `bandit`, `pip-audit` e `npm audit`.

## Testes e CI

- Backend: `pytest` com cobertura mínima de 90% em PostgreSQL descartável, `ruff`, `mypy`, `bandit`, `pip-audit` ([workflow](.github/workflows/backend.yml)).
- Frontend: `npm run check` (typecheck, lint, Vitest, build) e `npm run e2e` contra a API real ([workflow](.github/workflows/frontend.yml)).

## Limitações

- A sugestão é **simulada** (`MockProvider`), sem modelo de linguagem externo.
- A demo pública (GitHub Pages) usa uma **API simulada no navegador** (`VITE_DEMO=true`); o backend FastAPI + PostgreSQL **não tem deploy público** e roda localmente ou via Docker Compose.
- Na demo, os dados vivem na memória da aba e voltam ao estado inicial ao recarregar a página.
- Sem notificações além do webhook opcional; SLA em horas corridas (sem calendário de expediente).
- Os dados de demonstração são fictícios.

## Autor

Felipe Madison · [LinkedIn](https://www.linkedin.com/in/felipe-madison/)

## Licença

[MIT](LICENSE)
