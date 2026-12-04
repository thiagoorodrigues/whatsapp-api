/**
 * Normalização / validação de número de telefone brasileiro.
 *
 * Helper PURO: sem imports de Baileys ou Sequelize, para que o Jest 27 possa
 * carregá-lo sem esbarrar no ESM do Baileys (mesmo espírito do GetPhoneJid.ts).
 *
 * Regras (confirmadas pelo produto):
 *  - número sem país com 10/11 dígitos (DDD + local) → assume BR (prefixa 55);
 *  - celular é sempre canonizado COM o 9 (13 dígitos: 55 + DDD + 9 + 8);
 *  - DDD inexistente ou tamanho/local inválido → rejeita a linha.
 *
 * `variantes` lista as formas equivalentes do mesmo telefone (celular com e sem
 * o 9), para a deduplicação casar linhas legadas gravadas sem o 9.
 */
import { dddsBrSet } from "../data/ddds-br";

export type MotivoNumeroInvalido =
  | "PAIS_INVALIDO"
  | "DDD_INVALIDO"
  | "TAMANHO_INVALIDO";

// Interface única com campos opcionais em vez de união discriminada: o
// tsconfig do projeto roda com `strict: false` (sem strictNullChecks), e nesse
// modo o TS não estreita uniões pelo discriminante booleano `ok`. Em tempo de
// execução a forma segue a spec: ok=true traz numero/ddd/tipo/variantes;
// ok=false traz motivo (e ddd, no caso de DDD_INVALIDO).
export interface ResultadoNumeroBr {
  ok: boolean;
  numero?: string;
  ddd?: string;
  tipo?: "celular" | "fixo";
  variantes?: string[];
  motivo?: MotivoNumeroInvalido;
}

export function normalizarNumeroBr(cru: string): ResultadoNumeroBr {
  let digits = String(cru).replace(/\D/g, "");

  // País: mantém o 55 quando o tamanho total bate (55 + DDD + 8/9 dígitos);
  // assume BR quando vier só DDD + local (10 ou 11 dígitos); caso contrário é
  // número de país não suportado.
  if (digits.startsWith("55")) {
    if (digits.length !== 12 && digits.length !== 13) {
      return { ok: false, motivo: "PAIS_INVALIDO" };
    }
  } else if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  } else {
    return { ok: false, motivo: "PAIS_INVALIDO" };
  }

  const ddd = digits.slice(2, 4);
  if (!dddsBrSet.has(ddd)) {
    return { ok: false, motivo: "DDD_INVALIDO", ddd };
  }

  const local = digits.slice(4);
  let tipo: "celular" | "fixo";
  let localCanonico: string;

  if (local.length === 8 && /^[2-5]/.test(local)) {
    tipo = "fixo";
    localCanonico = local;
  } else if (local.length === 8 && /^[6-9]/.test(local)) {
    tipo = "celular";
    localCanonico = `9${local}`;
  } else if (local.length === 9 && local.startsWith("9")) {
    tipo = "celular";
    localCanonico = local;
  } else {
    return { ok: false, motivo: "TAMANHO_INVALIDO" };
  }

  const numero = `55${ddd}${localCanonico}`;

  const variantes =
    tipo === "celular"
      ? [numero, `55${ddd}${localCanonico.slice(1)}`]
      : [numero];

  return { ok: true, numero, ddd, tipo, variantes };
}
