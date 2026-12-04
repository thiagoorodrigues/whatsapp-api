import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  Default,
  AllowNull,
  HasMany,
  Unique,
  BelongsToMany,
  ForeignKey,
  BelongsTo
} from "sequelize-typescript";
import Queue from "./Queue";
import Ticket from "./Ticket";
import WhatsappQueue from "./WhatsappQueue";
import Company from "./Company";
import QueueIntegrations from "./QueueIntegrations";

import Flow from "./Flow";
import AiAgent from "./AiAgent";
@Table
class Whatsapp extends Model<Whatsapp> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull
  @Unique
  @Column(DataType.TEXT)
  name: string;

  // Phone number (digits) of the connected account; set when it connects.
  @Column
  number: string;

  @Column(DataType.TEXT)
  session: string;

  @Column(DataType.TEXT)
  qrcode: string;

  @Column
  status: string;

  @Column
  battery: string;

  @Column
  plugged: boolean;

  @Column
  retries: number;

  @Default("")
  @Column(DataType.TEXT)
  greetingMessage: string;

  @Default("")
  @Column(DataType.TEXT)
  farewellMessage: string;

  @Default("")
  @Column(DataType.TEXT)
  complationMessage: string;

  @Default("")
  @Column(DataType.TEXT)
  outOfHoursMessage: string;

  @Default("")
  @Column(DataType.TEXT)
  ratingMessage: string;

  @Column({ defaultValue: "stable" })
  provider: string;

  @Default(false)
  @AllowNull
  @Column
  isDefault: boolean;

  @Default(false)
  @AllowNull
  @Column
  importMessages: boolean;

  // History import: file the imported conversations as closed (Resolvidos)
  // or leave them waiting in the queue.
  @Default(true)
  @Column
  closeImportedTickets: boolean;

  @Default(false)
  @Column
  showOnline: boolean;

  @AllowNull
  @Column
  color: string;

  @Default("")
  @AllowNull
  @Column(DataType.DATEONLY)
  initialDate: Date;

  @Default("")
  @AllowNull
  @Column(DataType.DATEONLY)
  finalDate: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @HasMany(() => Ticket)
  tickets: Ticket[];

  @BelongsToMany(() => Queue, () => WhatsappQueue)
  queues: Array<Queue & { WhatsappQueue: WhatsappQueue }>;

  @HasMany(() => WhatsappQueue)
  whatsappQueues: WhatsappQueue[];

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column
  token: string;

  //@Default(0)
  //@Column
  //timeSendQueue: number;

  //@Column
  //sendIdQueue: number;
  
  @Column
  transferQueueId: number;

  @Column
  timeToTransfer: number;  


  @ForeignKey(() => QueueIntegrations)
  @Column
  integrationId: number;

  @BelongsTo(() => QueueIntegrations)
  queueIntegrations: QueueIntegrations;

  @Column
  expiresTicket: number;

  @Column
  expiresInactiveMessage: string;

  // Per-connection rate limit (B3). Null = no limit (today's behaviour).
  @AllowNull
  @Column
  dailyMessageLimit: number;

  @AllowNull
  @Column
  messageIntervalSeconds: number;

  // Chatbot flow that answers new conversations on this connection.
  @ForeignKey(() => Flow)
  @Column
  flowId: number | null;

  @BelongsTo(() => Flow)
  flow: Flow;

  // AI agent that answers new conversations on this connection.
  @ForeignKey(() => AiAgent)
  @Column
  aiAgentId: number | null;

  @BelongsTo(() => AiAgent)
  aiAgent: AiAgent;

  // Session holds the WhatsApp credentials and token the external API key:
  // neither goes out in API responses or socket events. Admins read the
  // token through WhatsAppController.show.
  toJSON(): object {
    const { session, token, ...rest } = super.toJSON() as any;
    return rest;
  }
}

export default Whatsapp;
