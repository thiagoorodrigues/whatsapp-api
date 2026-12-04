# Enriquecer o relatório de tickets (A4) — design

Data: 2026-12-04

## Objetivo

A operação de remarketing monta público e mede resposta a partir de
`GET /ticket/relatorio`, sem ler o banco direto. Para isso o relatório precisava
expor a **direção da última mensagem** e a **contagem de não lidas** de cada
atendimento, e aceitar **filtros** por esses dois campos — em especial para achar
o "lead que esfriou".

## O que o relatório passou a retornar

`toTicketReportRow` (em `src/services/ReportService/trackingRules.ts`) acrescenta
dois campos em cada row (uma row por atendimento / `TicketTraking`):

- `fromMe` (`boolean | null`) — direção da **última** mensagem do ticket:
  `true` = a última foi nossa; `false` = a última foi do cliente; `null` quando
  o ticket não tem a informação.
- `unreadMessages` (`number`, default `0`) — mensagens não lidas do ticket.

Os dois vêm do include de `Ticket` (`Ticket.fromMe` e `Ticket.unreadMessages`),
acrescentados aos `attributes` do include em `ListTicketsRelatorioService.ts`.

## Novos filtros (opcionais)

Query string de `GET /ticket/relatorio`, combinam com os filtros já existentes
(conexão, setor, status, período, atendente, cliente, tags) e com a paginação:

- `fromMe` = `"true"` | `"false"` — filtra pela direção da última mensagem.
  Parse **explícito**: só `"true"` ou `"false"` filtram; qualquer outro valor
  (inclusive ausência) não aplica o filtro. O parse é explícito porque o valor
  chega como string e `"false"` é truthy.
- `unread` = `"true"` → só tickets com `unreadMessages > 0`.

## Helper puro `buildRelatorioTicketWhere`

Para montar o `where` do include de `Ticket` sem espalhar lógica pelo serviço,
foi extraído o helper puro `buildRelatorioTicketWhere({ queues, fromMe, unread })`
em `trackingRules.ts`, no mesmo estilo de `buildDashboardFilter`:

- preserva o filtro de **setor** (`queueId IN (...)`, ignorando valores vazios);
- aplica `fromMe` e `unread` com a mesma semântica de parse descrita acima;
- devolve um `WhereOptions` do Sequelize, testável isoladamente.

`ListTicketsRelatorioService.ts` apenas chama o helper e injeta o resultado em
`include[ticket].where`. `TicketController.ts` repassa `fromMe`/`unread` da query
(`RelatorioQuery`) para o serviço.

## A consulta "lead que esfriou"

O caso de uso central do remarketing — achar o lead que esfriou — é resolvido
**expondo o filtro `fromMe` nos dois sentidos**, porque "esfriou" tem duas
leituras possíveis:

- `fromMe=true` → a **última mensagem foi nossa**: o lead engajou e sumiu (não
  respondeu ao nosso último contato).
- `fromMe=false` → a **última mensagem foi do cliente**: o lead escreveu e ficou
  sem resposta nossa.

> **A confirmar com o solicitante:** qual dos dois sentidos é o alvo *primário*
> do remarketing. O código já cobre ambos — a definição é de produto, não de
> implementação.

## Semântica de `fromMe` (atenção)

`fromMe` reflete a **última** mensagem do ticket, ou seja, o **estado atual** do
lead. Ele **muda a cada nova mensagem** trocada. Não é um histórico nem a direção
da primeira mensagem — é uma foto do momento.

### Alerta: `onlyFromMe` NÃO é um filtro de direção

`ListTicketsService.ts` (outro endpoint, a lista de tickets do atendimento) tem
um parâmetro `onlyFromMe` cujo nome é **enganoso**: ele **não filtra por direção
de mensagem**. Em `ListTicketsService.ts:193-194`, quando preenchido e diferente
de `"NAO"`, ele empurra um `userId` para o filtro de **atendentes** (`users`).
É, na prática, um filtro de atendente disfarçado de filtro de direção.

Esse comportamento **não foi alterado** nesta entrega. Fica o registro para não
confundir `onlyFromMe` (ListTicketsService) com o novo filtro `fromMe`
(relatório), que é de fato por direção da última mensagem.

## Fora do escopo

### `firstResponseTime` (tempo até a primeira resposta)

Ficou de fora por dois motivos:

1. **Custo em leitura:** calcular na hora da consulta exigiria subquery/N+1 por
   atendimento.
2. **Descasamento semântico:** `Message` tem `ticketId`, não `trakingId`. Quando
   o mesmo ticket teve vários atendimentos (`TicketTraking`), não dá para
   atribuir a 1ª resposta a um atendimento específico.

Caminho recomendado para uma demanda futura: uma **coluna derivada** (ex.:
`firstResponseAt` / `firstResponseSeconds`) preenchida no fluxo de mensagens, em
vez de cálculo em leitura.

### Filtro por "data da última mensagem"

Não existe campo próprio no relatório para isso. O período atual (`dataInicial`/
`dataFinal`, com `tipoData`) filtra por **data de entrada/fechamento do
atendimento** (`TicketTraking`), não pela última interação. Para "última
interação até/desde X" seria preciso um parâmetro novo filtrando
`Ticket.updatedAt` (como proxy da última mensagem) — futuro, fora deste escopo.

## Testes

`src/services/ReportService/__tests__/trackingRules.spec.ts` (25 testes): campos
novos em `toTicketReportRow` (incl. defaults `fromMe=null` / `unreadMessages=0`) e
9 casos de `buildRelatorioTicketWhere` (setor, `fromMe` nos dois sentidos, valores
inválidos que não filtram, `unread`, combinações). `tsc` limpo.
