# Chamados SLA

Central de chamados de TI com prazo (SLA) por prioridade e resposta sempre revisada por uma pessoa. API em [`backend/`](backend/README.md) (FastAPI + PostgreSQL), interface em [`frontend/`](frontend/). Contrato: [docs/api.md](docs/api.md) · Decisões: [docs/adr](docs/adr/).

## Frontend

**Stack:** React 19, TypeScript, Vite, React Router 7, TanStack Query, CSS Modules, lucide-react e IBM Plex Sans. Testes com Vitest + Testing Library e Playwright; lint com oxlint.

### Como rodar

Suba a API e a seed (ver [backend/README.md](backend/README.md)) e, em outro terminal:

```sh
cd frontend
npm ci
npm run dev        # http://localhost:5174 (origem já liberada no CORS da API)
```

`VITE_API_URL` aponta para a API (padrão `http://127.0.0.1:8000`). Os logins de demonstração são `solicitante.demo` e `atendente.demo`, com as senhas definidas em `backend/.env`.

### Scripts

| Script | O que faz |
| --- | --- |
| `npm run dev` / `preview` | servidor de desenvolvimento / build de produção local |
| `npm run typecheck` · `lint` · `test` | tsc, oxlint (`--deny-warnings`), Vitest |
| `npm run build` | typecheck + build de produção |
| `npm run e2e` | Playwright contra a **API real** (senhas via `E2E_*_PASSWORD` ou `backend/.env`) |
| `npm run check` | typecheck + lint + test + build |
| `node scripts/demo-data.ts` | popula chamados de exemplo pela API pública |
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
