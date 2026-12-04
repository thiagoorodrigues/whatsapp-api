const findOrCreate = jest.fn((..._a: any[]) => Promise.resolve([{ id: 1 }, true]));

jest.mock("../../../models/Blocklist", () => ({
  __esModule: true,
  default: { findOrCreate: (...a: any[]) => findOrCreate(...a) }
}));

// eslint-disable-next-line import/first
import { verifyOptOut } from "../OptOutService";

const inbound = (over: any = {}) =>
  ({
    fromMe: false,
    companyId: 1,
    text: "SAIR",
    sender: { jid: "5531999998888@s.whatsapp.net" },
    ...over
  } as any);

describe("verifyOptOut", () => {
  beforeEach(() => findOrCreate.mockClear());

  it("does not block messages sent by us", async () => {
    await verifyOptOut(inbound({ fromMe: true }));
    expect(findOrCreate).not.toHaveBeenCalled();
  });

  it("blocks (companyId, number) when the text matches a keyword", async () => {
    await verifyOptOut(inbound({ text: "sair!" }));
    expect(findOrCreate).toHaveBeenCalledWith({
      where: { companyId: 1, number: "5531999998888" },
      defaults: { source: "opt-out" }
    });
  });

  it("does nothing when the text does not match", async () => {
    await verifyOptOut(inbound({ text: "não quero sair" }));
    expect(findOrCreate).not.toHaveBeenCalled();
  });
});
