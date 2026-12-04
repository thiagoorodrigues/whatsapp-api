import { Sequelize } from "sequelize-typescript";
import User from "../models/User";
import Setting from "../models/Setting";
import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
import Whatsapp from "../models/Whatsapp";
import ContactCustomField from "../models/ContactCustomField";
import Message from "../models/Message";
import Queue from "../models/Queue";
import WhatsappQueue from "../models/WhatsappQueue";
import UserQueue from "../models/UserQueue";
import Company from "../models/Company";
import Plan from "../models/Plan";
import TicketNote from "../models/TicketNote";
import QuickMessage from "../models/QuickMessage";
import TicketTraking from "../models/TicketTraking";
import UserRating from "../models/UserRating";
import Schedule from "../models/Schedule";
import Tag from "../models/Tag";
import TicketTag from "../models/TicketTag";
import ContactList from "../models/ContactList";
import ContactListItem from "../models/ContactListItem";
import Campaign from "../models/Campaign";
import CampaignSetting from "../models/CampaignSetting";
import Baileys from "../models/Baileys";
import CampaignShipping from "../models/CampaignShipping";
import Invoices from "../models/Invoices";
import Subscriptions from "../models/Subscriptions";
import BaileysChats from "../models/BaileysChats";
import QueueIntegrations from "../models/QueueIntegrations";
import Email from "../models/Email"; //Email
import Logs from "../models/Logs";
import MensagensDisparos from "../models/MensagensDisparos";
import Flow from "../models/Flow";
import AiAgent from "../models/AiAgent";
import AiAgentRun from "../models/AiAgentRun";
import AiMcpConnection from "../models/AiMcpConnection";
import AiOAuthClient from "../models/AiOAuthClient";
import AiKnowledgeDocument from "../models/AiKnowledgeDocument";
import AiKnowledgeChunk from "../models/AiKnowledgeChunk";
import WhatsappContact from "../models/WhatsappContact";
import BaileysKey from "../models/BaileysKey";
import Funnel from "../models/Funnel";
import FunnelStage from "../models/FunnelStage";
import FunnelQueue from "../models/FunnelQueue";
import LossReason from "../models/LossReason";
import Deal from "../models/Deal";
import DealEvent from "../models/DealEvent";
import FunnelRule from "../models/FunnelRule";
import FollowUpRule from "../models/FollowUpRule";
import FollowUpStep from "../models/FollowUpStep";
import FollowUpEnrollment from "../models/FollowUpEnrollment";
import SystemLog from "../models/SystemLog";
import ServerMetric from "../models/ServerMetric";
import CompanyIntegration from "../models/CompanyIntegration";
import Blocklist from "../models/Blocklist";

// eslint-disable-next-line
const dbConfig = require("../config/database");
// import dbConfig from "../config/database";

const sequelize = new Sequelize(dbConfig);

const models = [
  Company,
  User,
  Contact,
  Ticket,
  Message,
  Whatsapp,
  ContactCustomField,
  Setting,
  Queue,
  WhatsappQueue,
  UserQueue,
  Plan,
  TicketNote,
  QuickMessage,
  TicketTraking,
  UserRating,
  Schedule,
  Tag,
  TicketTag,
  ContactList,
  ContactListItem,
  Campaign,
  CampaignSetting,
  Baileys,
  CampaignShipping,
  Invoices,
  Subscriptions,
  BaileysChats,
  Email,
  QueueIntegrations,
  Logs,
  MensagensDisparos,
  Flow,
  AiAgent,
  AiAgentRun,
  AiMcpConnection,
  AiOAuthClient,
  AiKnowledgeDocument,
  AiKnowledgeChunk,
  WhatsappContact,
  BaileysKey,
  Funnel,
  FunnelStage,
  FunnelQueue,
  LossReason,
  Deal,
  DealEvent,
  FunnelRule,
  FollowUpRule,
  FollowUpStep,
  FollowUpEnrollment,
  SystemLog,
  ServerMetric,
  CompanyIntegration,
  Blocklist
];

sequelize.addModels(models);

export default sequelize;
