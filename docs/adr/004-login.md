# 004 — Limites de login e proxies

A API usa três limites atômicos por minuto no PostgreSQL. São 8 tentativas por combinação de IP e login, 24 por login entre IPs diferentes e 60 por IP entre logins diferentes. O login é normalizado com remoção de espaços externos e comparação sem distinção de maiúsculas. O relógio UTC determina a janela e o valor de `Retry-After`. A limitação por IP também cobre tentativas contra nomes inexistentes.

O Uvicorn aplica `X-Forwarded-For` somente quando a conexão vem dos endereços ou redes explícitos em `FORWARDED_ALLOW_IPS`. O padrão confia no loopback IPv4 para proxy local. O proxy deve controlar o cabeçalho e a porta da API deve ficar acessível apenas pela rede prevista. Identifique os endereços internos do proxy no ambiente de deploy. A configuração rejeita curingas e redes de abrangência total.

O teto por login limita tentativas distribuídas. Durante a janela, o esgotamento desse teto também impede o login legítimo da conta afetada. O limite por IP e login evita que oito falhas para uma conta bloqueiem outras contas.
