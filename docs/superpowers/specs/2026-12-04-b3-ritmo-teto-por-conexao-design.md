# B3 — Teto diário e ritmo por conexão (anti-ban) com carry — MVP

Data: 2026-12-04
Status: aprovado (QA) — MVP

## Objetivo

Tornar nativo o controle anti-ban que hoje é feito na mão: cada conexão
(WhatsApp) passa a ter um **teto diário de mensagens** e um **espaçamento mínimo
entre disparos**, e o que excede o teto do dia **vai para o dia seguinte**
(carry) em vez de ser disparado junto.

Sucesso = uma campanha com uma lista grande numa conexão configurada respeita o
teto por dia e o intervalo mínimo, empurrando o excedente para a janela
seguinte, sem que ninguém precise fatiar a lista manualmente.

## Problema (comportamento anterior)

O ritmo de disparo de campanha era decidido só por configuração **global da
empresa** (`CampaignSetting`: `messageInterval`, `longerIntervalAfter`,
`greaterInterval`) e aplicado por **índice da mensagem na campanha** em
`sendTimes` (`campaignSchedule.ts`). Consequências:

- **Sem teto diário**: uma lista grande dispara tudo no mesmo dia, só espaçado;
  nada segura o volume por conexão.
- **Sem carry**: não existe o conceito de "sobrou para amanhã".
- **Sem noção de conexão**: o intervalo é por empresa, não por número. Duas
  conexões diferentes herdam o mesmo ritmo, e a proteção anti-ban (que é por
  número no WhatsApp) tinha que ser montada à mão, fatiando listas e agendando
  campanhas em horários diferentes.

## Solução (MVP)

### Config por conexão (modelo de dados)

Migration `src/database/migrations/20261204120000-add-rate-limit-to-whatsapps.ts`
adiciona duas colunas em `Whatsapps` (model `src/models/Whatsapp.ts`):

| coluna | tipo | observação |
|---|---|---|
| `dailyMessageLimit` | INTEGER, nullable, default `null` | teto de mensagens por janela de 24h. `null`/`0` = sem teto |
| `messageIntervalSeconds` | INTEGER, nullable, default `null` | espaçamento mínimo entre disparos, em segundos. É um **piso** por conexão |

`null` em ambas = **sem limite = comportamento de hoje, bit a bit**. Esse é o
default de banco; nenhuma conexão existente muda de comportamento após a
migration.

### Função pura `sendTimesCapped` (`campaignSchedule.ts:40`)

`sendTimesCapped(start, count, { intervalSeconds, dailyLimit, windowMs? })`
devolve o instante de cada uma das `count` mensagens:

- `k = floor(i / dailyLimit)` → em qual janela de 24h a mensagem cai;
- `pos = i % dailyLimit` → posição dentro da janela;
- `sendAt = start + k * windowMs + (pos + 1) * intervalMs`.

`windowMs` default = 86 400 000 (24h). O excedente de cada janela recomeça no
início da janela seguinte (**carry**). Com `dailyLimit <= 0` não há teto:
espaçamento plano (`start + (i + 1) * intervalMs`). O offset casa com
`sendTimes` — a primeira mensagem (`i=0`) sai **um intervalo depois** de
`start`, nunca em `start`. A `sendTimes` original ficou **intocada**.

### Wiring com gate de retrocompatibilidade (`queues.ts`, `handleProcessCampaign` ~585)

`getCampaign` (`queues.ts:386`) passou a incluir `dailyMessageLimit` e
`messageIntervalSeconds` no `include` do Whatsapp. O gate olha **somente os
campos da própria conexão**:

- conexão `null` **ou** sem nenhum dos dois campos (`!dailyLimit && !connInterval`)
  → `sendTimes(...)` idêntico ao atual (regra global
  `longerIntervalAfter`/`greaterInterval`);
- conexão com config → `sendTimesCapped(...)` com:
  - `intervalEfetivo = max(settings.messageInterval global, messageIntervalSeconds da conexão)`
    — o intervalo da conexão é **piso**; vence o maior (mesma unidade: segundos);
  - `dailyLimit = dailyMessageLimit da conexão`.

No caminho configurado, o controle por conexão **substitui** a regra global de
`longerIntervalAfter`/`greaterInterval`.

### API (conexão)

`WhatsAppController` (`store`), `CreateWhatsAppService` e `UpdateWhatsAppService`
aceitam e persistem os dois campos:

- **create**: ausente = `null`;
- **update**: ausente = **mantém** o valor atual (padrão dos demais campos);
- **sanitização** (`sanitizeRate`, nos dois services): inteiro `>= 0`, ou `null`
  quando vazio/inválido.

## Decisões tomadas

| Tema | Decisão |
|---|---|
| Definição de "dia" | **Janela rolante de 24h a partir do `campaignStart`**, não meia-noite de calendário. Timezone-free e mantém os disparos na mesma faixa de horário dia após dia (bom anti-ban) |
| Defaults de banco | `null` nas duas colunas = sem limite. Os ~200 msg/dia e ~120s sugeridos pelo cliente são **só sugestão para a UI futura**, não default de código |
| Piso de intervalo | `max(global, por conexão)` — o intervalo da conexão nunca deixa o ritmo mais rápido que o global |
| Escopo do controle | Teto/carry/espaçamento **dentro de uma campanha** |

## Fronteira MVP × Fase 2 (LER COM ATENÇÃO)

O MVP resolve o caso comum (**uma lista grande por conexão, uma campanha**).
**Ficou de fora, para a Fase 2:**

- **Coordenação de múltiplas campanhas na mesma conexão** e **teto
  compartilhado por conexão.** Hoje cada campanha calcula seu cronograma
  isoladamente, olhando só os campos da conexão — não há cursor/contador
  compartilhado. **Trade-off real:** duas campanhas simultâneas na mesma conexão
  podem, **somadas**, estourar o teto diário e colidir no tempo. A Fase 2
  precisaria de um cursor/contador por `whatsappId` (naturalmente em Redis) e/ou
  de uma query `CampaignShipping JOIN Campaign` por `whatsappId` + dia.
- **Janela de horário comercial** (restringir disparos a um intervalo do dia).
  Não implementado; a janela atual é puramente rolante de 24h.

## Riscos anotados

- **Pré-agendamento de jobs Bull com delay de vários dias.** Com carry, o
  `handleProcessCampaign` pré-agenda todos os `DispatchCampaign` de uma vez, com
  `sendAt` que pode cair daqui a vários dias (é a mesma mecânica que já existe
  hoje dentro de um dia — ver memória `project_campaign_scheduler_timing.md`).
  Para o volume-alvo é aceitável. A Fase 2 pode avaliar **reprocessar por dia**
  em vez de pré-agendar tudo de uma vez.

## Testes

`src/services/CampaignService/__tests__/campaignSchedule.spec.ts` (7 no total):
`sendTimes` preservada (3 casos) e `sendTimesCapped` (4 casos: espaçamento plano
sem teto; teto + carry para a janela seguinte; distribuição em várias janelas
com teto pequeno; `intervalSeconds` inválido/zero tratado como 0). `tsc` limpo.

## Migração e deploy

Deploy padrão (migrate + restart). A migration só adiciona colunas nullable com
default `null`; sem conexão configurada, o comportamento de disparo é idêntico
ao anterior.
