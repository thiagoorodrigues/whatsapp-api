import { Router } from "express";

import userRoutes from "./userRoutes";
import authRoutes from "./authRoutes";
import settingRoutes from "./settingRoutes";
import contactRoutes from "./contactRoutes";
import ticketRoutes from "./ticketRoutes";
import whatsappRoutes from "./whatsappRoutes";
import messageRoutes from "./messageRoutes";
import whatsappSessionRoutes from "./whatsappSessionRoutes";
import queueRoutes from "./queueRoutes";
import companyRoutes from "./companyRoutes";
import planRoutes from "./planRoutes";
import ticketNoteRoutes from "./ticketNoteRoutes";
import quickMessageRoutes from "./quickMessageRoutes";
import dashboardRoutes from "./dashboardRoutes";
import scheduleRoutes from "./scheduleRoutes";
import tagRoutes from "./tagRoutes";
import contactListRoutes from "./contactListRoutes";
import contactListItemRoutes from "./contactListItemRoutes";
import campaignRoutes from "./campaignRoutes";
import campaignSettingRoutes from "./campaignSettingRoutes";
import invoiceRoutes from "./invoicesRoutes";
import subscriptionRoutes from "./subScriptionRoutes";
import ticketTagRoutes from "./ticketTagRoutes";
import queueIntegrationRoutes from "./queueIntegrationRoutes";
import flowRoutes from "./flowRoutes";
import aiAgentRoutes from "./aiAgentRoutes";
import systemLogRoutes from "./systemLogRoutes";
import serverMonitorRoutes from "./serverMonitorRoutes";
import emailRoute from "./emailRoute"; //Email
import forgotsRoutes from "./forgotPasswordRoutes"; // Reset Passwd
import crmRoutes from "./crmRoutes";
import followUpRoutes from "./followUpRoutes";
import integrationRoutes from "./integrationRoutes";
import historyImportRoutes from "./historyImportRoutes";
const routes = Router();

routes.use(userRoutes);
routes.use("/auth", authRoutes);
routes.use(settingRoutes);
routes.use(contactRoutes);
routes.use(ticketRoutes);
routes.use(whatsappRoutes);
routes.use(messageRoutes);
routes.use(messageRoutes);
routes.use(whatsappSessionRoutes);
routes.use(queueRoutes);
routes.use(companyRoutes);
routes.use(planRoutes);
routes.use(ticketNoteRoutes);
routes.use(quickMessageRoutes);
routes.use(dashboardRoutes);
routes.use(scheduleRoutes);
routes.use(tagRoutes);
routes.use(contactListRoutes);
routes.use(contactListItemRoutes);
routes.use(campaignRoutes);
routes.use(campaignSettingRoutes);
routes.use(subscriptionRoutes);
routes.use(invoiceRoutes);
routes.use(ticketTagRoutes);
routes.use(queueIntegrationRoutes);
routes.use(flowRoutes);
routes.use(aiAgentRoutes);
routes.use(crmRoutes);
routes.use(followUpRoutes);
routes.use(integrationRoutes);
routes.use(historyImportRoutes);
routes.use(systemLogRoutes);
routes.use(serverMonitorRoutes);
routes.use(emailRoute); //Email
routes.use(forgotsRoutes);// Reset Passwd

export default routes;
