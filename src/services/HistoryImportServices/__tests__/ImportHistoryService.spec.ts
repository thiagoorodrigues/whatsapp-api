const contactFindOrCreate = jest.fn();
const tagFindOrCreate = jest.fn();
const ticketFindOne = jest.fn();
const ticketTagFindOrCreate = jest.fn();
const whatsappFindOne = jest.fn();
const findOrCreateTicket = jest.fn();

jest.mock("../../../models/Contact", () => ({
  __esModule: true,
  default: { findOrCreate: (...a: any[]) => contactFindOrCreate(...a) }
}));
jest.mock("../../../models/Tag", () => ({
  __esModule: true,
  default: { findOrCreate: (...a: any[]) => tagFindOrCreate(...a) }
}));
jest.mock("../../../models/Ticket", () => ({
  __esModule: true,
  default: { findOne: (...a: any[]) => ticketFindOne(...a) }
}));
jest.mock("../../../models/TicketTag", () => ({
  __esModule: true,
  default: { findOrCreate: (...a: any[]) => ticketTagFindOrCreate(...a) }
}));
jest.mock("../../../models/Whatsapp", () => ({
  __esModule: true,
  default: { findOne: (...a: any[]) => whatsappFindOne(...a) }
}));
jest.mock("../../TicketServices/FindOrCreateTicketService", () => ({
  __esModule: true,
  default: (...a: any[]) => findOrCreateTicket(...a)
}));

// eslint-disable-next-line import/first
import ImportHistoryService from "../ImportHistoryService";

const COMPANY_ID = 1;

const payload = (over: any = {}): any => ({
  schemaVersion: 1,
  contacts: [
    {
      number: "5511999999999",
      name: "Maria Silva",
      email: "maria@exemplo.com",
      connection: { whatsappId: 12 },
      tags: ["lead-quente"]
    }
  ],
  ...over
});

beforeEach(() => {
  jest.clearAllMocks();
  whatsappFindOne.mockImplementation(async ({ where }: any) =>
    where.id === 12 || where.name === "Conexão A" ? { id: 12 } : null
  );
  contactFindOrCreate.mockResolvedValue([
    { id: 5, name: "Maria Silva", number: "5511999999999", email: "maria@exemplo.com", update: jest.fn() },
    true
  ]);
  tagFindOrCreate.mockResolvedValue([{ id: 7, name: "lead-quente" }, true]);
  ticketFindOne.mockResolvedValue(null);
  findOrCreateTicket.mockResolvedValue({ id: 99, status: "closed" });
  ticketTagFindOrCreate.mockResolvedValue([{ ticketId: 99, tagId: 7 }, true]);
});

describe("ImportHistoryService", () => {
  it("creates contact, tag, closed history ticket and additive association", async () => {
    const result = await ImportHistoryService({ payload: payload(), companyId: COMPANY_ID });

    expect(contactFindOrCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { number: "5511999999999", companyId: COMPANY_ID, whatsappId: 12 }
      })
    );
    expect(tagFindOrCreate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: "lead-quente", companyId: COMPANY_ID } })
    );
    expect(findOrCreateTicket).toHaveBeenCalledWith(
      expect.objectContaining({ id: 5 }),
      12,
      0,
      COMPANY_ID,
      undefined,
      true,
      undefined,
      "closed"
    );
    expect(ticketTagFindOrCreate).toHaveBeenCalledWith({ where: { ticketId: 99, tagId: 7 } });

    expect(result.summary).toMatchObject({
      contactsCreated: 1,
      tagsCreated: 1,
      ticketsCreated: 1,
      ticketsReused: 0
    });
    expect(result.summary.errors).toHaveLength(0);
  });

  it("resolves the connection by name", async () => {
    await ImportHistoryService({
      payload: payload({
        contacts: [
          {
            number: "5511999999999",
            name: "Maria",
            connection: { name: "Conexão A" },
            tags: []
          }
        ]
      }),
      companyId: COMPANY_ID
    });

    expect(whatsappFindOne).toHaveBeenCalledWith({
      where: { name: "Conexão A", companyId: COMPANY_ID }
    });
    expect(contactFindOrCreate).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ whatsappId: 12 }) })
    );
  });

  it("does not duplicate on re-import (nothing created)", async () => {
    contactFindOrCreate.mockResolvedValue([
      { id: 5, name: "Maria Silva", number: "5511999999999", email: "maria@exemplo.com", update: jest.fn() },
      false
    ]);
    tagFindOrCreate.mockResolvedValue([{ id: 7, name: "lead-quente" }, false]);
    ticketFindOne.mockResolvedValue({ id: 99 });
    ticketTagFindOrCreate.mockResolvedValue([{ ticketId: 99, tagId: 7 }, false]);

    const result = await ImportHistoryService({ payload: payload(), companyId: COMPANY_ID });

    expect(result.summary).toMatchObject({
      contactsCreated: 0,
      contactsUpdated: 0,
      contactsSkipped: 1,
      tagsCreated: 0,
      ticketsCreated: 0,
      ticketsReused: 1
    });
    // still associates, just additively (no-op the second time)
    expect(ticketTagFindOrCreate).toHaveBeenCalledWith({ where: { ticketId: 99, tagId: 7 } });
  });

  it("keeps the batch alive when one line fails (connection not found)", async () => {
    const result = await ImportHistoryService({
      payload: payload({
        contacts: [
          { number: "5511888888888", connection: { whatsappId: 999 }, tags: [] },
          {
            number: "5511999999999",
            name: "Maria",
            connection: { whatsappId: 12 },
            tags: ["lead-quente"]
          }
        ]
      }),
      companyId: COMPANY_ID
    });

    expect(result.summary.contactsCreated).toBe(1);
    expect(result.summary.errors).toHaveLength(1);
    expect(result.summary.errors[0]).toMatchObject({ index: 0, number: "5511888888888" });
    expect(result.summary.errors[0].reason).toContain("CONNECTION_NOT_FOUND");
  });

  it("flags an invalid number without aborting", async () => {
    const result = await ImportHistoryService({
      payload: payload({
        contacts: [
          { number: "abc", connection: { whatsappId: 12 }, tags: [] },
          { number: "5511999999999", connection: { whatsappId: 12 }, tags: [] }
        ]
      }),
      companyId: COMPANY_ID
    });

    expect(result.summary.contactsCreated).toBe(1);
    expect(result.summary.errors).toHaveLength(1);
    expect(result.summary.errors[0].reason).toContain("INVALID_NUMBER");
  });

  it("rejects a wrong schemaVersion with a 400 AppError", async () => {
    await expect(
      ImportHistoryService({ payload: payload({ schemaVersion: 2 }), companyId: COMPANY_ID })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects a payload above the limit with a 422 AppError", async () => {
    const contacts = Array.from({ length: 2001 }, () => ({
      number: "5511999999999",
      connection: { whatsappId: 12 },
      tags: []
    }));
    await expect(
      ImportHistoryService({ payload: payload({ contacts }), companyId: COMPANY_ID })
    ).rejects.toMatchObject({ statusCode: 422 });
  });
});
