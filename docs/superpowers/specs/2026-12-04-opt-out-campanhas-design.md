# Opt-out automático de campanhas + blocklist — design

Data: 2026-12-04

## Objetivo

Um contato responder uma palavra-chave (`SAIR`, `PARAR`, `CANCELAR`) e ficar
bloqueado automaticamente em **todas as campanhas futuras da empresa**, sem
ninguém precisar mexer em lista. E uma API REST para gerir essa blocklist
(ver, adicionar à mão, remover).

Hoje não existe opt-out: quem quer sair de campanha tem que ser tirado manualmente
da lista, e não há onde guardar "esse número não quer mais receber". Pior: o
público da campanha vem de `ContactListItem`, não de `Contact`, então um "SAIR"
pode chegar de um número que nem é `Contact` — não há onde marcar o bloqueio.

Sucesso: um "SAIR" tira o número das próximas campanhas da empresa, sem afetar o
atendimento/ticket, e sem quebrar a finalização das campanhas.

## Solução

### Tabela dedicada `Blocklist` (não campo no Contact)

Nova tabela `Blocklists`, uma linha por `(companyId, number)`, com índice UNIQUE
composto, FK `companyId → Companies` `onDelete CASCADE`. Colunas: `source`
(`"opt-out" | "manual"`, default `"manual"`) e `reason` (nullable).

A decisão de **tabela dedicada por `(companyId, number)`, e não um campo em
`Contact`**, é central: a audiência de campanha vem de `ContactList →
ContactListItem` (ver `getCampaign` em `src/queues.ts`), que é uma tabela
separada de `Contacts` e sem associação com ela. Muitos itens de lista importada
não têm `Contact` correspondente, e um "SAIR" pode vir de um número que nem é
`Contact`. Um flag em `Contact` não alcançaria esse público. A chave natural é
`number + companyId`, cruzada com `ContactListItem.number`.

- Model: `src/models/Blocklist.ts`
- Migration: `src/database/migrations/20261204120000-create-blocklists.ts`
- Registrado em `src/database/index.ts`.

### Helper puro de palavra-chave

`src/helpers/optOutKeywords.ts` expõe `OPT_OUT_KEYWORDS = ["SAIR","PARAR","CANCELAR"]`
e `matchesOptOut(text, keywords?)`. A mensagem é normalizada (NFD, remove acento,
lowercase, qualquer não-letra/dígito vira espaço, trim) e o match é **exato**
contra a keyword normalizada — não "contém". Assim `"sair!"`, `" Sair "`, `"saír"`
casam, mas `"não quero sair"` não (evita falso positivo). Módulo puro, sem
Baileys nem Sequelize, para teste unitário barato.

### OptOutService no inbound (dois canais)

`src/services/InboundServices/OptOutService.ts` (`verifyOptOut`): no inbound, se
`fromMe` → ignora; se a mensagem casa uma keyword → grava `(companyId, number)`
na `Blocklist` via `findOrCreate` (idempotente), `source = "opt-out"`.
`number = inbound.sender.jid` só dígitos.

Wire nos **dois** canais, ao lado do `verifyRecentCampaign`, dentro de
`try/catch` tolerante (um erro aqui não derruba o processamento da mensagem):

- `src/services/WbotServices/wbotMessageListener.ts` (~80)
- `src/channels/whatsmeow/handlers.ts` (~152)

Não toca no atendimento/ticket — é só registro de bloqueio.

### Filtro no dispatch (`getCampaign`)

`getCampaign` (`src/queues.ts`) resolve o `companyId` da campanha, busca os
números bloqueados da empresa e aplica `number { [Op.notIn]: bloqueados }` no
`where` do include de `ContactListItem`. Guard: só aplica se houver bloqueados —
`notIn: []` gera SQL inválido no Sequelize 5.

O filtro fica **no próprio `getCampaign`** (não só no loop de disparo) de
propósito: `verifyAndFinalizeCampaign` compara o tamanho da lista do `getCampaign`
com os shippings entregues. Filtrar num ponto só (preparo vs. finalização) faria
a campanha nunca fechar. Como os dois lados usam a mesma lista filtrada, a
finalização continua correta.

### API REST de blocklist

`src/controllers/BlocklistController.ts` + `src/routes/blocklistRoutes.ts`
(registrado em `src/routes/index.ts`). Todas as rotas `isAuth`; `companyId`
sempre de `req.user` (nunca do body); `number` normalizado a dígitos.

| Método | URL | Corpo | Resposta |
|---|---|---|---|
| GET | `/blocklist` | — | lista da empresa (`id`, `number`, `source`, `createdAt`, desc por data) |
| POST | `/blocklist` | `{ number }` | registro criado/existente (idempotente, `source "manual"`) |
| DELETE | `/blocklist/:number` | — | `{ message }` |

## Decisões de produto

- **Palavras-chave fixas** `["SAIR","PARAR","CANCELAR"]` — `matchesOptOut` já
  aceita uma lista por parâmetro, gancho para tornar configurável por empresa
  depois.
- **Match exato** da mensagem normalizada, não "contém".
- **Opt-out global por empresa**: bloqueia em todas as campanhas da empresa, não
  por campanha.
- **Escopo só campanhas**: não afeta atendimento/ticket.

## Fora do escopo (futuro)

- Mensagem de confirmação de descadastro ao contato.
- Guard de opt-out **no meio de uma campanha já preparada**: marcar o shipping
  como `dropped` com `failReason` "opt-out" reaproveitando `status`/`failReason`
  do B7 — fica para quando B2 e B7 estiverem juntos. Hoje o filtro só vale para
  campanhas preparadas **depois** do bloqueio.
- Palavras-chave configuráveis por empresa.
- UI de front para a blocklist.

## Testes

- `src/helpers/__tests__/optOutKeywords.spec.ts` — normalização e match exato.
- `src/services/InboundServices/__tests__/OptOutService.spec.ts` — `fromMe`
  ignorado, keyword grava na blocklist, idempotência.
- 11 testes; `tsc` limpo.
