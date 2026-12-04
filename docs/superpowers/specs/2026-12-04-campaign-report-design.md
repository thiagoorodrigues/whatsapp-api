# Relatório agregado por campanha

Data: 2026-12-04 · Repositório: `whatsapp-api` · Branch: `feat/b5-campaign-report`

## Objetivo

Oferecer um relatório nativo **agregado por campanha**. Antes só existiam os
`CampaignShipping` crus devolvidos pelo `ShowService`, e o cálculo de totais e
taxas ficava no front (`whatsapp-app`, página `CampaignReport`). Agora o backend
devolve diretamente contagens por status e as taxas de entrega e de resposta.

Depende da B7 (ver "Dependências").

## Endpoint

`GET /campaigns/:id/report` (`src/routes/campaignRoutes.ts`), com os mesmos
guards dos demais endpoints de campanha: `isAuth` + `campaignsInPlan`
(`requirePlanFeature("useCampaigns")`).

Handler `report` em `CampaignController.ts`: lê `id` de `req.params` e
`companyId` de `req.user`, repassa para o `ReportService` e devolve `200` com o
JSON. Nenhum outro endpoint foi alterado.

### Resposta

```jsonc
{
  "campaign": {
    "id", "name", "status", "confirmation", "scheduledAt", "completedAt"
  },
  "counts": {
    "total",                 // soma real de todos os buckets
    "delivered",
    "pending",
    "dropped",
    "failed",
    "confirmationRequested", // confirmação SOLICITADA (compat front)
    "confirmed",             // confirmação RESPONDIDA (confirmedAt != null)
    "optedOut"               // fixo em 0 até a B2
  },
  "rates": {
    "deliveryRate",          // delivered / total
    "responseRate"           // confirmed / delivered
  }
}
```

Taxas são **fração 0..1** (ex.: `0.8`), não percentuais — o front formata.

## Escopo por empresa (companyId)

`ReportService` busca `Campaign.findOne({ where: { id, companyId } })`. Se não
achar, lança `AppError("ERR_NO_CAMPAIGN_FOUND", 404)` — o mesmo 404 tanto para
campanha inexistente quanto de outra empresa, para não vazar dados nem permitir
enumeração de ids válidos.

Isso **corrige o gap** do `ShowService` vizinho, que faz
`Campaign.findByPk(id)` **sem** filtrar por `companyId` (qualquer usuário logado
com o plano lê campanha de outra empresa trocando o id na URL). Endpoints novos
de campanha devem sempre validar `companyId`. O `ShowService` segue sem o filtro
e é candidato a correção à parte (fora do escopo da B5).

## Agregação

Feita no banco, sem carregar linhas:

- **Buckets por status:** `CampaignShipping.findAll` com
  `attributes: ["status", [fn("COUNT", col("id")), "count"]]`, `group: ["status"]`
  e `raw: true`. Buckets `delivered`/`dropped`/`failed`/`pending` vêm do `status`
  da B7. Status `null` ou desconhecido (linhas pré-B7 que escaparam do backfill)
  cai em `pending`. `total` é a soma real de **todos** os buckets, inclusive os
  nulos.
- **confirmed** e **confirmationRequested:** cada um via `CampaignShipping.count`
  com `Op.ne: null` em `confirmedAt` / `confirmationRequestedAt`.
- **Taxas:** `computeRates({ total, delivered, confirmed })` — função pura
  exportada, sem acesso a banco, testável isoladamente. Tem guarda de divisão por
  zero (denominador 0 → taxa 0, nunca `NaN`).

## Semântica e limitações

- **`confirmed` = respondeu** ao fluxo de confirmação (`confirmedAt != null`).
  Só existe em campanha com `confirmation = true`; campanha sem confirmação nunca
  tem `confirmed`, logo `responseRate = 0`. É o número honesto de respostas.
- **`confirmationRequested`** (confirmação *solicitada*, `confirmationRequestedAt`)
  também é devolvido por compatibilidade: o card atual do front calcula
  "Confirmações" por `confirmationRequestedAt`, não por `confirmedAt`.
- **`delivered`** vem do `status` (contrato B7), não de `deliveredAt`, coerente
  com o backfill das migrations B5/B7.
- **`optedOut`** fixo em `0`. Opt-out/descadastro é a B2 (futura); o campo já vai
  no shape para que o formato fique estável quando a B2 chegar.

## Dependências

Empilhada sobre `feat/b7-shipping-status`: usa as colunas `status`/`failReason`
de `CampaignShipping` introduzidas na B7. Sem a B7, `status` não existe e a
agregação por bucket não funciona.

## Testes

`src/services/CampaignService/__tests__/ReportService.spec.ts` — 3 casos de
`computeRates` (total 0 sem `NaN`; `delivered` 0; caso normal fracionário). tsc
limpo.

## Futuro / opcional

- Front (`whatsapp-app`, página `CampaignReport`, etapa posterior): pode passar a
  consumir este endpoint em vez de calcular a partir do show cru.
- `optedOut` passa a ter valor real quando a B2 (opt-out) chegar.
- Corrigir o escopo por `companyId` no `ShowService` (gap pré-existente).
