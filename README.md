# Toll Manager App

Aplicação TypeScript/Next.js para organizar passagens de pedágio, compilar lotes e acompanhar uma régua D+0/D+2/D+5/D+7 com links de pagamento de 48 h. Usa Prisma e PostgreSQL, adequada para rodar em container ou hospedagem web.

## Rodar localmente

Requer Node.js 20.9+, npm e PostgreSQL. Para desenvolvimento sem instalar PostgreSQL diretamente, use Docker Compose.

```powershell
cd toll-manager-app
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Para dados locais de demonstracao, aplique as migracoes, defina `SEED_ADMIN_PASSWORD` e `SEED_VIEWER_PASSWORD` (minimo 12 caracteres) e execute `npm run seed:dev`. O seed nao possui senhas padrao.

### Rodar aplicação e banco com Docker

Crie um arquivo `.env` na raiz, configure as variáveis necessárias conforme [o guia de variáveis](docs/variaveis-de-ambiente.md) e gere um `BETTER_AUTH_SECRET` forte antes de executar:

```powershell
docker compose up --build -d
```

A aplicação ficará em `http://localhost:3000`. O banco usa volume persistente. Para parar: `docker compose down`; para apagar o banco local junto, `docker compose down -v`.

### Deploy web

O projeto gera uma build standalone do Next.js e inclui `Dockerfile` e `docker-compose.yml`. Em produção, use PostgreSQL gerenciado e configure `DATABASE_URL` no ambiente da plataforma com as credenciais do banco; não use o banco local do Compose como banco de produção. O container aplica `prisma migrate deploy` antes de iniciar o servidor.

Configure as variáveis de integração descritas em [o guia de variáveis](docs/variaveis-de-ambiente.md) como secrets da plataforma. Use HTTPS, senhas fortes, backups e um serviço de cron externo chamando `GET /api/cron/regua` diariamente com `Authorization: Bearer CRON_SECRET`. Configure `FRAME_ANCESTORS` com os domínios do Coral autorizados a embutir a aplicação, por exemplo: `'self' https://coral.suaempresa.com`. A política de iframe é incorporada durante o build; defina essa variável também no ambiente de build e faça novo deploy quando mudar os domínios. É uma lista de origens CSP, mantendo as aspas simples em torno de `'self'`.

O Docker Compose serve para desenvolvimento e validação do container. Para o deploy de demonstração no Render, consulte [o guia de publicação](docs/publicar-no-render.md). Se o serviço estiver conectado pela URL pública do repositório, após enviar commits à branch main inicie o deploy pelo painel do Render.
 Acesse a aplicação publicada: [Toll Manager App](https://toll-manager-app.onrender.com).

## Páginas

- `/`: indicadores, alertas e os lotes mais recentes (números calculados no servidor); atalhos de administração.
- `/compilacao`: consulta passagens pendentes e permite compilação manual quando um grupo não pôde ser compilado automaticamente.
- `/lotes`: busca e filtro por status.
- `/lotes/[id]`: detalhes, passagens, link, eventos da régua e consulta sob demanda do status Adyen.
- `/painel`: painel de acompanhamento por período, loja, situação e etapa, com comparação ao período anterior, gráfico, tabela por loja, funil da régua, saúde das integrações (inclui a última sincronização com o Coral) e exportação em Excel.
- `/configuracoes/regua` (administradores): prazos da régua em dias após a emissão (padrão D+2, D+5 e D+7) e validade do link de pagamento (padrão 48 h), usados pela rotina automática.
- `/tratamento-manual`: lotes que passaram por toda a régua sem pagamento (aviso de cobrança extrajudicial). Administradores geram o link de pagamento de um lote ou de vários de uma vez (cobrança em lote).
- `/cancelamentos` (perfil Financeiro e administradores): fila de cobranças já pagas que a ConectCar cancelou depois, com motivo, valor e passagens. O financeiro assume o caso e registra a tratativa (estorno, crédito, nova cobrança ou sem devolução, com valor devolvido e protocolo); `/cancelamentos/[id]` mostra o caso e o histórico. O cancelamento é registrado no detalhe do lote pago (botão "Registrar cancelamento da ConectCar") ou, no futuro, pela integração com o Coral (`origem = CORAL`, mesma função `registrarCancelamento`). O lote continua pago; só o caso entra na fila.
- `/auditoria` (somente o administrador master): registro de compilações manuais, consultas à Adyen, sincronizações manuais, exportações, alterações de prazos e de usuários.

## Integrações e contratos canônicos


- `POST /api/locacoes/sincronizar`: recebe `[{numeroContrato, cpfCliente, telefoneCliente?, placa, dataRetirada, dataDevolucao, lojaRetirada}]` do Coral; autenticação `Bearer CORAL_RENTALS_SYNC_SECRET`.
- `POST /api/passagens`: recebe do Coral de 1 a 500 passagens no formato `{idCoral, numeroContrato, cpfCliente, telefoneCliente?, placa, tag, praca, rodovia, dataHora, valorCentavos, lojaRetirada}`. Exige `Authorization: Bearer CORAL_PASSAGES_SYNC_SECRET`. Após importar, compila automaticamente as passagens pendentes daquele envio, agrupadas por contrato e CPF, e inicia a etapa D+0. `idCoral` é único; reenvios não duplicam passagens nem lotes já criados. Se um grupo for inválido, ele permanece pendente e a resposta informa a falha para permitir correção e compilação manual. `valorCentavos` deve ser inteiro em centavos.
- `POST /api/passagens/sincronizar`: busca passagens no Coral em `GET /api/fleet/management/tag/public/events/conectcar/toll-data` (configurada por `CORAL_TOLL_DATA_URL`). O Coral deve devolver o mesmo contrato de `POST /api/passagens` (todos os campos obrigatórios, `valorCentavos` inteiro, `dataHora` com fuso, CPF só dígitos); registros fora do contrato são rejeitados e informados na resposta. O `idCoral` é preservado, então a mesma passagem recebida pelos dois caminhos não duplica. Aceita sessão de administrador ou `Authorization: Bearer CRON_SECRET`; também roda no cron diário e pelo botão "Sincronizar Coral" em `/compilacao`. Sem corpo, busca os últimos `CORAL_TOLL_DATA_LOOKBACK_DAYS` dias (padrão 7); para recuperar um período passado, envie `{"startDate":"AAAA-MM-DD","endDate":"AAAA-MM-DD"}` (até 31 dias, limite do Coral). Todas as páginas da resposta (`{data:{total,page,pageSize,data}}`) são lidas.
- `POST /api/lotes/compilar`: cria o lote e grava tarefas D+0 numa outbox persistente. Tenta executá-las imediatamente; falhas temporárias são repetidas pelo cron com espera crescente e até 10 tentativas. Tarefas sem configuração de integração aguardam configuração e são verificadas diariamente.
- Rotina automática: com `AGENDADOR_INTERNO=true` o próprio módulo roda a rotina a cada `AGENDADOR_INTERVALO_MIN` minutos (padrão 60), sem configurar nada na AWS. Alternativa: chamar `GET` ou `POST /api/cron/regua` com `Authorization: Bearer CRON_SECRET` (cron-job.org, EventBridge…). Régua: D+0 link de 48 h + template 1; D+2, com o link vencido, débito no cartão (aprovado: template 2; recusado: novo link de 48 h + template 3); D+5 novo link + template 4 (última cobrança); D+7, com o link vencido, débito no cartão (aprovado: template 5; recusado: template 6, cobrança extrajudicial, e o lote vai para tratamento manual). Uma etapa por execução e pelo menos 48 h entre mensagens. Lote pago sai da régua imediatamente, sem risco de débito duplicado. O débito no cartão é feito pelo Coral (carteira) e requer `CORAL_WALLET_ENCODE`; os canais WhatsApp e e-mail ficam registrados como "aguardando configuração" até os templates oficiais serem definidos.
- `POST /api/webhooks/adyen`: exige HMAC configurado em `ADYEN_HMAC_KEY`.
- `POST /api/webhooks/whatsapp`: contrato `{messageId,status,details?}` e `Authorization: Bearer WHATSAPP_WEBHOOK_TOKEN`.
- `GET /api/lotes/[id]`: retorna lote, passagens e auditoria.
- `POST /api/lotes/[id]/consultar-adyen`: consulta o status do link na Adyen; exige sessão de administrador. Só atualiza o lote como pago após validar status, referência, moeda e valor.

As integrações externas ainda não foram conectadas nem validadas com os fornecedores. O adaptador WhatsApp assume `POST {to,text,reference}` e pode retornar `{messageId}`; para retentativas seguras, o gateway precisa deduplicar pelo campo estável `reference`. O adaptador de consulta de token Coral assume `POST {numeroContrato,cpfCliente}` e resposta `{storedPaymentMethodId}`. Confirme autenticação, payloads, idempotência e tratamento de erros com cada fornecedor antes de habilitar em produção. PAN e CVV não são armazenados.

## Links de pagamento por passagem

Cada passagem tem um ID próprio (`#id` na tela do lote). No detalhe do lote, administradores geram o link de pagamento
para todas as passagens em aberto (padrão) ou só as marcadas; a taxa do lote vai no link que cobre todas as que restam.
Cada link é gravado com as passagens que cobre e é enviado ao Coral com a referência `LINK_<id>`.

- `POST /api/links` (administradores, sessão): `{ "loteId" | "contrato" | "passagemIds": [...] }`. Por lote ou contrato cobre
  todas as passagens em aberto, ou só as de `passagemIds`; só com `passagemIds` descobre o lote pelas passagens.
- `POST /api/links/lote` (administradores, sessão): `{ "loteIds": [...] }` (até 50). Um link por lote, com o resultado de cada
  um (uma falha não impede os demais).
- **Consulta ao Coral (baixa automática):** o Coral recebe o aviso de pagamento da Adyen e o módulo consulta o Coral
  (`CORAL_PAYMENT_STATUS_URL`) na rotina agendada, antes de a régua agir, e sob demanda no botão de consultar do lote
  (`POST /api/lotes/[id]/consultar-pagamento`). Contrato provisório (o pedido ao time de TI do Coral):
  `GET …?references=LINK_<id>,LOTE_<id>` -> `{ data: [{ reference, status: "PAID" | "PENDING" | "EXPIRED" | "REFUSED", valorCentavos | amount, paidAt,
  paymentMethod, transactionId, updatedAt, regua: { etapa: "D+2", proximaEtapa, proximaEm, encerradaMotivo: "pago" | "extrajudicial" | "cancelado",
  comunicacoes: [{ etapa, template, canal, enviadoEm, entrega }], debito: { resultado, em } } }] }`. Idempotente. Com valor diferente do link não
  baixa (alerta de divergência). Link pago que cobre só parte das passagens abate o lote e a régua segue com o restante; sem passagem em
  aberto, o lote é baixado e a régua encerra. Pagamento duplicado (lote já pago ou cancelado) gera alerta de estorno. Com a consulta ligada, a
  régua do módulo confirma no Coral que o link não foi pago antes de debitar o cartão e, sem conseguir confirmar, adia o débito.
- **Régua executada pelo Coral:** com `REGUA_EXECUTOR=coral` o módulo só acompanha e exibe a situação da régua informada pelo Coral (seção "Régua no
  Coral" no detalhe do lote); a etapa e o encerramento por cobrança extrajudicial passam a valer no lote e alimentam o painel e o tratamento manual.
- `POST /api/webhooks/pagamento` (Bearer `PAGAMENTO_WEBHOOK_TOKEN`): rota opcional, caso o Coral prefira avisar o módulo em vez de ser consultado.
  Corpo: `{ "reference": "LINK_<id>", "status": "PAID" | "EXPIRED" | "REFUSED", "valorCentavos" | "amount", "paidAt", "paymentMethod", "transactionId" }`.

## Perfis de acesso

- **master / admin:** tudo, inclusive o tratamento dos cancelamentos da ConectCar (descartar um registro é só dos administradores).
- **financeiro:** leitura como a visualização, mais registrar e tratar os cancelamentos da ConectCar. Atribuído na Gestão de Usuários.
- **viewer (visualização):** somente leitura.

## Configuração

Consulte [o guia das variáveis de ambiente](docs/variaveis-de-ambiente.md) (tambem em [PDF](docs/variaveis-de-ambiente.pdf)) para saber o que configurar no .env.

Preencha `.env` local com as URLs, tokens e chaves. Nunca publique credenciais. A integração de cartão tokenizado depende de autorização, consentimento e disponibilidade do token no Coral. O cron deve ser invocado por um scheduler persistente; acessar a página não executa a régua.

Antes de publicar: confirme os contratos das integracoes, valide payloads e HMAC, configure retentativas, backups, observabilidade, HTTPS e politica de iframe do Coral. Rotas de dados exigem sessao Better Auth; rotas administrativas exigem perfil admin. O Docker Compose exige `BETTER_AUTH_SECRET` no `.env`.

