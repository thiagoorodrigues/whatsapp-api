import { matchesOptOut } from "../optOutKeywords";

describe("matchesOptOut", () => {
  it("matches the exact keyword", () => {
    expect(matchesOptOut("SAIR")).toBe(true);
  });

  it("ignores surrounding whitespace", () => {
    expect(matchesOptOut(" sair ")).toBe(true);
  });

  it("is case insensitive", () => {
    expect(matchesOptOut("Sair")).toBe(true);
  });

  it("ignores trailing punctuation", () => {
    expect(matchesOptOut("sair!")).toBe(true);
  });

  it("ignores accents", () => {
    expect(matchesOptOut("saír")).toBe(true);
  });

  it("matches PARAR and CANCELAR", () => {
    expect(matchesOptOut("PARAR")).toBe(true);
    expect(matchesOptOut("CANCELAR")).toBe(true);
  });

  it("does not match a keyword embedded in a sentence", () => {
    expect(matchesOptOut("não quero sair")).toBe(false);
  });

  it("does not match empty or unrelated text", () => {
    expect(matchesOptOut("")).toBe(false);
    expect(matchesOptOut("oi")).toBe(false);
  });
});
