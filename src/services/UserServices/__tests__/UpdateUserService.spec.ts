import { UniqueConstraintError } from "sequelize";

jest.mock("../../../models/User", () => ({
  __esModule: true,
  default: { findByPk: jest.fn(), findOne: jest.fn() }
}));
jest.mock("../../../models/Company", () => ({
  __esModule: true,
  default: { findByPk: jest.fn() }
}));
jest.mock("../ShowUserService", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("../companyLinks", () => ({
  PROFILES: ["admin", "user"],
  scopeUserLinks: jest.fn().mockResolvedValue({ queueIds: [], whatsappId: null })
}));

import User from "../../../models/User";
import ShowUserService from "../ShowUserService";
import UpdateUserService from "../UpdateUserService";

const makeUser = () => ({
  id: 2,
  companyId: 2,
  email: "old@example.com",
  super: false,
  update: jest.fn().mockResolvedValue(undefined),
  $set: jest.fn(),
  reload: jest.fn()
});

const run = (email: string) =>
  UpdateUserService({
    userData: { email, name: "Fulano", profile: "admin" },
    userId: 2,
    companyId: 2,
    requestUserId: 2
  });

describe("UpdateUserService e-mail duplicado", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (User.findByPk as jest.Mock).mockResolvedValue({ id: 2, super: false });
  });

  it("recusa e-mail de outro usuário com ERR_EMAIL_ALREADY_IN_USE", async () => {
    const user = makeUser();
    (ShowUserService as jest.Mock).mockResolvedValue(user);
    (User.findOne as jest.Mock).mockResolvedValue({ id: 1 });

    await expect(run("taken@example.com")).rejects.toMatchObject({
      message: "ERR_EMAIL_ALREADY_IN_USE",
      statusCode: 400
    });
    expect(user.update).not.toHaveBeenCalled();
  });

  it("traduz a violação do índice único (corrida) para ERR_EMAIL_ALREADY_IN_USE", async () => {
    const user = makeUser();
    user.update.mockRejectedValue(new UniqueConstraintError({}));
    (ShowUserService as jest.Mock).mockResolvedValue(user);
    (User.findOne as jest.Mock).mockResolvedValue(null);

    await expect(run("new@example.com")).rejects.toMatchObject({
      message: "ERR_EMAIL_ALREADY_IN_USE"
    });
  });

  it("mantém o mesmo e-mail sem consultar duplicidade", async () => {
    const user = makeUser();
    (ShowUserService as jest.Mock).mockResolvedValue(user);

    await run("old@example.com");
    expect(User.findOne).not.toHaveBeenCalled();
    expect(user.update).toHaveBeenCalled();
  });
});
