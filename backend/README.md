# Chamados SLA

API FastAPI com PostgreSQL 16. Da raiz, copie `.env.example` para `.env`, gere `POSTGRES_PASSWORD` e `JWT_SECRET` com `python -c "import secrets; print(secrets.token_urlsafe(48))"` (uma execução para cada valor), e preencha as senhas de demo, entre 12 e 128 caracteres.

```sh
docker compose up --build -d --wait
docker compose exec api python -m app.seed
curl http://127.0.0.1:8000/health
```

A seed cria `solicitante.demo`, `atendente.demo` e oito artigos fictícios. Use as senhas gravadas no seu ambiente. O Compose aplica as migrações ao iniciar. A aplicação usa um segredo JWT de pelo menos 32 bytes e origens CORS explícitas. A autenticação limita por minuto 60 requisições por IP e, apenas para tentativas que falham, oito por IP e login e 24 por login (contas demo isentas do limite global por login). `WEBHOOK_URL` exige https, exceto localhost, 127.0.0.1 e n8n. Para implantação atrás de proxy, configure `FORWARDED_ALLOW_IPS` com os IPs ou CIDRs confirmados dos proxies. O padrão autoriza somente `127.0.0.1`. No Docker, a variável é lida pelo `CMD` (`--forwarded-allow-ips`); em deploy use o CIDR da rede do proxy, por exemplo `FORWARDED_ALLOW_IPS=172.18.0.0/16`, nunca `*`. Use `--proxy-headers` e configure o proxy para controlar `X-Forwarded-For`. [ADR do login](../docs/adr/004-login.md). Sirva a API por HTTPS ao expor o serviço fora do loopback.

O prazo começa na abertura e é calculado em horas corridas. As prioridades alta, média e baixa vencem após 4, 24 e 72 horas, respectivamente. O atendente revisa qualquer sugestão antes da publicação. A integração opcional de encerramento tem entrega de melhor esforço.

Para desenvolvimento, execute de `backend/` com Python 3.12 e PostgreSQL. Instale `pip install -r dev.txt`, copie o exemplo local e ajuste a URL e o segredo. Rode `python -m alembic upgrade head` e `python -m uvicorn app.main:create_app --factory --proxy-headers --env-file .env`. Use um banco **descartável e exclusivo** em `TEST_DATABASE_URL` para `pytest --cov=app`. Os testes de integração removem as tabelas que criam.

[Contrato](../docs/api.md) · [Decisões](../docs/adr/)
