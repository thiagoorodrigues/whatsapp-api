import { Request, Response } from "express";
import { getImportProgress } from "../libs/historyImportProgress";
import { getIO } from "../libs/socket";
import { removeWbot } from "../libs/wbot";
import { requestContext } from "../libs/requestContext";
import { StartWhatsAppSession } from "../services/WbotServices/StartWhatsAppSession";
import { isWhatsmeow } from "../config/whatsappEngine";
import SessionService from "../services/WhatsmeowServices/SessionService";

import CreateWhatsAppService from "../services/WhatsappService/CreateWhatsAppService";
import DeleteWhatsAppService from "../services/WhatsappService/DeleteWhatsAppService";
import ListWhatsAppsService from "../services/WhatsappService/ListWhatsAppsService";
import ShowWhatsAppService from "../services/WhatsappService/ShowWhatsAppService";
import UpdateWhatsAppService from "../services/WhatsappService/UpdateWhatsAppService";
import { logger } from "../utils/logger";
import { companyRoom } from "../libs/socketRooms";

interface WhatsappData {
  name: string;
  queueIds: number[];
  companyId: number;
  greetingMessage?: string;
  complationMessage?: string;
  outOfHoursMessage?: string;
  ratingMessage?: string;
  status?: string;
  isDefault?: boolean;
  token?: string;
  //sendIdQueue?: number;
  //timeSendQueue?: number;
  transferQueueId?: number;
  timeToTransfer?: number;
  expiresTicket?: number;
  expiresInactiveMessage?: string;
  importMessages?: boolean;
  closeImportedTickets?: boolean;
  showOnline?: boolean;
  color?: string;
  initialDate?: string;
  finalDate?: string;
  dailyMessageLimit?: number | null;
  messageIntervalSeconds?: number | null;
}

interface QueryParams {
  session?: number | string;
}

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { session } = req.query as QueryParams;
  const whatsapps = await ListWhatsAppsService({ companyId, session });

  return res.status(200).json(whatsapps);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const {
    name,
    status,
    isDefault,
    greetingMessage,
    complationMessage,
    outOfHoursMessage,
    queueIds,
    token,
    importMessages = false,
    closeImportedTickets,
    showOnline = false,
    color,
    initialDate = null,
    finalDate = null,
    //timeSendQueue,
    //sendIdQueue,
    transferQueueId,
    timeToTransfer,
    expiresTicket,
    expiresInactiveMessage,
    dailyMessageLimit,
    messageIntervalSeconds
  }: WhatsappData = req.body;

  const { companyId } = req.user;  

  const { whatsapp, oldDefaultWhatsapp } = await CreateWhatsAppService({
    name,
    status,
    isDefault,
    greetingMessage,
    complationMessage,
    outOfHoursMessage,
    queueIds,
    companyId,
    token: req.user.profile === "admin" ? token : undefined,
    importMessages,
    closeImportedTickets,
    showOnline,
    color,
    initialDate,
    finalDate,
    //timeSendQueue,
    //sendIdQueue,
    transferQueueId,
    timeToTransfer,
    expiresTicket,
    expiresInactiveMessage,
    dailyMessageLimit,
    messageIntervalSeconds
  });

  // Fora do contexto da requisição: a sessão vive além dela.
  if (isWhatsmeow()) {
    // O consumer passa a ler wa:events:{id} antes do connect (para não perder o QR).
    requestContext.exit(() =>
      SessionService.add(whatsapp).catch(err => logger.error(`whatsmeow: conexão ${whatsapp.id} não iniciou: ${err}`))
    );
  } else {
    requestContext.exit(() => StartWhatsAppSession(whatsapp, companyId));
  }

  const io = getIO();
  io.to(companyRoom(companyId)).emit(`company-${companyId}-whatsapp`, {
    action: "update",
    whatsapp
  });

  if (oldDefaultWhatsapp) {
    io.to(companyRoom(companyId)).emit(`company-${companyId}-whatsapp`, {
      action: "update",
      whatsapp: oldDefaultWhatsapp
    });
  }

  return res.status(200).json(whatsapp);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.params;
  const { companyId } = req.user;
  const { session } = req.query;

  const whatsapp = await ShowWhatsAppService(whatsappId, companyId, session);

  if (req.user.profile === "admin") {
    return res.status(200).json({ ...whatsapp.toJSON(), token: whatsapp.token });
  }
  return res.status(200).json(whatsapp);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { whatsappId } = req.params;
  const whatsappData = req.body;
  const { companyId } = req.user;

  // Only admins see the API token, so only they can change it.
  if (req.user.profile !== "admin") delete whatsappData.token;

  const { whatsapp, oldDefaultWhatsapp } = await UpdateWhatsAppService({
    whatsappData,
    whatsappId,
    companyId
  });

  const io = getIO();
  io.to(companyRoom(companyId)).emit(`company-${companyId}-whatsapp`, {
    action: "update",
    whatsapp
  });

  if (oldDefaultWhatsapp) {
    io.to(companyRoom(companyId)).emit(`company-${companyId}-whatsapp`, {
      action: "update",
      whatsapp: oldDefaultWhatsapp
    });
  }

  return res.status(200).json(whatsapp);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { whatsappId } = req.params;
  const { companyId } = req.user;

  await ShowWhatsAppService(whatsappId, companyId);

  await DeleteWhatsAppService(whatsappId);
  if (isWhatsmeow()) {
    // Desparelha no gateway, para de ler o stream e esquece a conexão.
    await SessionService.remove(+whatsappId);
  } else {
    removeWbot(+whatsappId);
  }

  const io = getIO();
  io.to(companyRoom(companyId)).emit(`company-${companyId}-whatsapp`, {
    action: "delete",
    whatsappId: +whatsappId
  });

  return res.status(200).json({ message: "Whatsapp deleted." });
};

// Progress of the history import (null when there is none in memory).
export const importProgress = async (req: Request, res: Response): Promise<Response> =>
  res.json(getImportProgress(Number(req.params.whatsappId), req.user.companyId));
