# Higiene de número na inserção de contatos (B6)

Data: 2026-12-04
Status: aprovado no QA (rodada 2 — correção de DDD inválido)

## Objetivo

Ao inserir contatos numa lista de campanha (importação por planilha ou inserção
avulsa), hoje a lista nasce "suja":

- o **mesmo celular aparece duas vezes**, uma com o 9 (`5531988887777`) e outra
  sem (`553188887777`), gerando duplicata de disparo;
- números com **DDD inexistente** (ex. `23`, `20`) entram na lista e falham só na
  hora do disparo;
- números **sem WhatsApp** entram sem nenhum retorno para quem importou.

Esta entrega normaliza e valida o número BR **antes** de gravar, deduplica
(com/sem o 9 vira uma linha só) e devolve um resumo estruturado do import.

Sucesso = importar uma planilha com duplicatas do 9, DDD inválido e número sem
WhatsApp resulta em uma lista limpa (um registro por celular, no formato
canônico) e num retorno que diz quantos entraram e quantos foram pulados e por
quê.

## Solução

### Helper puro `src/helpers/numeroBr.ts`

`normalizarNumeroBr(cru)` — sem imports de Baileys/Sequelize (mesmo motivo do
`GetPhoneJid.ts`: o Jest 27 carrega sem esbarrar no ESM do Baileys). Fluxo:

1. remove tudo que não é dígito;
2. **país**: se começa com `55`, exige total de 12 ou 13 dígitos; senão, se tem
   10 ou 11 dígitos (DDD + local), assume BR e prefixa `55`; caso contrário →
   `PAIS_INVALIDO`;
3. **DDD**: extrai os 2 dígitos após o `55` e valida contra `dddsBrSet` → senão
   `DDD_INVALIDO` (devolve o `ddd` para o resumo);
4. **tipo/canonização** do local:
   - 8 díg começando em 2–5 → **fixo** (12 díg: `55`+DDD+8);
   - 8 díg começando em 6–9 → **celular sem o 9**, canoniza inserindo o 9
     (13 díg);
   - 9 díg começando em 9 → **celular** (13 díg);
   - qualquer outro tamanho/início → `TAMANHO_INVALIDO`.

Retorno: `{ ok: true, numero, ddd, tipo, variantes }` ou
`{ ok: false, motivo }` (`PAIS_INVALIDO` / `DDD_INVALIDO` / `TAMANHO_INVALIDO`).

`variantes` lista as formas equivalentes do mesmo telefone: para celular,
`[com 9, sem 9]`; para fixo, só ele. É o que permite a dedup casar linhas
legadas gravadas sem o 9.

> Nota de tipo: `ResultadoNumeroBr` é uma interface única com campos opcionais,
> não uma união discriminada, porque o `tsconfig` roda com `strict: false` e o
> TS não estreita a união pelo discriminante `ok` nesse modo. Em runtime a forma
> segue a spec.

### Dados `src/data/ddds-br.ts`

67 DDDs válidos do Brasil (Plano Nacional de Numeração / Anatel), exportados como
`dddsBr` (array) e `dddsBrSet` (Set para lookup O(1)).

### Importação — `src/services/ContactListService/ImportContacts.ts`

- normaliza **antes** do `findOrCreate` (ver gotcha abaixo);
- dedup em duas camadas: dentro do próprio arquivo (`Set` do número canônico) e
  no banco (`number IN variantes` + `contactListId` + `companyId`);
- grava sempre o **número canônico**;
- o `catch` do `CheckContactNumber` agora seta `isWhatsappValid = false`, salva
  e conta em `semWhatsapp` (antes o número sem WhatsApp passava despercebido);
- retorna objeto estruturado:

```ts
{
  total: number;          // linhas da planilha que trouxeram algum número
  inseridos: number;
  itens: ContactListItem[];
  pulados: {
    duplicados: number;
    dddInvalido: number;
    numeroInvalido: number; // PAIS_INVALIDO ou TAMANHO_INVALIDO
    semWhatsapp: number;
  };
}
```

Invariante: `inseridos + duplicados + dddInvalido + numeroInvalido + semWhatsapp
== total`, com `total` = número de linhas que trouxeram algum número (linhas em
branco são ignoradas e não contam como inválidas).

### Controller — `src/controllers/ContactListController.ts`

`upload` emite o socket `reload` com `response.itens` e devolve o objeto
estruturado no corpo.

### Inserção avulsa — `src/services/ContactListItemService/CreateService.ts`

- normaliza o número; `DDD_INVALIDO` → `AppError("ERR_CONTACTLISTITEM_DDD_INVALIDO", 400)`,
  demais motivos → `AppError("ERR_CONTACTLISTITEM_NUMERO_INVALIDO", 400)`;
- dedup por variantes (mantém o comportamento do `findOrCreate`: devolve o
  existente, não duplica);
- grava o número canônico.

### Novo endpoint / contrato

Não há rota nova. Muda o **corpo da resposta** de `POST /contact-lists/:id/upload`
(ver `ContactListController.upload`): antes retornava o array de contatos
criados; agora retorna o objeto `ImportContactsResultado` acima. É não-quebra: o
front ignora o corpo e recarrega a lista pelo socket `reload`.

Novos códigos de erro (inserção avulsa, HTTP 400):
`ERR_CONTACTLISTITEM_DDD_INVALIDO` e `ERR_CONTACTLISTITEM_NUMERO_INVALIDO`.

## Decisões de produto

- **Sem país → assume BR.** 10 ou 11 dígitos (DDD + local) ganham o prefixo `55`.
- **Celular sempre canonizado com o 9** (13 dígitos). O celular sem o 9 é
  reescrito; as duas formas convivem só como `variantes` para a dedup.
- **DDD ou número inválido bloqueia a linha** (no import, pula e conta; na
  inserção avulsa, `AppError` 400).
- **Duplicata só pula, não mescla.** Primeira ocorrência vence; as demais contam
  em `duplicados`.
- **O retorno do import virou objeto.** Como o front recarrega via socket e
  ignora o corpo, é não-quebra. Exibir o resumo na tela de import é etapa de
  front posterior.

## Edge conhecido — DDD 55 sem país

`55` é um DDD válido (Rio Grande do Sul). Mas um número de DDD 55 escrito **sem
código de país** colide com a detecção de país: `55` + 8 díg (fixo) = 10 dígitos
começando com `55`, que cai no ramo "começa com 55" e, por não ter 12/13
dígitos, retorna `PAIS_INVALIDO`. O mesmo vale para o celular de 11 dígitos. Não
é bug: é consequência direta da regra "começou com 55 é código de país". Quem
importa DDD 55 precisa escrever o número completo com o país (`5555...`).

## Fora de escopo (futuro)

- Segmentação de lista por DDD/UF.
- Tornar `ContactListItem.number` `@Unique` (migration arriscada em base suja).
- Normalizar linhas legadas já gravadas.
- A checagem no WhatsApp segue síncrona por item (inalterada).

## Testes

`src/helpers/__tests__/numeroBr.spec.ts` — 9 casos: celular com o 9, celular sem
o 9 (canonização), fixo, assumir BR sem país, DDD inexistente, regressão dos
DDDs `23`/`20`, lixo/vazio/tamanhos impossíveis, máscara, e o colapso do mesmo
celular com/sem 9 no mesmo canônico. `tsc` limpo.
