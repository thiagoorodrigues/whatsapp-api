import * as Sentry from "@sentry/node";
import BullQueue from "bull";
import { MessageData, SendMessage } from "./helpers/SendMessage";
import Whatsapp from "./models/Whatsapp";
import { logger } from "./utils/logger";
import moment from "moment";
import Schedule from "./models/Schedule";
import SendScheduledMessageService from "./services/ScheduleServices/SendScheduledMessageService";
import Contact from "./models/Contact";
import { Op, QueryTypes, Sequelize } from "sequelize";
import Campaign from "./models/Campaign";
import ContactList from "./models/ContactList";
import ContactListItem from "./models/ContactListItem";
import { isEmpty, isNil, isArray } from "lodash";
import CampaignSetting from "./models/CampaignSetting";
import CampaignShipping from "./models/CampaignShipping";
import TicketTag from "./models/TicketTag";
import { getChannel, numberAddress } from "./channels";
import { campaignWindow } from "./helpers/campaignWindow";
import { contentFromFile } from "./channels/media";
import mime from "mime-types";
import SaveCampaignMessageService, { campaignText } from "./services/CampaignService/SaveCampaignMessageService";
import sequelize from "./database";
import { getIO } from "./libs/socket";
import path from "path";
import User from "./models/User";
import Company from "./models/Company";
import Plan from "./models/Plan";
import Ticket from "./models/Ticket";
import { sendTimes } from "./services/CampaignService/campaignSchedule";
import {
  JOB_TIMEOUT,
  DISPATCH_ATTEMPTS,
  DISPATCH_BACKOFF,
  campaignStart,
  dispatchDelay,
  notReadyRetry
} from "./services/CampaignService/campaignJobs";
import { formatForCampaign } from "./helpers/Mustache";
import {
  mergeExcludedNumbers,
  serializeExcludedNumbers,
  deserializeExcludedNumbers
} from "./services/CampaignService/audienceRules";
import { cacheLayer } from "./libs/cache";
import { ClosedAllOpenTickets } from "./services/WbotServices/wbotClosedTickets";
import { companyRoom, notificationRoom, statusRoom, ticketRoom } from "./libs/socketRooms";
import { processDueFollowUps } from "./services/FollowUpServices/FollowUpMonitor";


const nodemailer = require('nodemailer');
const CronJob = require('cron').CronJob;

const connection = process.env.REDIS_URI || "";
const limiterMax = process.env.REDIS_OPT_LIMITER_MAX || 1;
const limiterDuration = process.env.REDIS_OPT_LIMITER_DURATION || 3000;

interface ProcessCampaignData {
  id: number;
  delay: number;
}

interface PrepareContactData {
  contactId: number;
  campaignId: number;
  /** Old relative delay, still carried by jobs queued before sendAt. */
  delay?: number;
  /** When this contact's message goes out (epoch ms). */
  sendAt?: number;
  variables: any[];
}

interface DispatchCampaignData {
  campaignId: number;
  campaignShippingId: number;
  contactListItemId: number;
  /** How many times it was put back because the connection was down. */
  notReadyRetries?: number;
}

const dispatchOptions = (delay: number) => ({
  delay,
  timeout: JOB_TIMEOUT.DispatchCampaign,
  attempts: DISPATCH_ATTEMPTS,
  backoff: { type: "fixed", delay: DISPATCH_BACKOFF }
});

export const userMonitor = new BullQueue("UserMonitor", connection);

export const queueMonitor = new BullQueue("QueueMonitor", connection);

export const messageQueue = new BullQueue("MessageQueue", connection, {
  limiter: {
    max: limiterMax as number,
    duration: limiterDuration as number
  }
});

export const scheduleMonitor = new BullQueue("ScheduleMonitor", connection);
export const sendScheduledMessages = new BullQueue(
  "SendSacheduledMessages",
  connection
);

export const campaignQueue = new BullQueue("CampaignQueue", connection);

export const followUpMonitor = new BullQueue("FollowUpMonitor", connection);

async function handleSendMessage(job) {
  try {
    const { data } = job;

    const whatsapp = await Whatsapp.findByPk(data.whatsappId);

    if (whatsapp == null) {
      throw Error("Whatsapp não identificado");
    }

    const messageData: MessageData = data.data;

    await SendMessage(whatsapp, messageData);
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("MessageQueue -> SendMessage: error", e.message);
    throw e;
  }
}

{/*async function handleVerifyQueue(job) {
  logger.info("Buscando atendimentos perdidos nas filas");
  try {
    const companies = await Company.findAll({
      attributes: ['id', 'name'],
      where: {
        status: true,
        dueDate: {
          [Op.gt]: Sequelize.literal('CURRENT_DATE')
        }
      },
      include: [
        {
          model: Whatsapp, attributes: ["id", "name", "status", "timeSendQueue", "sendIdQueue"], where: {
            timeSendQueue: {
              [Op.gt]: 0
            }
          }
        },
      ]
    }); */}

{/*    companies.map(async c => {
      c.whatsapps.map(async w => {

        if (w.status === "CONNECTED") {

          var companyId = c.id;

          const moveQueue = w.timeSendQueue ? w.timeSendQueue : 0;
          const moveQueueId = w.sendIdQueue;
          const moveQueueTime = moveQueue;
          const idQueue = moveQueueId;
          const timeQueue = moveQueueTime;

          if (moveQueue > 0) {

            if (!isNaN(idQueue) && Number.isInteger(idQueue) && !isNaN(timeQueue) && Number.isInteger(timeQueue)) {

              const tempoPassado = moment().subtract(timeQueue, "minutes").utc().format();
              // const tempoAgora = moment().utc().format();

              const { count, rows: tickets } = await Ticket.findAndCountAll({
                where: {
                  status: "pending",
                  queueId: null,
                  companyId: companyId,
                  whatsappId: w.id,
                  updatedAt: {
                    [Op.lt]: tempoPassado
                  }
                },
                include: [
                  {
                    model: Contact,
                    as: "contact",
                    attributes: ["id", "name", "number", "email", "profilePicUrl"],
                    include: ["extraInfo"]
                  }
                ]
              });

              if (count > 0) {
                tickets.map(async ticket => {
                  await ticket.update({
                    queueId: idQueue
                  });

                  await ticket.reload();

                  const io = getIO();
                  io.to(statusRoom(companyId, ticket.status))
                    .to(notificationRoom(companyId))
                    .to(ticketRoom(companyId, ticket.id.toString()))
                    .emit(`company-${companyId}-ticket`, {
                      action: "update",
                      ticket,
                      ticketId: ticket.id
                    });

                  // io.to(statusRoom(companyId, "pending")).emit(`company-${companyId}-ticket`, {
                  //   action: "update",
                  //   ticket,
                  // });

                  logger.info(`Atendimento Perdido: ${ticket.id} - Empresa: ${companyId}`);
                });
              } else {
                logger.info(`Nenhum atendimento perdido encontrado - Empresa: ${companyId}`);
              }
            } else {
              logger.info(`Condição não respeitada - Empresa: ${companyId}`);
            }
          }
        }
      });
    });
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("SearchForQueue -> VerifyQueue: error", e.message);
    throw e;
  }
}; */}

async function handleCloseTicketsAutomatic() {
  const job = new CronJob('* * * * *', async () => {

    logger.info(`Serviço de fechamento de tickets iniciado`);

    const companies = await Company.findAll();    
    companies.map(async c => {
      try {

        const companyId = c.id;
        await ClosedAllOpenTickets(companyId);

      } catch (e: any) {
        Sentry.captureException(e);
        logger.error("ClosedAllOpenTickets -> Verify: error", e.message);
        throw e;
      }

    });
  });
  job.start()
}

async function handleVerifyFollowUps() {
  try {
    const sent = await processDueFollowUps();
    if (sent > 0) logger.info(`Follow-ups processados: ${sent}`);
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("FollowUpMonitor -> Verify: error", e.message);
  }
}

async function handleVerifySchedules(job) {
  try {
    const { count, rows: schedules } = await Schedule.findAndCountAll({
      where: {
        status: "PENDENTE",
        sentAt: null,
        sendAt: {
          [Op.gte]: moment().format("YYYY-MM-DD HH:mm:ss"),
          [Op.lte]: moment().add("30", "seconds").format("YYYY-MM-DD HH:mm:ss")
        }
      },
      include: [{ model: Contact, as: "contact" }]
    });
    if (count > 0) {
      schedules.map(async schedule => {
        await schedule.update({
          status: "AGENDADA"
        });
        sendScheduledMessages.add(
          "SendMessage",
          { schedule },
          { delay: 40000 }
        );
        logger.info(`Disparo agendado para: ${schedule.contact.name}`);
      });
    }
  } catch (e: any) {
    Sentry.captureException(e);
    logger.error("SendScheduledMessage -> Verify: error", e.message);
    throw e;
  }
}

async function handleSendScheduledMessage(job) {
  const {
    data: { schedule }
  } = job;
  let scheduleRecord: Schedule | null = null;

  try {
    scheduleRecord = await Schedule.findByPk(schedule.id);
  } catch (e) {
    Sentry.captureException(e);
    logger.info(`Erro ao tentar consultar agendamento: ${schedule.id}`);
  }

  try {
    await SendScheduledMessageService(schedule.id);

    await scheduleRecord?.update({
      sentAt: moment().format("YYYY-MM-DD HH:mm"),
      status: "ENVIADA"
    });

    logger.info(`Mensagem agendada enviada para: ${schedule.contact.name}`);
    sendScheduledMessages.clean(15000, "completed");
  } catch (e: any) {
    Sentry.captureException(e);
    await scheduleRecord?.update({
      status: "ERRO"
    });
    logger.error(`SendScheduledMessage -> agendamento ${schedule.id}: ${e?.message || e}`);
    throw e;
  }
}

async function handleVerifyCampaigns(job) {
  /**
   * @todo
   * Implementar filtro de campanhas
   */
  const { from, to } = campaignWindow();
  const campaigns: { id: number; scheduledAt: string }[] =
    await sequelize.query(
      `select id, "scheduledAt" from "Campaigns" c
    where "scheduledAt" between :from and :to and status = 'PROGRAMADA'`,
      { type: QueryTypes.SELECT, replacements: { from, to } }
    );

  if (campaigns.length > 0)
    logger.info(`Campanhas encontradas: ${campaigns.length}`);

  for (let campaign of campaigns) {
    try {
      const now = moment();
      const scheduledAt = moment(campaign.scheduledAt);
      const delay = scheduledAt.diff(now, "milliseconds");
      logger.info(
        `Campanha enviada para a fila de processamento: Campanha=${campaign.id}, Delay Inicial=${delay}`
      );
      // The fixed jobId keeps the next checks (every 20 s) from queueing
      // the same campaign again while this one is still running.
      await campaignQueue.add(
        "ProcessCampaign",
        {
          id: campaign.id,
          delay
        },
        {
          jobId: `process-campaign-${campaign.id}`,
          removeOnComplete: true,
          removeOnFail: true,
          timeout: JOB_TIMEOUT.ProcessCampaign
        }
      );
    } catch (err: any) {
      Sentry.captureException(err);
    }
  }
}

// Numbers that received another campaign of this company inside the anti-flood
// window, before this campaign's start. Empty set when the rule is off.
async function getAntiFloodNumbers(campaign): Promise<Set<string>> {
  const days = Number(campaign.antiFloodDays);
  if (!days || days <= 0) {
    return new Set<string>();
  }

  // Window anchored on the campaign's own start, fixed on scheduledAt so the
  // set is identical when getCampaign runs at process time and again at
  // finalize time. An anchor on `now` would drift and the campaign would never
  // close. Falls back to campaignStart() only when there is no scheduledAt.
  const start = campaign.scheduledAt
    ? new Date(campaign.scheduledAt)
    : campaignStart(campaign.scheduledAt);
  const since = new Date(start.getTime() - days * 24 * 60 * 60 * 1000);

  // CampaignShipping has no companyId; the JOIN with Campaign provides it.
  const shippings = await CampaignShipping.findAll({
    attributes: ["number"],
    include: [
      {
        model: Campaign,
        as: "campaign",
        attributes: [],
        required: true,
        where: { companyId: campaign.companyId }
      }
    ],
    where: {
      campaignId: { [Op.ne]: campaign.id },
      deliveredAt: { [Op.gte]: since, [Op.lt]: start }
    }
  });

  return new Set(shippings.map(s => s.number));
}

// Numbers of contacts carrying any of the excluded tags, within this company.
// Empty set when the rule is off.
async function getTagExcludedNumbers(campaign): Promise<Set<string>> {
  const tagIds = campaign.excludeTagIds;
  if (!isArray(tagIds) || tagIds.length === 0) {
    return new Set<string>();
  }

  const ticketTags = await TicketTag.findAll({
    where: { tagId: { [Op.in]: tagIds } },
    attributes: ["ticketId"]
  });
  const ticketIds = ticketTags.map(tt => tt.ticketId);
  if (ticketIds.length === 0) {
    return new Set<string>();
  }

  const tickets = await Ticket.findAll({
    where: { id: { [Op.in]: ticketIds }, companyId: campaign.companyId },
    attributes: ["contactId"]
  });
  const contactIds = tickets.map(t => t.contactId);
  if (contactIds.length === 0) {
    return new Set<string>();
  }

  const contacts = await Contact.findAll({
    where: { id: { [Op.in]: contactIds } },
    attributes: ["number"]
  });

  return new Set(contacts.map(c => c.number));
}

// Union of the numbers to exclude from this campaign (anti-flood + tags).
async function getExcludedNumbers(campaign): Promise<Set<string>> {
  const [antiFlood, tagged] = await Promise.all([
    getAntiFloodNumbers(campaign),
    getTagExcludedNumbers(campaign)
  ]);
  return mergeExcludedNumbers(antiFlood, tagged);
}

// The exclusion set (anti-flood JOIN + TicketTag→Ticket→Contact) is constant
// for a campaign run: the window is anchored on the fixed scheduledAt and the
// queries only look at shippings before that anchor. But getCampaign runs once
// in handleProcessCampaign and then once per contact in handlePrepareContact
// and handleDispatchCampaign (~2N+1 times), on the hottest path of the system.
// So we compute it once and cache it in Redis for the whole run; the per-contact
// calls read one cheap string instead of re-running the JOIN and the scans.
const EXCLUDED_CACHE_PREFIX = "campaign-excluded";
// Covers a full run with margin; the set is deterministic on scheduledAt, so a
// restart inside the window just reuses it and a new run recomputes after TTL.
const EXCLUDED_CACHE_TTL_SECONDS = 24 * 60 * 60;

// Returns the exclusion set for a campaign, from Redis when present, computing
// (and caching) it only on a miss. Redis being down never blocks a dispatch:
// we fall back to computing directly. Returns null only when the campaign is
// gone, so the caller can keep getCampaign's old base-not-found behaviour.
async function resolveExcludedNumbers(id): Promise<Set<string> | null> {
  const key = `${EXCLUDED_CACHE_PREFIX}:${id}`;

  try {
    const cached = await cacheLayer.get(key);
    if (cached !== null && cached !== undefined) {
      // Cache hit: no base findByPk and no exclusion queries this call.
      return deserializeExcludedNumbers(cached);
    }
  } catch (err: any) {
    // Redis unavailable: compute directly below instead of failing the run.
    logger.warn(`getCampaign -> excluded cache read falhou: ${err.message}`);
  }

  // Light load, only the fields the audience rules need. The heavy include in
  // getCampaign (contacts) stays untouched.
  const base = await Campaign.findByPk(id, {
    attributes: [
      "id",
      "antiFloodDays",
      "excludeTagIds",
      "scheduledAt",
      "companyId",
      "contactListId",
      "whatsappId"
    ]
  });

  if (!base) {
    return null;
  }

  // Both rules off -> both helpers early-return empty with no extra query.
  const excluded = await getExcludedNumbers(base);

  try {
    await cacheLayer.set(
      key,
      serializeExcludedNumbers(excluded),
      "EX",
      EXCLUDED_CACHE_TTL_SECONDS
    );
  } catch (err: any) {
    // A failed cache write must not abort the dispatch; next call recomputes.
    logger.warn(`getCampaign -> excluded cache write falhou: ${err.message}`);
  }

  return excluded;
}

async function getCampaign(id) {
  const resolved = await resolveExcludedNumbers(id);
  const excluded = resolved ?? new Set<string>();

  // Default behaviour (no rules) stays exactly isWhatsappValid: true. The
  // guard matters because Op.notIn: [] produces invalid SQL in Sequelize 5.
  const contactsWhere: any = { isWhatsappValid: true };
  if (excluded.size > 0) {
    contactsWhere.number = { [Op.notIn]: [...excluded] };
  }

  return await Campaign.findByPk(id, {
    include: [
      {
        model: ContactList,
        as: "contactList",
        attributes: ["id", "name"],
        include: [
          {
            model: ContactListItem,
            as: "contacts",
            attributes: ["id", "name", "number", "email", "isWhatsappValid"],
            where: contactsWhere
          }
        ]
      },
      {
        model: Whatsapp,
        as: "whatsapp",
        attributes: ["id", "name"]
      }
      // Sem os envios (shipping): no mesmo JOIN dos contatos o Postgres
      // devolvia contatos × envios (188 × 188 = 35 mil linhas) a cada
      // preparação e a cada disparo, e a API travava por horas.
    ]
  });
}

async function getContact(id) {
  return await ContactListItem.findByPk(id, {
    attributes: ["id", "name", "number", "email"]
  });
}

async function getSettings(campaign) {
  const settings = await CampaignSetting.findAll({
    where: { companyId: campaign.companyId },
    attributes: ["key", "value"]
  });

  let messageInterval: number = 20;
  let longerIntervalAfter: number = 20;
  let greaterInterval: number = 60;
  let variables: any[] = [];

  settings.forEach(setting => {
    if (setting.key === "messageInterval") {
      messageInterval = JSON.parse(setting.value);
    }
    if (setting.key === "longerIntervalAfter") {
      longerIntervalAfter = JSON.parse(setting.value);
    }
    if (setting.key === "greaterInterval") {
      greaterInterval = JSON.parse(setting.value);
    }
    if (setting.key === "variables") {
      variables = JSON.parse(setting.value);
    }
  });

  return {
    messageInterval,
    longerIntervalAfter,
    greaterInterval,
    variables
  };
}

export function parseToMilliseconds(seconds) {
  return seconds * 1000;
}

async function sleep(seconds) {
  logger.info(
    `Sleep de ${seconds} segundos iniciado: ${moment().format("HH:mm:ss")}`
  );
  return new Promise(resolve => {
    setTimeout(() => {
      logger.info(
        `Sleep de ${seconds} segundos finalizado: ${moment().format(
          "HH:mm:ss"
        )}`
      );
      resolve(true);
    }, parseToMilliseconds(seconds));
  });
}

// Filled messages, in order (message1 to message10).
export function getCampaignValidMessages(campaign) {
  const messages = [];
  for (let i = 1; i <= 10; i += 1) {
    const message = campaign[`message${i}`];
    if (!isNil(message) && !isEmpty(`${message}`.trim())) messages.push(message);
  }
  return messages;
}

function getCampaignValidConfirmationMessages(campaign) {
  const messages = [];

  if (
    !isEmpty(campaign.confirmationMessage1) &&
    !isNil(campaign.confirmationMessage1)
  ) {
    messages.push(campaign.confirmationMessage1);
  }

  if (
    !isEmpty(campaign.confirmationMessage2) &&
    !isNil(campaign.confirmationMessage2)
  ) {
    messages.push(campaign.confirmationMessage2);
  }

  if (
    !isEmpty(campaign.confirmationMessage3) &&
    !isNil(campaign.confirmationMessage3)
  ) {
    messages.push(campaign.confirmationMessage3);
  }

  if (
    !isEmpty(campaign.confirmationMessage4) &&
    !isNil(campaign.confirmationMessage4)
  ) {
    messages.push(campaign.confirmationMessage4);
  }

  if (
    !isEmpty(campaign.confirmationMessage5) &&
    !isNil(campaign.confirmationMessage5)
  ) {
    messages.push(campaign.confirmationMessage5);
  }

  return messages;
}

function getProcessedMessage(msg: string, variables: any[], contact: any) {
  let finalMessage = msg;

  if (finalMessage.includes("{nome}")) {
    finalMessage = finalMessage.replace(/{nome}/g, contact.name);
  }

  if (finalMessage.includes("{email}")) {
    finalMessage = finalMessage.replace(/{email}/g, contact.email);
  }

  if (finalMessage.includes("{numero}")) {
    finalMessage = finalMessage.replace(/{numero}/g, contact.number);
  }

  // Plain text replace: a shortcut with "(" or "*" must not become a regex.
  (variables || []).forEach(variable => {
    const tag = `{${variable?.key}}`;
    if (variable?.key && finalMessage.includes(tag)) {
      finalMessage = finalMessage.split(tag).join(`${variable.value ?? ""}`);
    }
  });

  return finalMessage;
}

export function randomValue(min, max) {
  return Math.floor(Math.random() * max) + min;
}

async function verifyAndFinalizeCampaign(campaign) {
  const { contacts } = campaign.contactList;

  const count1 = contacts.length;
  const count2 = await CampaignShipping.count({
    where: {
      campaignId: campaign.id,
      deliveredAt: {
        [Op.not]: null
      }
    }
  });

  if (count1 === count2) {
    await campaign.update({ status: "FINALIZADA", completedAt: moment() });
  }

  const io = getIO();
  io.to(companyRoom(campaign.companyId)).emit(`company-${campaign.companyId}-campaign`, {
    action: "update",
    record: campaign
  });
}

async function handleProcessCampaign(job) {
  try {
    const { id }: ProcessCampaignData = job.data;
    const campaign = await getCampaign(id);
    const settings = await getSettings(campaign);
    if (campaign) {
      const { contacts } = campaign.contactList;
      if (isArray(contacts)) {
        const contactData = contacts.map(contact => ({
          contactId: contact.id,
          campaignId: campaign.id,
          variables: settings.variables,
        }));

        // Intervals in seconds; the longer one after N messages (0 = never).
        const times = sendTimes(campaignStart(campaign.scheduledAt), contactData.length, settings);

        const queuePromises = [];
        for (let i = 0; i < contactData.length; i++) {
          const { contactId, campaignId, variables } = contactData[i];
          const sendAt = times[i].getTime();
          const queuePromise = campaignQueue.add(
            "PrepareContact",
            { contactId, campaignId, variables, sendAt },
            { removeOnComplete: true, timeout: JOB_TIMEOUT.PrepareContact }
          );
          queuePromises.push(queuePromise);
          logger.info(`Registro enviado pra fila de disparo: Campanha=${campaign.id};Contato=${contacts[i].name};envio=${times[i].toISOString()}`);
        }
        await Promise.all(queuePromises);
        await campaign.update({ status: "EM_ANDAMENTO" });
      }
    }
  } catch (err: any) {
    Sentry.captureException(err);
  }
}

async function handlePrepareContact(job) {
  try {
    const { contactId, campaignId, variables }: PrepareContactData = job.data;
    const campaign = await getCampaign(campaignId);
    const contact = await getContact(contactId);

    const campaignShipping: any = {};
    campaignShipping.number = contact.number;
    campaignShipping.contactId = contactId;
    campaignShipping.campaignId = campaignId;

    const messages = getCampaignValidMessages(campaign);
    if (messages.length && campaign.randomizeMessages === false) {
      // In order: all go at dispatch; this copy is what the report shows.
      campaignShipping.message = messages.map(m => getProcessedMessage(m, variables, contact)).join("\n\n");
    } else if (messages.length) {
      const radomIndex = randomValue(0, messages.length);
      const message = getProcessedMessage(
        messages[radomIndex],
        variables,
        contact
      );
      campaignShipping.message = message;
    }

    if (campaign.confirmation) {
      const confirmationMessages =
        getCampaignValidConfirmationMessages(campaign);
      if (confirmationMessages.length) {
        const radomIndex = randomValue(0, confirmationMessages.length);
        const message = getProcessedMessage(
          confirmationMessages[radomIndex],
          variables,
          contact
        );
        campaignShipping.confirmationMessage = message;
      }
    }

    const [record, created] = await CampaignShipping.findOrCreate({
      where: {
        campaignId: campaignShipping.campaignId,
        contactId: campaignShipping.contactId
      },
      defaults: campaignShipping
    });

    if (
      !created &&
      record.deliveredAt === null &&
      record.confirmationRequestedAt === null
    ) {
      record.set(campaignShipping);
      await record.save();
    }

    // Processing the campaign again (a restart, or a retry after a timeout)
    // must not give a contact a second dispatch while the first is pending.
    let pending = false;
    if (!created && record.jobId) {
      const existing = await campaignQueue.getJob(record.jobId);
      const state = existing ? await existing.getState() : null;
      pending = ["delayed", "waiting", "active", "paused"].includes(state as string);
    }

    if (
      !pending &&
      record.deliveredAt === null &&
      record.confirmationRequestedAt === null
    ) {
      const nextJob = await campaignQueue.add(
        "DispatchCampaign",
        {
          campaignId: campaign.id,
          campaignShippingId: record.id,
          contactListItemId: contactId
        },
        // Measured now, from the absolute time: a slow prepare no longer
        // pushes the message later.
        dispatchOptions(dispatchDelay(job.data))
      );

      await record.update({ jobId: nextJob.id });
    }

    await verifyAndFinalizeCampaign(campaign);
  } catch (err: any) {
    Sentry.captureException(err);
    logger.error(`campaignQueue -> PrepareContact -> error: ${err.message}`);
  }
}

async function handleDispatchCampaign(job) {
  try {
    const { data } = job;
    const { campaignShippingId, campaignId }: DispatchCampaignData = data;
    const campaign = await getCampaign(campaignId);

    if (!campaign.whatsapp) {
      logger.error(`campaignQueue -> DispatchCampaign -> error: whatsapp not found`);
      return;
    }

    const channel = getChannel(campaign.whatsapp.id);

    if (!channel.isReady()) {
      // Put it back instead of dropping it: the message goes when the
      // connection returns (or is given up after about two hours).
      const retries = data.notReadyRetries || 0;
      const retryIn = notReadyRetry(retries);
      if (retryIn === null) {
        logger.error(
          `campaignQueue -> DispatchCampaign: conexão ${campaign.whatsapp.id} fora há muito tempo, envio desistido: Campanha=${campaignId};Registro=${campaignShippingId}`
        );
        return;
      }
      if (retries === 0) {
        logger.warn(
          `campaignQueue -> DispatchCampaign: conexão ${campaign.whatsapp.id} não está pronta, envio reagendado: Campanha=${campaignId};Registro=${campaignShippingId}`
        );
      }
      const retryJob = await campaignQueue.add(
        "DispatchCampaign",
        { ...data, notReadyRetries: retries + 1 },
        dispatchOptions(retryIn)
      );
      await CampaignShipping.update({ jobId: retryJob.id }, { where: { id: campaignShippingId } });
      return;
    }

    logger.info(
      `Disparo de campanha solicitado: Campanha=${campaignId};Registro=${campaignShippingId}`
    );

    const campaignShipping = await CampaignShipping.findByPk(
      campaignShippingId,
      {
        include: [{ model: ContactListItem, as: "contact" }]
      }
    );

    // A retry (after a timeout) must not send twice. A confirmed shipping
    // was delivered already (the question) and now gets the message.
    if (campaignShipping.deliveredAt && !campaignShipping.confirmedAt) {
      logger.info(`Disparo ignorado, já entregue: Campanha=${campaignId};Registro=${campaignShippingId}`);
      return;
    }

    const to = await numberAddress(campaignShipping.number, campaign.companyId);

    const askingConfirmation = campaign.confirmation && campaignShipping.confirmation === null;

    // The confirmation question goes alone. Otherwise one message (picked at
    // prepare time) or, with randomizeMessages off, every message in order.
    let texts: string[] = [askingConfirmation ? campaignShipping.confirmationMessage : campaignShipping.message];
    if (!askingConfirmation && campaign.randomizeMessages === false) {
      const { variables } = await getSettings(campaign);
      const ordered = getCampaignValidMessages(campaign).map(m => getProcessedMessage(m, variables, campaignShipping.contact));
      if (ordered.length) texts = ordered;
    }
    // {{variables}} are filled here, at sending time, so dates are right.
    const bodies = await Promise.all(
      texts.map(text =>
        formatForCampaign(campaignText(text), {
          contact: campaignShipping.contact,
          companyId: campaign.companyId,
          connectionName: campaign.whatsapp.name
        })
      )
    );

    for (let i = 0; i < bodies.length; i += 1) {
      const body = bodies[i];
      let sent;
      let media;
      // The file goes with the first message, as its caption.
      if (i === 0 && campaign.mediaPath) {
        const publicFolder = path.resolve(__dirname, "..", "public");
        const filePath = path.join(publicFolder, campaign.mediaPath);

        sent = await channel.send(to, contentFromFile(campaign.mediaName, filePath, body));
        media = { path: filePath, fileName: campaign.mediaName, mimetype: `${mime.lookup(filePath) || "application/octet-stream"}` };
      } else {
        sent = await channel.send(to, { type: "text", text: body });
      }

      // The echo is ignored: the message gets into the contact's history here.
      try {
        await SaveCampaignMessageService({
          companyId: campaign.companyId,
          whatsappId: campaign.whatsapp.id,
          number: campaignShipping.number,
          name: campaignShipping.contact?.name || campaignShipping.number,
          sent,
          body,
          media
        });
      } catch (err: any) {
        Sentry.captureException(err);
        logger.error(`Campaign message sent but not saved: Campanha=${campaignId};Registro=${campaignShippingId}: ${err.message}`);
      }

      // A short pause keeps the messages in order on the phone.
      if (i < bodies.length - 1) await new Promise(resolve => setTimeout(resolve, 1500));
    }
    if (askingConfirmation && !campaign.mediaPath) await campaignShipping.update({ confirmationRequestedAt: moment() });
    await campaignShipping.update({ deliveredAt: moment() });

    await verifyAndFinalizeCampaign(campaign);

    const io = getIO();
    io.to(companyRoom(campaign.companyId)).emit(`company-${campaign.companyId}-campaign`, {
      action: "update",
      record: campaign
    });

    logger.info(
      `Campanha enviada para: Campanha=${campaignId};Contato=${campaignShipping.contact.name}`
    );
  } catch (err: any) {
    Sentry.captureException(err);
    logger.error(err.message);
    console.log(err.stack);
  }
}

async function handleLoginStatus(job) {
  const users: { id: number }[] = await sequelize.query(
    `select id from "Users" where "updatedAt" < now() - '5 minutes'::interval and online = true`,
    { type: QueryTypes.SELECT }
  );
  for (let item of users) {
    try {
      const user = await User.findByPk(item.id);
      await user.update({ online: false });
      logger.info(`Usuário passado para offline: ${item.id}`);
    } catch (e: any) {
      Sentry.captureException(e);
    }
  }
}


async function handleInvoiceCreate() {
  logger.info("Iniciando geração de boletos");
  const job = new CronJob('*/5 * * * * *', async () => {


    const companies = await Company.findAll();
    companies.map(async c => {
      var dueDate = c.dueDate;
      const date = moment(dueDate).format();
      const timestamp = moment().format();
      const hoje = moment(moment()).format("DD/MM/yyyy");
      var vencimento = moment(dueDate).format("DD/MM/yyyy");

      var diff = moment(vencimento, "DD/MM/yyyy").diff(moment(hoje, "DD/MM/yyyy"));
      var dias = moment.duration(diff).asDays();

      if (dias < 20) {
        const plan = await Plan.findByPk(c.planId);

        const sql = `SELECT COUNT(*) mycount FROM "Invoices" WHERE "companyId" = ${c.id} AND "dueDate"::text LIKE '${moment(dueDate).format("yyyy-MM-DD")}%';`
        const invoice = await sequelize.query(sql,
          { type: QueryTypes.SELECT }
        );
        if (invoice[0]['mycount'] > 0) {

        } else {
          const sql = `INSERT INTO "Invoices" (detail, status, value, "updatedAt", "createdAt", "dueDate", "companyId")
          VALUES ('${plan.name}', 'open', '${plan.value}', '${timestamp}', '${timestamp}', '${date}', ${c.id});`

          const invoiceInsert = await sequelize.query(sql,
            { type: QueryTypes.INSERT }
          );

          /*           let transporter = nodemailer.createTransport({
                      service: 'gmail',
                      auth: {
                        user: 'email@gmail.com',
                        pass: 'senha'
                      }
                    });
 
                    const mailOptions = {
                      from: 'heenriquega@gmail.com', // sender address
                      to: `${c.email}`, // receiver (use array of string for a list)
                      subject: 'Fatura gerada - Sistema', // Subject line
                      html: `Olá ${c.name} esté é um email sobre sua fatura!<br>
          <br>
          Vencimento: ${vencimento}<br>
          Valor: ${plan.value}<br>
          Link: ${process.env.FRONTEND_URL}/financeiro<br>
          <br>
          Qualquer duvida estamos a disposição!
                      `// plain text body
                    };
 
                    transporter.sendMail(mailOptions, (err, info) => {
                      if (err)
                        console.log(err)
                      else
                        console.log(info);
                    }); */

        }





      }

    });
  });
  job.start()
}

handleCloseTicketsAutomatic()

//handleInvoiceCreate()

export async function startQueueProcess() {
  logger.info("Iniciando processamento de filas");

  // Registra nos logs do sistema quando o job desiste (última tentativa); as
  // tentativas intermediárias já são logadas pelos próprios handlers.
  [messageQueue, scheduleMonitor, sendScheduledMessages, campaignQueue, userMonitor, followUpMonitor, queueMonitor].forEach(queue =>
    queue.on("failed", (job, err) => {
      if (job && job.attemptsMade < (job.opts?.attempts || 1)) return;
      logger.error({ err }, `Fila ${queue.name} job ${job?.id} (${job?.name}) falhou`);
    })
  );

  messageQueue.process("SendMessage", handleSendMessage);

  scheduleMonitor.process("Verify", handleVerifySchedules);

  sendScheduledMessages.process("SendMessage", handleSendScheduledMessage);

  campaignQueue.process("VerifyCampaigns", handleVerifyCampaigns);

  campaignQueue.process("ProcessCampaign", handleProcessCampaign);

  campaignQueue.process("PrepareContact", handlePrepareContact);

  campaignQueue.process("DispatchCampaign", handleDispatchCampaign);

  userMonitor.process("VerifyLoginStatus", handleLoginStatus);

  followUpMonitor.process("Verify", handleVerifyFollowUps);

  //queueMonitor.process("VerifyQueueStatus", handleVerifyQueue);

  scheduleMonitor.add(
    "Verify",
    {},
    {
      repeat: { cron: "*/5 * * * * *", key: "verify" },
      removeOnComplete: true
    }
  );

  campaignQueue.add(
    "VerifyCampaigns",
    {},
    {
      repeat: { cron: "*/20 * * * * *", key: "verify-campaing" },
      removeOnComplete: true,
      removeOnFail: true,
      timeout: JOB_TIMEOUT.VerifyCampaigns
    }
  );

  userMonitor.add(
    "VerifyLoginStatus",
    {},
    {
      repeat: { cron: "* * * * *", key: "verify-login" },
      removeOnComplete: true
    }
  );

  followUpMonitor.add(
    "Verify",
    {},
    {
      repeat: { cron: "*/30 * * * * *", key: "verify-followups" },
      removeOnComplete: true
    }
  );

  queueMonitor.add(
    "VerifyQueueStatus",
    {},
    {
      repeat: { cron: "*/20 * * * * *" },
      removeOnComplete: true
    }
  );
}
