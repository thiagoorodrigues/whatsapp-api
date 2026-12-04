# Atendente (dono) do ticket na campanha

Data: 2026-12-04 · Repositórios: `whatsapp-api` (frontend em `whatsapp-app` é etapa posterior)

## Objetivo

Uma campanha pode definir e preservar o atendente (dono, `userId`) do ticket ao
disparar. Assim o remarketing em massa não precisa mais fatiar campanhas por
(conexão × atendente): uma única campanha atribui os tickets ao atendente certo.

A mesma entrega fecha um furo no lookup do ticket, que em cenário multi-conexão
fragmentava o histórico do contato (ver "Lookup do ticket").

Fora do escopo desta etapa: a tela de campanha no `whatsapp-app` (select de
atendente + checkbox "manter atendente") e a tradução do código de erro novo.

## Dados

Migration `20261204120000-add-attendant-to-campaigns.ts` em `Campaigns`:

- `attendantId` INTEGER, nulo, FK para `Users` (`onUpdate: CASCADE`,
  `onDelete: SET NULL`). O atendente que vira dono (`userId`) do ticket no
  disparo. `SET NULL`: remover o usuário não remove a campanha.
- `keepAttendant` BOOLEAN, `allowNull: false`, `defaultValue: false`. Quando
  `true`, ao reaproveitar um ticket que já tem dono, não troca o dono.

No model `Campaign`: `attendantId` com `@ForeignKey(() => User)` e
`@BelongsTo(() => User) attendant` — alias `attendant` para não colidir com a
associação `user` do próprio `Ticket`; e `keepAttendant` com `@Default(false)`.

## Backend

**Validação (`CreateService`, `UpdateService`).** Quando `attendantId` vem no
corpo, ele precisa ser um usuário da mesma empresa: busca por
`{ id: attendantId, companyId }`; se não achar, `AppError`
`ERR_CAMPAIGN_INVALID_ATTENDANT` (400). O `companyId` usado é sempre o de
`req.user` — o `CampaignController` sobrescreve o `companyId` do corpo com o do
usuário logado tanto no `store` quanto no `update`.

**Exibição (`ShowService`).** Inclui `{ model: User, as: "attendant",
attributes: ["id", "name"] }` para a campanha trazer o atendente escolhido.

**Disparo (`queues.ts` → `SaveCampaignMessageService`).** O job passa
`attendantId: campaign.attendantId` e `keepAttendant: campaign.keepAttendant`
ao serviço. A regra do dono (`userId`), aplicada antes do
`SaveSentMessageService`, é:

- Ticket **novo**: nasce com `userId = attendantId ?? null`.
- Ticket **reaproveitado**:
  - `keepAttendant === true` **e** o ticket já tem dono → preserva o dono;
  - senão, se `attendantId` veio → o ticket passa a ser do `attendantId`;
  - senão → não mexe no `userId` (comportamento antigo).

Semântica: "atribui ao atendente, mas nunca rouba um ticket que já é de alguém"
(quando `keepAttendant=true`).

**Retrocompatibilidade.** Campanha sem os campos novos (`attendantId` nulo,
`keepAttendant=false`) dispara exatamente como antes: o `userId` do ticket fica
intocado.

## Lookup do ticket (furo corrigido)

Em `SaveCampaignMessageService`, a busca do ticket do contato passou a casar por
`{ contactId, companyId }` — **sem `whatsappId`**. O `whatsappId` é usado só na
**criação** de um ticket novo. Assim, um ticket já existente do mesmo contato em
**outra conexão** é reaproveitado, em vez de criar um ticket órfão por conexão.

**Risco documentado e aceito:** a mensagem da campanha fica gravada sob a conexão
do ticket reaproveitado, não sob a conexão de disparo da campanha. O
`ticket.whatsappId` de tickets reaproveitados **não** é alterado.

## Testes

- `SaveCampaignMessageService.spec.ts` (atualizado): regra do `userId` para
  ticket novo e reaproveitado (incluindo o guard do `keepAttendant`) e lookup
  por `contactId + companyId`.
- `UpdateService.spec.ts` (novo) e `CampaignController.update.spec.ts` (novo):
  validação do `attendantId` por `companyId` e uso do `companyId` de `req.user`.
- 16 testes passando; `tsc --noEmit` limpo.
