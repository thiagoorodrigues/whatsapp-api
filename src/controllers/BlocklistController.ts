import * as Yup from "yup";
import { Request, Response } from "express";

import AppError from "../errors/AppError";
import Blocklist from "../models/Blocklist";

// Blocklist: numbers blocked from every campaign of the company. The companyId
// always comes from the authenticated user, never from the body.
export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;

  const records = await Blocklist.findAll({
    where: { companyId },
    attributes: ["id", "number", "source", "createdAt"],
    order: [["createdAt", "DESC"]]
  });

  return res.status(200).json(records);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;

  const schema = Yup.object().shape({
    number: Yup.string()
      .required()
      .matches(/^\d+$/, "Invalid number format. Only numbers is allowed.")
  });

  const data = { number: `${req.body.number ?? ""}`.replace(/\D/g, "") };

  try {
    await schema.validate(data);
  } catch (err: any) {
    throw new AppError(err.message);
  }

  const [record] = await Blocklist.findOrCreate({
    where: { companyId, number: data.number },
    defaults: { source: "manual" } as any
  });

  return res.status(200).json(record);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const number = `${req.params.number ?? ""}`.replace(/\D/g, "");

  await Blocklist.destroy({ where: { companyId, number } });

  return res.status(200).json({ message: "Blocklist entry deleted." });
};
