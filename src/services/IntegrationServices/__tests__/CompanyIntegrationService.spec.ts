process.env.SECRETS_KEY = "test-secret";
process.env.PLAMEV_API_URL = "https://service.plamev-hm.com/";

const rows: any[] = [];
const testConnection = jest.fn();
let planKeys: string[] = ["plamev"];

const row = (data: any) => ({
  ...data,
  update: jest.fn(async function update(this: any, v: any) { Object.assign(this, v); return this; }),
  destroy: jest.fn(async function destroy(this: any) { rows.splice(rows.indexOf(this), 1); })
});

jest.mock("../../../models/CompanyIntegration", () => {
  const match = (where: any) => (r: any) =>
    r.companyId === where.companyId && r.userId === where.userId && (Array.isArray(where.provider) ? where.provider.includes(r.provider) : r.provider === where.provider);
  const api = {
    findOne: async ({ where }: any) => rows.find(match(where)) || null,
    findAll: async ({ where }: any) => rows.filter(match(where)),
    create: async (data: any) => { const r = row(data); rows.push(r); return r; }
  };
  return { __esModule: true, default: { ...api, unscoped: () => api } };
});
jest.mock("../../../helpers/integrationAccess", () => {
  const AppError = jest.requireActual("../../../errors/AppError").default;
  return {
    companyIntegrations: async () => planKeys,
    assertIntegration: async (_c: number, key: string) => {
      if (!planKeys.includes(key)) throw new AppError("ERR_INTEGRATION_NOT_AVAILABLE", 403);
      const p = jest.requireActual("../providers").getProvider(key);
      return { ...p, testConnection };
    }
  };
});

// eslint-disable-next-line import/first
import { connect, disconnect, listForUser, testSaved, withSavedToken } from "../CompanyIntegrationService";
// eslint-disable-next-line import/first
import { IntegrationError } from "../providers";
// eslint-disable-next-line import/first
import { decryptSecret } from "../../../helpers/secretBox";

const DONO = { companyId: 1, userId: 10 };

beforeEach(() => {
  rows.length = 0;
  planKeys = ["plamev"];
  testConnection.mockReset().mockResolvedValue(undefined);
});

describe("CompanyIntegrationService", () => {
  it("lists plan integrations as not connected at first", async () => {
    const [plamev] = await listForUser(DONO);
    expect(plamev).toMatchObject({ key: "plamev", connected: false, status: null, tokenHint: null });
  });

  it("trims, tests, then stores the token encrypted and never returns it", async () => {
    const view = await connect(DONO, "plamev", "  tok-1234\n");
    expect(rows[0]).toMatchObject({ companyId: 1, userId: 10 });
    expect(testConnection).toHaveBeenCalledWith("tok-1234");
    expect(decryptSecret(rows[0].tokenEncrypted)).toBe("tok-1234");
    expect(view).toMatchObject({ connected: true, status: "connected", tokenHint: "…1234" });
    expect(JSON.stringify(view)).not.toContain("tok-1234");
    expect(JSON.stringify(view)).not.toContain(rows[0].tokenEncrypted);
  });

  it("removes line breaks and invisible characters pasted inside the token", async () => {
    await connect(DONO, "plamev", "abc\u200b-12\r\n34\ufeff");
    expect(testConnection).toHaveBeenCalledWith("abc-1234");
    expect(decryptSecret(rows[0].tokenEncrypted)).toBe("abc-1234");
  });

  it("rejects a token with characters that cannot go in a header", async () => {
    await expect(connect(DONO, "plamev", "tóken")).rejects.toMatchObject({ message: "ERR_INTEGRATION_TOKEN_INVALID", statusCode: 400 });
    expect(testConnection).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });

  it("testSaved marks an unreadable saved token as error instead of failing", async () => {
    await connect(DONO, "plamev", "tok-7777");
    rows[0].tokenEncrypted = "v1:broken:data:here";
    const view = await testSaved(DONO, "plamev");
    expect(view).toMatchObject({ status: "error", lastError: "O token salvo não pôde ser lido. Cole o token de novo." });
  });

  it("requires a token", async () => {
    await expect(connect(DONO, "plamev", "   ")).rejects.toMatchObject({ message: "ERR_INTEGRATION_TOKEN_REQUIRED" });
  });

  it("does not save a refused token", async () => {
    testConnection.mockRejectedValue(new IntegrationError("auth", "A Plamev recusou o token."));
    await expect(connect(DONO, "plamev", "bad")).rejects.toMatchObject({ message: "ERR_INTEGRATION_TOKEN_REJECTED", statusCode: 400 });
    expect(rows).toHaveLength(0);
  });

  it("does not save when the partner is down", async () => {
    testConnection.mockRejectedValue(new IntegrationError("unreachable", "A Plamev não respondeu a tempo."));
    await expect(connect(DONO, "plamev", "tok")).rejects.toMatchObject({ message: "ERR_INTEGRATION_UNREACHABLE", statusCode: 502 });
    expect(rows).toHaveLength(0);
  });

  it("replaces the token on a second connect", async () => {
    await connect(DONO, "plamev", "first-aaaa");
    await connect(DONO, "plamev", "second-bbbb");
    expect(rows).toHaveLength(1);
    expect(decryptSecret(rows[0].tokenEncrypted)).toBe("second-bbbb");
  });

  it("testSaved records an error instead of throwing", async () => {
    await connect(DONO, "plamev", "tok-9999");
    testConnection.mockRejectedValue(new IntegrationError("auth", "A Plamev recusou o token."));
    const view = await testSaved(DONO, "plamev");
    expect(view).toMatchObject({ connected: true, status: "error", lastError: "A Plamev recusou o token." });
  });

  it("testSaved without a token is 404", async () => {
    await expect(testSaved(DONO, "plamev")).rejects.toMatchObject({ message: "ERR_INTEGRATION_NOT_CONNECTED", statusCode: 404 });
  });

  it("hides an integration removed from the plan and brings it back connected", async () => {
    await connect(DONO, "plamev", "tok-1111");
    planKeys = [];
    expect(await listForUser(DONO)).toEqual([]);
    await expect(connect(DONO, "plamev", "x")).rejects.toMatchObject({ statusCode: 403 });
    planKeys = ["plamev"];
    expect((await listForUser(DONO))[0]).toMatchObject({ connected: true, tokenHint: "…1111" });
  });

  it("disconnect removes the row", async () => {
    await connect(DONO, "plamev", "tok");
    await disconnect(DONO, "plamev");
    expect(rows).toHaveLength(0);
  });

  describe("withSavedToken", () => {
    it("runs the call with the decrypted token", async () => {
      await connect(DONO, "plamev", "tok-5555");
      const fn = jest.fn(async (t: string) => `ok:${t.length}`);
      expect(await withSavedToken(DONO, "plamev", fn)).toBe("ok:8");
      expect(fn).toHaveBeenCalledWith("tok-5555");
    });

    it("blocks an attendant without a token of their own", async () => {
      await expect(withSavedToken(DONO, "plamev", jest.fn())).rejects.toMatchObject({ message: "ERR_INTEGRATION_USER_TOKEN_REQUIRED", statusCode: 403 });
    });

    it("uses only the attendant's own token, never a colleague's or the old company one", async () => {
      await connect({ companyId: 1, userId: 11 }, "plamev", "colega-1111");
      rows.push({ companyId: 1, userId: null, provider: "plamev", tokenEncrypted: rows[0].tokenEncrypted });
      await expect(withSavedToken(DONO, "plamev", jest.fn())).rejects.toMatchObject({ message: "ERR_INTEGRATION_USER_TOKEN_REQUIRED" });
      await connect(DONO, "plamev", "meu-2222");
      const fn = jest.fn(async (t: string) => t);
      expect(await withSavedToken(DONO, "plamev", fn)).toBe("meu-2222");
      expect((await listForUser({ companyId: 1, userId: 11 }))[0]).toMatchObject({ tokenHint: "…1111" });
    });

    it("403 when out of the plan", async () => {
      planKeys = [];
      await expect(withSavedToken(DONO, "plamev", jest.fn())).rejects.toMatchObject({ statusCode: 403 });
    });

    it("a refused token marks the connection as error", async () => {
      await connect(DONO, "plamev", "tok-6666");
      const fn = jest.fn(async () => { throw new IntegrationError("auth", "A Plamev recusou o token."); });
      await expect(withSavedToken(DONO, "plamev", fn)).rejects.toMatchObject({ message: "ERR_INTEGRATION_TOKEN_REJECTED" });
      expect(rows[0]).toMatchObject({ status: "error", lastError: "A Plamev recusou o token." });
    });

    it("partner down is 502 and keeps the connection as it was", async () => {
      await connect(DONO, "plamev", "tok-6666");
      const fn = jest.fn(async () => { throw new IntegrationError("unreachable", "A Plamev não respondeu a tempo."); });
      await expect(withSavedToken(DONO, "plamev", fn)).rejects.toMatchObject({ message: "ERR_INTEGRATION_UNREACHABLE", statusCode: 502 });
      expect(rows[0].status).toBe("connected");
    });

    it("an unreadable saved token asks to paste it again", async () => {
      await connect(DONO, "plamev", "tok-6666");
      rows[0].tokenEncrypted = "v1:broken:data:here";
      await expect(withSavedToken(DONO, "plamev", jest.fn())).rejects.toMatchObject({ message: "ERR_INTEGRATION_TOKEN_UNREADABLE" });
      expect(rows[0].status).toBe("error");
    });
  });
});
