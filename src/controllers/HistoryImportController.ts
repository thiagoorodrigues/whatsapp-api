import { Request, Response } from "express";

import ImportHistoryService from "../services/HistoryImportServices/ImportHistoryService";

// POST /history/import — ingests the canonical history contract (v1) offline.
// Envelope validation lives in the service (schemaVersion / limit decide the
// HTTP status via AppError); per-line problems come back inside the summary.
export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;

  const result = await ImportHistoryService({
    payload: req.body,
    companyId
  });

  return res.status(200).json(result);
};
