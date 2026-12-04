import { connectionColor } from "../../helpers/connectionColor";
import * as Yup from "yup";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import ShowWhatsAppService from "./ShowWhatsAppService";
import AssociateWhatsappQueue from "./AssociateWhatsappQueue";
import { logger } from "../../utils/logger";
import { ApplyPresence } from "../../helpers/changePresenceOnline";

interface WhatsappData {
  name?: string;
  status?: string;
  session?: string;
  isDefault?: boolean;
  greetingMessage?: string;
  complationMessage?: string;
  outOfHoursMessage?: string;
  ratingMessage?: string;
  queueIds?: number[];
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

interface Request {
  whatsappData: WhatsappData;
  whatsappId: string;
  companyId: number;
}

// B3: non-negative integer, or null when empty/invalid (null = no limit).
const sanitizeRate = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

interface Response {
  whatsapp: Whatsapp;
  oldDefaultWhatsapp: Whatsapp | null;
}

const UpdateWhatsAppService = async ({ whatsappData, whatsappId, companyId }: Request): Promise<Response> => {

  const schema = Yup.object().shape({
    name: Yup.string().min(2),
    status: Yup.string(),
    isDefault: Yup.boolean()
  });

  // logger.info(whatsappData);

  const {
    name,
    status,
    isDefault,
    greetingMessage,
    complationMessage,
    outOfHoursMessage,
    ratingMessage,
    queueIds = [],
    token,
    importMessages = false,
    closeImportedTickets,
    showOnline,
    color,
    initialDate = null,
    finalDate = null,
    //timeSendQueue,
    //sendIdQueue = null,
    transferQueueId,
    timeToTransfer,
    expiresTicket,
    expiresInactiveMessage,
    dailyMessageLimit,
    messageIntervalSeconds
  } = whatsappData;

  try {
    await schema.validate({ name, status, isDefault });
  } catch (err: any) {
    throw new AppError(err.message);
  }

  if (queueIds.length > 1 && !greetingMessage) {
    throw new AppError("ERR_WAPP_GREETING_REQUIRED");
  }

  let oldDefaultWhatsapp: Whatsapp | null = null;

  if (isDefault) {
    oldDefaultWhatsapp = await Whatsapp.findOne({
      where: {
        isDefault: true,
        id: { [Op.not]: whatsappId },
        companyId
      }
    });
    if (oldDefaultWhatsapp) {
      await oldDefaultWhatsapp.update({ isDefault: false });
    }
  }

  const whatsapp = await ShowWhatsAppService(whatsappId, companyId);

  // logger.info({
  //   name,
  //   status,
  //   session,
  //   greetingMessage,
  //   complationMessage,
  //   outOfHoursMessage,
  //   ratingMessage,
  //   isDefault,
  //   companyId,
  //   token,
  //   importMessages,
  //   initialDate,
  //   finalDate,
  //   //timeSendQueue,
  //   //sendIdQueue,
  //   transferQueueId,
  //   timeToTransfer,
  //   expiresTicket,
  //   expiresInactiveMessage
  // });

  // Status and session belong to the WhatsApp session (wbot), never to the
  // form: it was loaded earlier and saving it put back an old status
  // (e.g. PENDING over a QR waiting to be read, hiding the QR button).
  await whatsapp.update({
    name,
    greetingMessage,
    complationMessage,
    outOfHoursMessage,
    ratingMessage,
    isDefault,
    companyId,
    // Absent = keep (non-admins never send it); empty = no API access.
    ...(token !== undefined ? { token: token || null } : {}),
    importMessages,
    // Absent = keep the current choice.
    ...(closeImportedTickets !== undefined ? { closeImportedTickets: !!closeImportedTickets } : {}),
    showOnline,
    ...(color !== undefined ? { color: connectionColor(color) } : {}),
    initialDate,
    finalDate,
    //timeSendQueue,
    //sendIdQueue,
    transferQueueId,
    timeToTransfer,
    expiresTicket,
    expiresInactiveMessage,
    // Absent = keep the current value; present = sanitize (int >= 0, or null).
    ...(dailyMessageLimit !== undefined ? { dailyMessageLimit: sanitizeRate(dailyMessageLimit) } : {}),
    ...(messageIntervalSeconds !== undefined ? { messageIntervalSeconds: sanitizeRate(messageIntervalSeconds) } : {})
  });

  await AssociateWhatsappQueue(whatsapp, queueIds);

  if (showOnline !== undefined) await ApplyPresence(whatsapp);

  return { whatsapp, oldDefaultWhatsapp };
};

export default UpdateWhatsAppService;
