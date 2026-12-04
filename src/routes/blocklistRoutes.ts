import express from "express";
import isAuth from "../middleware/isAuth";

import * as BlocklistController from "../controllers/BlocklistController";

const routes = express.Router();

routes.get("/blocklist", isAuth, BlocklistController.index);

routes.post("/blocklist", isAuth, BlocklistController.store);

routes.delete("/blocklist/:number", isAuth, BlocklistController.remove);

export default routes;
