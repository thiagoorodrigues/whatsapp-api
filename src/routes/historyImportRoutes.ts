import express from "express";
import isAuth from "../middleware/isAuth";

import * as HistoryImportController from "../controllers/HistoryImportController";

const historyImportRoutes = express.Router();

historyImportRoutes.post("/history/import", isAuth, HistoryImportController.store);

export default historyImportRoutes;
