# Importar histórico de outro sistema (A5) — design

Data: 2026-12-05

## Objetivo

Uma instância nova do Wazzy nasce sem histórico. O remarketing precisa saber
**quem já falou e por qual conexão**, de forma segmentável por tag, para montar
campanhas já no primeiro dia. A A5 traz esse histórico de outro sistema (o
**SwEasy**) para dentro do Wazzy.

Como o formato de export do SwEasy é incógnito, **não** importamos o formato
dele direto. Definimos um **contrato canônico nosso** e importamos contra ele. A
conversão "export do SwEasy → contrato canônico" é uma etapa à parte, fora do
backend (ver "Fora do escopo"). Isso isola a incógnita do formato num único
ponto e mantém o backend estável, independente de qual sistema de origem venha
depois.

Este documento descreve o **desenho em fases** da A5 e detalha o que o **PR1
(Fase 1)** entrega.

## Desenho em fases

A A5 foi quebrada em fases para que o histórico mínimo útil ao remarketing
(contatos + tags + por qual conexão falaram) chegue primeiro, sem travar na
parte de volume alto.

### Fase 1 — contatos (ESTE PR1, já implementado e aprovado)

Endpoint síncrono que ingere o contrato canônico **v1** com **contatos**
(`number`, `name`, `email?`, `connection`, `tags[]`). Cria:

- `Contact` idempotente por `(number, companyId, whatsappId)`;
- `Tag` idempotente por `(name, companyId)`;
- **um** `Ticket` de histórico `closed` por `(contato, conexão)`, para pendurar
  as tags — porque **tag só liga a Ticket**, nunca direto a Contact (ver
  "Achados técnicos").

### Fase 2 — tickets ricos (futuro)

Bloco `tickets[]` no contrato, com `externalId`, status real, datas e
atendente/fila. A idempotência passa a ser por `externalId`, o que exige uma
**nova coluna `Tickets.externalId`** (migration + decisão de produto) e permite
**múltiplos tickets por contato/conexão** — diferente da Fase 1, que mantém um
único ticket de histórico por par.

### Fase 3 — mensagens e campanhas (futuro)

`Message` (PK = id externo, idempotente) e histórico de campanhas/entregas
(`CampaignShipping`). O volume é alto, então aqui o fluxo deixa de ser síncrono:
**upload de arquivo + processamento assíncrono em fila**, não mais um POST com o
payload inteiro no corpo.

### Etapa à parte (operação, fora do backend)

O conversor **SwEasy → contrato canônico** é um script de operação, fora deste
repositório. É nele, e só nele, que mora a incógnita do formato do SwEasy. O
backend nunca conhece o SwEasy; conhece apenas o contrato canônico.

## Contrato canônico v1

Definido em `src/services/HistoryImportServices/validateImportPayload.ts`.

```jsonc
{
  "schemaVersion": 1,
  "contacts": [
    {
      "number": "5511999999999",
      "name": "Fulano",            // opcional
      "email": "fulano@ex.com",    // opcional
      "connection": { "whatsappId": 12 },  // ou { "name": "Comercial" }
      "tags": ["Lead", "SP"]
    }
  ]
}
```

- `connection` identifica a conexão (Whatsapp) por `whatsappId` **ou** por
  `name`. É resolvida **sempre** dentro do `companyId` do usuário.
- `tags[]` são nomes; são criadas on-the-fly se não existirem.

Regras de envelope (falham o request inteiro, com status HTTP):

| Situação | Status | Código |
|---|---|---|
| corpo ausente/não-objeto | 400 | `ERR_INVALID_PAYLOAD` |
| `schemaVersion` != 1 | 400 | `ERR_INVALID_SCHEMA_VERSION` |
| `contacts` ausente ou vazio | 400 | `ERR_NO_CONTACTS` |
| mais de 2000 contatos | 422 | `ERR_IMPORT_TOO_LARGE` |

O teto de **2000 contatos por importação** (`MAX_CONTACTS_PER_IMPORT`) é o que
mantém o PR1 viável de forma síncrona; acima disso é a Fase 3 (fila).

## O que o PR1 entrega

### Rota

| Rota | Quem | O que faz |
|---|---|---|
| `POST /history/import` | `isAuth` | ingere o contrato canônico v1 (contatos), síncrono |

`companyId` vem **sempre** de `req.user` — nunca do corpo. Resposta `200` com
`{ schemaVersion, summary }`.

Arquivos: `routes/historyImportRoutes.ts`, `controllers/HistoryImportController.ts`,
`services/HistoryImportServices/{validateImportPayload,ImportHistoryService}.ts`.
Registrada em `routes/index.ts`. **Sem migration** (a Fase 2 é que trará a de
`Tickets.externalId`).

### Importação offline

O importador **não** chama `CheckContactNumber` nem o `wbot`: não valida o
número contra o WhatsApp, não baixa avatar, não toca a sessão. É um ingestor de
dados histórico, não um fluxo de mensagem. Isso o torna rápido, previsível e
sem efeito colateral na conexão.

A validação de número é apenas sintática: remove tudo que não é dígito; se
sobrar vazio, é erro de linha. Grupos (`@g.us` / qualquer `@`) estão **fora do
escopo** do PR1 e viram erro de linha.

### Idempotência

Reimportar o mesmo payload não cria nada novo:

- **Contact**: `findOrCreate` por `(number, companyId, whatsappId)`. O
  `whatsappId` vem da conexão resolvida — é o discriminador de "por qual conexão
  o cliente falou" (ver achados técnicos).
- **Tag**: `findOrCreate` por `(name, companyId)`. A `color` fica **fora** do
  `where` (só em `defaults`), senão uma tag recolorida duplicaria.
- **Ticket**: via `FindOrCreateTicketService` em modo histórico (`closed`), que
  reusa por `(contato, conexão)`.
- **TicketTag**: associação **aditiva** por `findOrCreate` em
  `{ ticketId, tagId }` — `TicketTag` não tem índice único, então associar duas
  vezes duplicaria sem o `findOrCreate`.

### Não sobrescreve dado existente

Em contato que já existe:

- `name` só é preenchido se o atual estiver vazio **ou** ainda for o próprio
  número (placeholder);
- `email` só é preenchido se o atual estiver vazio.

Caso contrário o contato é contado como `skipped`. O import nunca apaga nem
troca um nome/email já curado.

### Ticket de histórico para as tags

Como **tag só vive em Ticket** (nunca em Contact), para o remarketing conseguir
segmentar por tag o PR1 cria **um ticket `closed` de histórico por
(contato, conexão)** e pendura as tags nele via `TicketTag`. Sem esse ticket, as
tags importadas não teriam onde se ligar e a segmentação por tag não funcionaria
(a cadeia de público de campanha é Tag → TicketTag → Ticket → Contact; ver
`reference_campaign_taglist_snapshot` na memória).

### Erro por linha (não aborta o lote)

Um problema numa linha vira uma entrada em `summary.errors[]` e o lote continua.
Casos:

| Código | Situação |
|---|---|
| `ERR_INVALID_CONTACT` | linha não é objeto |
| `ERR_CONNECTION_REQUIRED` | `connection` ausente |
| `ERR_NUMBER_REQUIRED` | `number` ausente |
| `ERR_GROUP_UNSUPPORTED` | número de grupo (`@g.us`) |
| `ERR_INVALID_NUMBER` | número vazio após normalização |
| `ERR_CONNECTION_NOT_FOUND` | conexão inexistente ou de outra empresa |
| `ERR_IMPORT_ROW` | qualquer exceção inesperada na linha |

A conexão de outra empresa cai em `ERR_CONNECTION_NOT_FOUND` porque é resolvida
com `companyId` no `where` — é a fronteira de isolamento entre empresas.

### Resposta (`summary`)

```jsonc
{
  "schemaVersion": 1,
  "summary": {
    "contactsCreated": 0,
    "contactsUpdated": 0,
    "contactsSkipped": 0,
    "tagsCreated": 0,
    "ticketsCreated": 0,
    "ticketsReused": 0,
    "errors": []
  }
}
```

## Achados técnicos

Pontos do modelo de dados que a A5 depende e que não são óbvios pelo código:

- **Uniqueness real do Contact é composta `(number, companyId, whatsappId)`.** O
  `@Unique` em `Contact.number` (`src/models/Contact.ts`) está **obsoleto** — a
  constraint do banco é a composta, criada pela migration `20240902150531`. É
  assim que o sistema modela "por qual conexão o cliente falou": o mesmo número
  pode ter uma linha de Contact por conexão, na mesma empresa. Por isso o
  importador faz `findOrCreate` próprio por essa tripla.
- **`CreateOrUpdateContactService` não seta `whatsappId`** (bug conhecido: a
  condição de atualização é sempre-falsa). Por isso o PR1 **não** reusa esse
  serviço para gravar contato; faz o `findOrCreate` direto.
- **Tag só liga a Ticket, nunca a Contact** (via `TicketTag`, sem índice único).
  Daí a necessidade do ticket de histórico.

## Observação do QA (informativa)

A contagem `ticketsCreated` vs `ticketsReused` no summary usa um `findOne`
*probe* **sem filtro de status** antes de chamar o `FindOrCreateTicketService`.
Isso pode fazer a contagem divergir do que o service de fato criou/reusou em
cenários de borda. É **divergência só estatística no summary** — não afeta dados
nem idempotência (o `FindOrCreateTicketService` continua idempotente por
`(contactId, companyId, whatsappId)`). Registrado aqui para não virar "bug" numa
auditoria futura do summary.

## Fora do escopo (do PR1)

- Tickets ricos, `externalId`, múltiplos tickets por contato/conexão → **Fase 2**.
- Mensagens e histórico de campanhas, upload + fila → **Fase 3**.
- O conversor SwEasy → contrato canônico → **etapa de operação**, fora do backend.
- Validação de número contra o WhatsApp (`CheckContactNumber`) e grupos.

## Testes

Testes unitários (Jest), `tsc` limpo:

- `validateImportPayload.spec` — envelope e shape de linha.
- `ImportHistoryService.spec` (14 casos) — idempotência, não-sobrescrita, erro
  por linha, ticket de histórico e associação de tags.
