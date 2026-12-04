# Agendador de campanhas: catch-up de vencidas + edição de scheduledAt

Data: 2026-12-04
Status: aprovado (QA)

## Problema

Campanhas de remarketing que perdiam o horário não disparavam — ficavam presas
em `PROGRAMADA`. Dois cenários comuns: a API ficou fora quando o `scheduledAt`
chegou, ou o `scheduledAt` já estava mais de 1 h no passado no momento em que o
ciclo o viu.

A causa era a **janela de seleção** em `src/helpers/campaignWindow.ts`: o limite
inferior era `now - 1h`. Como `handleVerifyCampaigns` (ciclo `*/20s`) só enfileira
campanhas `PROGRAMADA` com `scheduledAt BETWEEN from AND to`, qualquer campanha
vencida há mais de 1 h caía fora da janela e nunca era selecionada — logo nunca
disparava, mesmo com a API de volta no ar.

## Correção

Em `campaignWindow.ts` o limite inferior passou de `now - 1h` para
`now - maxLag`, onde:

```
maxLag = Number(process.env.CAMPAIGN_MAX_LAG_HOURS || 24) * 1h
```

- **Teto de atraso (lag cap):** default **24 h**, configurável por env
  `CAMPAIGN_MAX_LAG_HOURS`. Campanhas vencidas dentro do teto voltam a entrar na
  seleção e disparam no próximo ciclo (≤ 20 s) — o "catch-up".
- O env é lido **dentro da função** de propósito: um valor definido em runtime
  (ex.: nos testes) passa a valer sem recriar o módulo.
- O limite superior (`now + 1h`, look-ahead) **não mudou**.

> Ponto em aberto de produto: o valor do teto pode ser ajustado conforme
> operação; 24 h é apenas o default.

## Descoberta: o `delay` do ProcessCampaign é cosmético

Ao investigar, confirmou-se que o `delay` que `handleVerifyCampaigns` calcula
(`scheduledAt - now`) é gravado no **payload** do job e apenas logado — **não** é
passado como opção `delay` do Bull. `ProcessCampaign` roda imediatamente.

O horário real de cada mensagem vem de
`campaignStart(scheduledAt) = max(scheduledAt, now)` + `sendTimes`, virando um
`sendAt` absoluto por contato, aplicado como delay do Bull em `dispatchDelay`
(que já faz `max(0, sendAt - now)`).

Consequência prática: **o catch-up não precisou mexer em delay/sendAt/
campaignStart**. Campanha vencida já dispara "agora" sem risco de delay negativo;
o único bug era a janela de seleção não a enxergar. (Detalhe de implementação
registrado na memória do projeto: `project_campaign_scheduler_timing.md`.)

## Visibilidade das campanhas além do teto

Campanhas vencidas **além** do teto (`scheduledAt < from`) continuam não entrando
na janela — e por decisão de produto permanecem `PROGRAMADA` (não somem, não são
auto-canceladas). Para não ficarem invisíveis, `handleVerifyCampaigns` ganhou uma
query leve de visibilidade:

- Seleciona `PROGRAMADA` com `scheduledAt < from` (limite de 50) e, se houver,
  emite `logger.warn` com a contagem e os ids.
- É só observabilidade: **não altera status** nem enfileira nada.

Reativação de uma campanha além do teto é operação manual: o operador reedita o
`scheduledAt`.

## Edição de scheduledAt — já funcionava

Editar o `scheduledAt` de uma campanha `PROGRAMADA` via `UpdateService.ts` **já
funcionava** e **não foi alterado**: persiste o novo horário e a campanha volta a
ser elegível assim que cair dentro da janela. Registrado aqui como "já atendido"
para fechar o requisito da demanda.

## Idempotência

O catch-up não duplica disparos, pelos mesmos mecanismos já existentes:

- `jobId` fixo `process-campaign-<id>` no `ProcessCampaign`.
- Ao rodar, a campanha passa a `EM_ANDAMENTO`, então o próximo ciclo de 20 s não
  a re-seleciona (a query filtra `PROGRAMADA`).
- Por contato: `CampaignShipping.findOrCreate` + checagem de job pendente.

## Risco anotado: avalanche na volta da API

Quando a API volta depois de um período fora, muitas campanhas vencidas podem
entrar na janela e ser enfileiradas juntas. O risco é controlado pelos intervalos
entre mensagens (`sendTimes`) e pelo timeout dos jobs — não foi adicionado
throttle específico nesta entrega. Fica como ponto de observação para produção.

## Testes

- `src/helpers/__tests__/campaignWindow.spec.ts` reescrito: 8 casos, incluindo
  campanha do minuto atual, look-ahead de 1 h preservado, vencidas dentro do teto,
  limite do teto e teto configurável via `CAMPAIGN_MAX_LAG_HOURS`. `afterEach`
  limpa o env para não vazar entre casos.
