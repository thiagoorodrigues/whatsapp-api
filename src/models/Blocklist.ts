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
  AllowNull,
  Default
} from "sequelize-typescript";
import Company from "./Company";

// One row per company and blocked number: the contact that opted out (replied
// "SAIR") or was blocked by hand. Campaign dispatch skips these numbers.
@Table({ tableName: "Blocklists" })
class Blocklist extends Model<Blocklist> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  number: string;

  @ForeignKey(() => Company)
  @AllowNull(false)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  // "opt-out" (contact replied SAIR) or "manual" (added through the API).
  @Default("manual")
  @Column
  source: string;

  @Column
  reason: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default Blocklist;
