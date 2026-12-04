# Status por item no shipping da campanha

Data: 2026-12-04 · Repositório: `whatsapp-api` · Branch: `feat/b7-shipping-status`

## Objetivo

Dar visibilidade por destinatário de uma campanha. Antes, tudo que não entregava
ficava indistinguível de "ainda não enviado": um `deliveredAt` nulo tanto podia
ser um envio pendente quanto uma desistência ou uma falha. Agora cada
`CampaignShipping` carrega um `status` próprio, distinguindo **entregue**,
**descartado** (desistência) e **falhou**.

Fora do escopo (ver "Futuro / opcional" no fim).

## Dados

Migration `20261204120000-add-status-to-campaign-shipping.ts` em `CampaignShipping`:

- `status` STRING, `allowNull: false`, `defaultValue: "pending"`. Valores:
  `pending | delivered | dropped | failed`.
- `failReason` TEXT, nulo — motivo do `dropped`/`failed`. Nulo em `pending` e
  `delivered`.
- **Backfill:** registros antigos com `deliveredAt` preenchido viram
  `status='delivered'`; os demais ficam no default `pending`.

No model `CampaignShipping`: `@Default("pending") status: string` e
`@Column(DataType.TEXT) failReason: string`.

## Gravação no dispatch

Os três pontos ficam no handler `handleDispatchCampaign` de `src/queues.ts`.

**Entregue** (~l.812). Junto do `deliveredAt`, no fim do envio bem-sucedido:
`status="delivered"`.

**Descartado** (~l.716-720). Dentro de `if (retryIn === null)` — ou seja, quando a
conexão ficou fora tempo demais e o envio é desistido —, antes do `return`:
`status="dropped"` com `failReason = SHIPPING_FAIL.connectionDown(campaign.whatsapp.id)`
("Conexão &lt;id&gt; fora há muito tempo; envio desistido."). As retentativas
intermediárias (`retryIn !== null`) **não** marcam status — o registro segue
`pending` enquanto tenta reconectar.

**Falhou** (~l.825-838). No `catch` do handler: `status="failed"` com
`failReason = err.message` truncado em 2000 caracteres. Como `campaignShippingId`
é desestruturado dentro do `try` (fora de escopo no catch), o id é relido de
`job.data` (`DispatchCampaignData`). O `update` tem `.catch(Sentry)` para não
re-lançar e mascarar a exceção original.

Os textos de motivo ficam centralizados em `SHIPPING_FAIL`, em
`src/services/CampaignService/campaignJobs.ts` (mantido fora de `queues.ts` para
ser testável sem Redis).

## Retrocompatibilidade (finalização inalterada)

`verifyAndFinalizeCampaign` (`src/queues.ts:540`) e `CancelService` continuam
decidindo **por `deliveredAt`**, não pelo novo `status` — sem regressão. A
finalização ainda marca `FINALIZADA` só quando todos os contatos têm
`deliveredAt`; o novo `status` é informativo e não participa dessa conta.

Consequência conhecida: uma campanha com itens `dropped`/`failed` não atinge
`FINALIZADA` por essa regra (fica aguardando entregas que não virão). É o
comportamento de antes da B7, mantido de propósito; tratar estados terminais na
finalização é item futuro.

`status` de `CampaignShipping` (item) e `status` de `Campaign`
(`INATIVA`/`PROGRAMADA`/`EM_ANDAMENTO`/`FINALIZADA`/`CANCELADA`) são colunas de
tabelas diferentes — não há colisão.

## Relatório

`ShowService` já inclui os `CampaignShipping` crus (`{ model: CampaignShipping }`)
na resposta. Logo `status` e `failReason` passam a aparecer no relatório atual da
campanha sem endpoint, filtro ou serializer novo. Nenhuma rota foi adicionada ou
alterada.

## Testes

`src/services/CampaignService/__tests__/campaignJobs.spec.ts` (8 passando, tsc
limpo) cobre `SHIPPING_FAIL`/regras de timing do arquivo `campaignJobs.ts`.

## Futuro / opcional

Decisões do CTO, registradas para não se perderem:

- Colunas `failedAt`/`finishedAt` — `updatedAt` já cobre, não feito.
- Propagar "ticket criado vs. reaproveitado" até o shipping — ambíguo no modo
  `randomizeMessages=false` e de custo alto, adiado.
- Finalizar campanha por estados terminais (contar `dropped`/`failed`) —
  mudaria `verifyAndFinalizeCampaign`, fora do escopo da B7.
- Novos endpoints/filtros por status — dispensáveis porque o `ShowService` já
  devolve os shippings crus.
- Front (`whatsapp-app`, etapa posterior): pode passar a exibir `status` e
  `failReason` por item no relatório da campanha.
