import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  PrimaryKey,
  AutoIncrement,
  ForeignKey,
  BelongsTo,
  HasMany,
  DataType,
  Default
} from "sequelize-typescript";
import CampaignShipping from "./CampaignShipping";
import Company from "./Company";
import ContactList from "./ContactList";
import User from "./User";
import Whatsapp from "./Whatsapp";

@Table({ tableName: "Campaigns" })
class Campaign extends Model<Campaign> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column
  name: string;

  @Column({ defaultValue: "" })
  message1: string;

  @Column({ defaultValue: "" })
  message2: string;

  @Column({ defaultValue: "" })
  message3: string;

  @Column({ defaultValue: "" })
  message4: string;

  @Column({ defaultValue: "" })
  message5: string;

  @Column({ type: DataType.TEXT, defaultValue: "" })
  message6: string;

  @Column({ type: DataType.TEXT, defaultValue: "" })
  message7: string;

  @Column({ type: DataType.TEXT, defaultValue: "" })
  message8: string;

  @Column({ type: DataType.TEXT, defaultValue: "" })
  message9: string;

  @Column({ type: DataType.TEXT, defaultValue: "" })
  message10: string;

  // On: each contact gets one message at random. Off: all, in order.
  @Default(true)
  @Column
  randomizeMessages: boolean;

  @Column({ defaultValue: "" })
  confirmationMessage1: string;

  @Column({ defaultValue: "" })
  confirmationMessage2: string;

  @Column({ defaultValue: "" })
  confirmationMessage3: string;

  @Column({ defaultValue: "" })
  confirmationMessage4: string;

  @Column({ defaultValue: "" })
  confirmationMessage5: string;

  @Column({ defaultValue: "INATIVA" })
  status: string; // INATIVA, PROGRAMADA, EM_ANDAMENTO, CANCELADA, FINALIZADA

  @Column
  confirmation: boolean;

  @Column
  mediaPath: string;

  @Column
  mediaName: string;

  @Column
  scheduledAt: Date;

  @Column
  completedAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => ContactList)
  @Column
  contactListId: number;

  @BelongsTo(() => ContactList)
  contactList: ContactList;

  @ForeignKey(() => Whatsapp)
  @Column
  whatsappId: number;

  @BelongsTo(() => Whatsapp)
  whatsapp: Whatsapp;

  // Attendant (owner) applied to the ticket at dispatch. Alias "attendant" so it
  // does not clash with the Ticket's own "user" association.
  @ForeignKey(() => User)
  @Column
  attendantId: number;

  @BelongsTo(() => User)
  attendant: User;

  // On: do not overwrite an owner already set on a reused ticket.
  @Default(false)
  @Column
  keepAttendant: boolean;


  @HasMany(() => CampaignShipping)
  shipping: CampaignShipping[];
}

export default Campaign;
