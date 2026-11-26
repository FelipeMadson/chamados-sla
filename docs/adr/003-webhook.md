# 003 — Webhook de encerramento

Após confirmar a transação, a API tenta entregar o evento assinado em segundo plano no processo da API. O timeout é curto, a entrega é de melhor esforço e pode ser perdida em falha de rede ou reinício. O consumidor valida o HMAC dos bytes recebidos, limita a idade do timestamp e deve deduplicar por ID do chamado se executar efeitos externos.
