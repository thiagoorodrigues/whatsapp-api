// Opt-out keywords: a contact that replies exactly one of these (after
// normalization) is blocked from future campaigns. Pure module: no Baileys,
// no Sequelize, so it is cheap to unit test.

export const OPT_OUT_KEYWORDS = ["SAIR", "PARAR", "CANCELAR"];

// Same normalization as helpers/localidades: strip accents, lowercase, collapse
// anything that is not a letter/digit into a single space, trim the ends.
const normalizar = (v: string): string =>
  v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// True only when the whole normalized message equals a normalized keyword
// ("sair!", " Sair ", "saír" match; "não quero sair" does not).
export const matchesOptOut = (
  text: string,
  keywords: string[] = OPT_OUT_KEYWORDS
): boolean => {
  const normalized = normalizar(text || "");
  if (!normalized) return false;
  return keywords.some(keyword => normalizar(keyword) === normalized);
};
