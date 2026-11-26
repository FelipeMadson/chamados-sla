# Exemplo de recebimento

Importe o JSON em uma instância de teste do n8n. Configure WEBHOOK_SECRET com o mesmo valor da API e permita o módulo embutido crypto para o Code node no ambiente de execução. A instância precisa disponibilizar o corpo bruto como binário e permitir acesso ao segredo no Code node. Use a URL de produção do nó Webhook em WEBHOOK_URL. O exemplo somente valida e responde. Antes de adicionar efeitos externos, deduplique por ID do chamado.
