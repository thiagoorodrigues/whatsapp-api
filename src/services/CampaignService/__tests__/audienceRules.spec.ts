import {
  filterEligibleNumbers,
  mergeExcludedNumbers,
  serializeExcludedNumbers,
  deserializeExcludedNumbers
} from "../audienceRules";

describe("audienceRules", () => {
  const todos = ["111", "222", "333", "444"];

  it("sem nenhum filtro, a lista passa inteira (passthrough)", () => {
    const excluded = mergeExcludedNumbers();
    expect(excluded.size).toBe(0);
    expect(filterEligibleNumbers(todos, excluded)).toEqual(todos);
  });

  it("lista de exclusão vazia não quebra e retorna todos", () => {
    expect(filterEligibleNumbers(todos, new Set())).toEqual(todos);
  });

  it("exclui os números do anti-flood", () => {
    const antiFlood = new Set(["222"]);
    const excluded = mergeExcludedNumbers(antiFlood, new Set());
    expect(filterEligibleNumbers(todos, excluded)).toEqual(["111", "333", "444"]);
  });

  it("exclui os números por tag", () => {
    const tagged = new Set(["333", "444"]);
    const excluded = mergeExcludedNumbers(new Set(), tagged);
    expect(filterEligibleNumbers(todos, excluded)).toEqual(["111", "222"]);
  });

  it("une os dois sets (anti-flood + tag)", () => {
    const antiFlood = new Set(["111"]);
    const tagged = new Set(["444"]);
    const excluded = mergeExcludedNumbers(antiFlood, tagged);
    expect([...excluded].sort()).toEqual(["111", "444"]);
    expect(filterEligibleNumbers(todos, excluded)).toEqual(["222", "333"]);
  });

  it("número presente nos dois sets é contado uma vez (dedup)", () => {
    const antiFlood = new Set(["222", "333"]);
    const tagged = new Set(["333", "444"]);
    const excluded = mergeExcludedNumbers(antiFlood, tagged);
    expect(excluded.size).toBe(3);
    expect([...excluded].sort()).toEqual(["222", "333", "444"]);
    expect(filterEligibleNumbers(todos, excluded)).toEqual(["111"]);
  });

  describe("cache do conjunto de exclusão (serialize/deserialize)", () => {
    it("round-trip preserva os números (o que o Redis guarda e devolve)", () => {
      const excluded = mergeExcludedNumbers(new Set(["222"]), new Set(["444"]));
      const raw = serializeExcludedNumbers(excluded);
      expect(typeof raw).toBe("string");
      const back = deserializeExcludedNumbers(raw);
      expect([...back].sort()).toEqual(["222", "444"]);
      // O set recuperado filtra igual ao original (a leitura do cache é fiel).
      expect(filterEligibleNumbers(todos, back)).toEqual(["111", "333"]);
    });

    it("conjunto vazio (B1 desligado) faz round-trip sem quebrar", () => {
      const raw = serializeExcludedNumbers(new Set<string>());
      expect(raw).toBe("[]");
      const back = deserializeExcludedNumbers(raw);
      expect(back.size).toBe(0);
      expect(filterEligibleNumbers(todos, back)).toEqual(todos);
    });
  });
});
