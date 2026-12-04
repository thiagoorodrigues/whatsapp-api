import { normalizarNumeroBr } from "../numeroBr";

describe("normalizarNumeroBr", () => {
  it("mantém celular já com o 9 e expõe as variantes com/sem 9", () => {
    const r = normalizarNumeroBr("5531988887777");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.numero).toBe("5531988887777");
    expect(r.tipo).toBe("celular");
    expect(r.ddd).toBe("31");
    expect(r.variantes).toEqual(["5531988887777", "553188887777"]);
  });

  it("canoniza celular sem o 9 inserindo o 9", () => {
    const r = normalizarNumeroBr("553188887777");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.numero).toBe("5531988887777");
    expect(r.tipo).toBe("celular");
    expect(r.variantes).toEqual(["5531988887777", "553188887777"]);
  });

  it("reconhece telefone fixo", () => {
    const r = normalizarNumeroBr("553133334444");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.numero).toBe("553133334444");
    expect(r.tipo).toBe("fixo");
    expect(r.variantes).toEqual(["553133334444"]);
  });

  it("assume BR e prefixa 55 quando vem sem país (11 dígitos)", () => {
    const r = normalizarNumeroBr("31988887777");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.numero).toBe("5531988887777");
    expect(r.tipo).toBe("celular");
  });

  it("rejeita DDD inexistente", () => {
    const r = normalizarNumeroBr("5520988887777");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.motivo).toBe("DDD_INVALIDO");
    expect(r.ddd).toBe("20");
  });

  it("rejeita DDDs inexistentes da região 2 (23, 20)", () => {
    for (const ddd of ["23", "20"]) {
      const r = normalizarNumeroBr(`55${ddd}988887777`);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.motivo).toBe("DDD_INVALIDO");
      expect(r.ddd).toBe(ddd);
    }
  });

  it("rejeita lixo, string vazia e tamanhos impossíveis", () => {
    expect(normalizarNumeroBr("").ok).toBe(false);
    expect(normalizarNumeroBr("abc").ok).toBe(false);
    expect(normalizarNumeroBr("5531").ok).toBe(false);
    expect(normalizarNumeroBr("55319888877770000000").ok).toBe(false);
  });

  it("ignora máscara e devolve só dígitos", () => {
    const r = normalizarNumeroBr("+55 (31) 98888-7777");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.numero).toBe("5531988887777");
  });

  it("colapsa o mesmo celular com e sem o 9 no mesmo número canônico", () => {
    const com9 = normalizarNumeroBr("5531988887777");
    const sem9 = normalizarNumeroBr("553188887777");
    expect(com9.ok && sem9.ok).toBe(true);
    if (!com9.ok || !sem9.ok) return;
    expect(com9.numero).toBe(sem9.numero);
  });
});
