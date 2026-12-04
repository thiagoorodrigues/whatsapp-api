const findByPk = jest.fn();
const findOneUser = jest.fn();

jest.mock("../../../models/Campaign", () => ({
  __esModule: true,
  default: { findByPk: (...a: any[]) => findByPk(...a) }
}));
jest.mock("../../../models/User", () => ({
  __esModule: true,
  default: { findOne: (...a: any[]) => findOneUser(...a) }
}));
jest.mock("../../../models/ContactList", () => ({ __esModule: true, default: {} }));
jest.mock("../../../models/Whatsapp", () => ({ __esModule: true, default: {} }));

// eslint-disable-next-line import/first
import UpdateService from "../UpdateService";

const makeRecord = () => {
  const record: any = { status: "INATIVA", update: jest.fn(), reload: jest.fn() };
  record.reload.mockResolvedValue(record);
  return record;
};

const base = { id: 10, name: "Campanha", status: "INATIVA", companyId: 1 } as any;

beforeEach(() => {
  findByPk.mockReset();
  findOneUser.mockReset();
});

describe("UpdateService - attendant validation", () => {
  it("rejects an attendant from another company using the trusted companyId", async () => {
    findByPk.mockResolvedValue(makeRecord());
    findOneUser.mockResolvedValue(null); // no user with that id under companyId 1

    await expect(
      UpdateService({ ...base, companyId: 1, attendantId: 5 })
    ).rejects.toThrow("ERR_CAMPAIGN_INVALID_ATTENDANT");

    expect(findOneUser).toHaveBeenCalledWith({ where: { id: 5, companyId: 1 } });
  });

  it("accepts an attendant that belongs to the given company", async () => {
    const record = makeRecord();
    findByPk.mockResolvedValue(record);
    findOneUser.mockResolvedValue({ id: 5, companyId: 1 });

    await UpdateService({ ...base, companyId: 1, attendantId: 5 });

    expect(findOneUser).toHaveBeenCalledWith({ where: { id: 5, companyId: 1 } });
    expect(record.update).toHaveBeenCalled();
  });

  it("skips attendant validation when no attendantId is given (backwards compatible)", async () => {
    const record = makeRecord();
    findByPk.mockResolvedValue(record);

    await UpdateService({ ...base });

    expect(findOneUser).not.toHaveBeenCalled();
    expect(record.update).toHaveBeenCalled();
  });
});
