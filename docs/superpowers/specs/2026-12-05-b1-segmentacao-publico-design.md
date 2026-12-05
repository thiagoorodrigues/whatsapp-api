# B1 — Segmentação de público por regras (PR1 / Fase 1)

Data: 2026-12-05
Status: aprovado (QA aprovou na 2ª rodada, após a correção de performance — ver "Performance")

## Objetivo

Hoje o público de uma campanha é uma `ContactList` estática, montada fora do
disparo (manual ou via `tagListId`, que materializa um snapshot de contatos no
momento do `store`). A demanda quer **regras de audiência combináveis e
reutilizáveis** aplicadas no próprio disparo, para não depender de montar e
remontar listas à mão.

O pedido é grande, então foi desenhado **em 4 fases**. **Este documento cobre o
PR1, que entrega a Fase 1.** As fases seguintes têm escopo esboçado aqui mas
serão especificadas nos seus próprios PRs.

## Desenho em 4 fases

| Fase | Entrega | Situação |
|---|---|---|
| **1 (ESTE PR1)** | Anti-flood por N dias + excluir por tag, como campos opcionais na `Campaign`, aplicados no `getCampaign`. | **Implementado e aprovado** |
| 2 | Roteamento por conexão: conexão por-contato no disparo, com conexão padrão. | Futuro |
| 3 | Entidade reutilizável `CampaignSegment` (critérios em JSONB, aplicável a várias campanhas) + encaixe do opt-out (B2) como mais um critério. | Futuro |
| 4 | Excluir clientes ativos / com venda ou cotação recente — depende de fonte de dado de domínio (provável integração Plamev/externa). | Não especificável ainda |

Decisão de arquitetura: a Fase 1 usa **campos na própria `Campaign`** (não uma
entidade de segmento). A entidade reutilizável só aparece na Fase 3; os campos
da Fase 1 são o caminho mais curto para entregar valor sem antecipar o modelo
de dados de segmento.

## O que o PR1 entrega

### Modelo de dados

Duas colunas opcionais em `Campaigns` (migration
`20261205120000-add-audience-rules-to-campaigns.ts`, model `Campaign.ts`):

| campo | tipo | observação |
|---|---|---|
| `antiFloodDays` | INTEGER, nullable, default null | `null`/`0` = regra desligada = comportamento de hoje. `> 0` = janela em dias. |
| `excludeTagIds` | JSONB, nullable, default null | array de `Tag.id`; contatos com qualquer uma dessas tags ficam de fora. |

Ambas desligadas = o público é exatamente o de hoje (`isWhatsappValid: true`,
sem filtro adicional).

### Aplicação no `getCampaign` (`src/queues.ts`)

Os filtros entram no include de `ContactListItem` (`as: "contacts"`) como
`number: { [Op.notIn]: [...] }`, **preservando** `isWhatsappValid: true`. Filtrar
dentro do próprio `getCampaign` mantém o preparo e a finalização consistentes:
`verifyAndFinalizeCampaign` compara `count1 = contacts.length` (lista do
`getCampaign`) com os shippings entregues; se o filtro só aparecesse em um dos
lados, a campanha nunca fecharia. `getCampaign` não foi alterado nesse ponto —
só recebeu o `where` dinâmico. **Guard contra `Op.notIn: []`**: conjunto de
exclusão vazio não entra no `where` (array vazio gera SQL inválido no
Sequelize 5).

**Anti-flood** (`getAntiFloodNumbers`): exclui números que receberam
(`CampaignShipping.deliveredAt`) de **outra** campanha da mesma empresa dentro
da janela `[âncora - N dias, âncora)`.

- A **âncora é FIXA no `scheduledAt`** da campanha, não em `now`. Se fosse `now`,
  a contagem oscilaria entre o preparo e a finalização e
  `verifyAndFinalizeCampaign` nunca bateria. Campanha imediata (`scheduledAt`
  null) cai em `campaignStart()` ≈ agora; a oscilação é desprezível porque a
  janela é em dias.
- `CampaignShipping` não tem `companyId`; o `companyId` vem do JOIN
  `CampaignShipping → Campaign`. A própria campanha é excluída da contagem
  (`campaignId != id`).

**Excluir por tag** (`getTagExcludedNumbers`): tags no projeto ligam-se a
`Ticket` (via `TicketTag`), não a `ContactListItem`. A cadeia é
`TicketTag(tagId in excludeTagIds) → Ticket(companyId) → Contact → number`, e o
`number` resultante é cruzado com `ContactListItem.number`.

O conjunto final é a **união** dos dois (`mergeExcludedNumbers`); um número que
cai nas duas regras é contado uma vez (Set).

### Função pura e validação

- `audienceRules.ts` — lógica sem Sequelize/Redis, testável em dados planos:
  `mergeExcludedNumbers` / `filterEligibleNumbers` e
  `serializeExcludedNumbers` / `deserializeExcludedNumbers` (payload do cache,
  um JSON array — mantém o formato de escrita e leitura num lugar só).
- `validateAudienceRules.ts` — usada no Create e no Update:
  - `antiFloodDays`: inteiro `>= 0` ou null → senão `ERR_CAMPAIGN_INVALID_ANTIFLOOD` (400).
  - `excludeTagIds`: array de inteiros, cada tag tem de ser da **mesma empresa** →
    senão `ERR_CAMPAIGN_INVALID_TAG` (400). No Update a validação é contra
    `record.companyId`, porque o controller de update não injeta `companyId` (a
    empresa da campanha é a autoridade e não muda).

## Performance (correção da 2ª rodada de QA)

O conjunto de exclusão é **constante por run** (janela ancorada no `scheduledAt`
fixo; só olha shippings anteriores à âncora). Mas `getCampaign` é chamado uma
vez em `handleProcessCampaign` e **uma vez por contato** em
`handlePrepareContact` e `handleDispatchCampaign` (~2N+1 vezes), no caminho mais
quente do sistema. Recalcular o JOIN + os scans a cada contato era o que
reprovou a 1ª rodada.

Solução: computa o conjunto **uma vez** (no `handleProcessCampaign`, primeiro
cache miss) e cacheia no Redis via `cacheLayer`:

- chave `campaign-excluded:<id>`, TTL 24h (cobre um run completo com folga; como
  o set é determinístico no `scheduledAt`, um restart dentro da janela reusa e
  um run novo recomputa após o TTL);
- **cache hit não roda nenhuma query** — nem o `findByPk` leve de leitura das
  regras; só desserializa a string;
- **resiliente a Redis fora**: falha de leitura ou escrita cai para cálculo
  direto, nunca aborta o disparo (apenas `logger.warn`).

O `findByPk` pesado de `getCampaign` continua aplicando o `notIn` com o set, de
modo que a lista filtrada reflete no disparo e na finalização e o
`verifyAndFinalizeCampaign` segue batendo (não foi alterado).

## Decisões e limitações

- **Produto:** `antiFloodDays` null/0 = desligado. Match de tag por **número
  exato** (dígitos) — variante com/sem o 9 fica para quando o B6/`numeroBr` for
  mergeado. Entidade de segmento reutilizável só na Fase 3 (PR1 usa campos na
  `Campaign`).
- **Staleness do cache (follow-up do QA, NÃO bloqueia):** o cache não é
  invalidado no `UpdateService` (TTL 24h chaveado por id). Caminho estreito:
  EM_ANDAMENTO → cancelar → editar regras → reprogramar → reexecutar dentro de
  24h poderia servir o set antigo. **Recomendação:** invalidar
  `campaign-excluded:<id>` no Update/cancel num PR futuro.
- **Campanha imediata** (`scheduledAt` null): âncora ≈ agora; oscilação
  desprezível (janela em dias).

## Testes

- `audienceRules.spec.ts` (8 casos) sobre as funções puras.
- Suíte `CampaignService` (23 casos).
- `tsc` limpo.

## Fora de escopo (Fases 2–4)

- **Fase 2:** roteamento por conexão (conexão por-contato no disparo, conexão
  padrão).
- **Fase 3:** `CampaignSegment` (critérios em JSONB, reutilizável entre
  campanhas) + opt-out (B2) como critério.
- **Fase 4:** excluir clientes ativos / com venda ou cotação recente — depende
  de fonte de dado de domínio (provável integração Plamev/externa).
