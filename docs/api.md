# Contrato da API

Base `/api/v1`. JSON em UTF-8. Envie `Authorization: Bearer <access_token>` em todas as operações autenticadas. Datas ISO 8601 com fuso horário. OpenAPI em `/openapi.json`.

| Método | Rota | Papel e retorno |
|---|---|---|
| GET | `/health` (fora da base) | Público. 200 com `{"status":"ok"}` ou 503 |
| POST | `/auth/login` | Público. Recebe `login` e `password`. Retorna `access_token`, `token_type`, `expires_in` (900) e `role` |
| POST | `/tickets` | Solicitante. Recebe `title`, `description` e `priority`. Retorna chamado, 201 |
| GET | `/tickets` | Ambos. Retorna lista por prazo crescente. Aceita `limit`, `offset` e `status` |
| GET | `/tickets/{ticket_id}` | Ambos. Retorna chamado |
| GET | `/tickets/{ticket_id}/events` | Ambos. Retorna lista por ID crescente. Aceita `limit` e `offset` |
| POST | `/tickets/{ticket_id}/assign` | Atendente. Atribui a si mesmo e retorna chamado |
| POST | `/tickets/{ticket_id}/reply` | Atendente responsável. Recebe `text` e retorna chamado |
| POST | `/tickets/{ticket_id}/close` | Atendente responsável. Retorna chamado encerrado |
| GET | `/articles?q=VPN` | Atendente. Retorna lista de artigos com `id`, `title`, `category` e `body` |
| POST | `/tickets/{ticket_id}/suggestions` | Atendente responsável. Retorna objeto com `status` e `suggestion` |
| POST | `/tickets/{ticket_id}/suggestions/{suggestion_id}/decision` | Atendente responsável. Retorna evento de revisão |

Chamado contém `id`, `owner`, `assignee` (pode ser nulo), `title`, `description`, `priority` (`alta`, `media`, `baixa`), `status`, `created`, `deadline`, `closed` (pode ser nulo) e `sla` com `seconds_remaining` e `state`. Estados do chamado percorrem `aberto → atribuido → respondido → encerrado`. O atendente responsável pode complementar respostas até o encerramento.

A geração retorna HTTP 200 com `{"status":"ok","suggestion":{...}}` quando o rascunho foi gravado. `{"status":"sem_fonte","suggestion":null}` indica que nenhum artigo correspondeu. `{"status":"indisponivel","suggestion":null}` indica falha do provedor. Nos dois últimos casos, o atendente pode responder manualmente.

Evento contém `id`, `kind`, `actor`, `at` e `data`. Eventos de sugestão contêm `text`, `category`, `article_id`, `article_title` e `simulada`. A revisão recebe `decision` com `aceita`, `editada` ou `descartada`. Envie `text` junto de `editada`. Aceitar ou editar publica a resposta no histórico. O solicitante recebe apenas eventos públicos de seus chamados.

O SLA inicia na abertura. A API retorna `no_prazo`, `em_risco` nos últimos 25% do prazo e `estourado` quando atinge o vencimento. Após o encerramento o cálculo usa o horário de fechamento.

Erros retornam `{"detail":"mensagem"}`. 401 indica credencial inválida ou expirada. 403 indica papel incompatível. 404 cobre recurso inexistente ou fora do escopo do solicitante. 409 indica transição ou revisão incompatível. 422 inclui `fields` em falhas de esquema. 429 inclui `Retry-After` em segundos.
