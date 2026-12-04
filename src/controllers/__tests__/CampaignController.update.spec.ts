const updateService = jest.fn();
const emit = jest.fn();

jest.mock("../../libs/wbot", () => ({ removeWbot: jest.fn() }));
jest.mock("../../services/CampaignService/UpdateService", () => ({
  __esModule: true,
  default: (data: any) => updateService(data)
}));
jest.mock("../../services/CampaignService/CreateService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../../services/CampaignService/ShowService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../../services/CampaignService/ListService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../../services/CampaignService/DeleteService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../../services/CampaignService/FindService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../../services/CampaignService/CancelService", () => ({ CancelService: jest.fn() }));
jest.mock("../../services/CampaignService/RestartService", () => ({ RestartService: jest.fn() }));
jest.mock("../../libs/socket", () => ({ getIO: () => ({ to: () => ({ emit }) }) }));
jest.mock("../../libs/socketRooms", () => ({ companyRoom: (id: any) => `company-${id}` }));

// eslint-disable-next-line import/first
import { update } from "../CampaignController";

const makeRes = () => {
  const res: any = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

beforeEach(() => {
  updateService.mockReset().mockResolvedValue({ id: 10, name: "Campanha" });
  emit.mockReset();
});

describe("CampaignController.update", () => {
  it("passes companyId from req.user and does not let the body override it", async () => {
    const req: any = {
      body: { name: "Campanha", companyId: 999, attendantId: 5 }, // forged companyId in body
      user: { companyId: 1 },
      params: { id: "10" }
    };
    const res = makeRes();

    await update(req, res);

    expect(updateService).toHaveBeenCalledTimes(1);
    const arg = updateService.mock.calls[0][0];
    expect(arg.companyId).toBe(1); // trusted source, not the forged 999
    expect(arg.attendantId).toBe(5);
    expect(arg.id).toBe("10");
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
