import { QueryInterface, DataTypes } from "sequelize";

// Per-recipient shipping status, so a not-delivered recipient can be told
// apart: delivered | dropped (gave up) | failed, vs the default pending.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("CampaignShipping", "status", {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "pending"
    });
    await queryInterface.addColumn("CampaignShipping", "failReason", {
      type: DataTypes.TEXT,
      allowNull: true
    });
    // Backfill: anything already delivered is marked delivered.
    await queryInterface.sequelize.query(
      `UPDATE "CampaignShipping" SET "status"='delivered' WHERE "deliveredAt" IS NOT NULL`
    );
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("CampaignShipping", "failReason");
    await queryInterface.removeColumn("CampaignShipping", "status");
  }
};
