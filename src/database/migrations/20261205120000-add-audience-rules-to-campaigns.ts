import { QueryInterface, DataTypes } from "sequelize";

// Audience segmentation (B1 PR1): two optional filters over a campaign's
// contact list, applied in getCampaign.
// - antiFloodDays: null/0 = off. When > 0, excludes numbers that received
//   another campaign of the company inside the window before the start.
// - excludeTagIds: array of Tag ids; excludes numbers whose Contact carries
//   any of these tags. JSONB, same as Ticket.flowVariables.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Campaigns", "antiFloodDays", {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null
    });
    await queryInterface.addColumn("Campaigns", "excludeTagIds", {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: null
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Campaigns", "excludeTagIds");
    await queryInterface.removeColumn("Campaigns", "antiFloodDays");
  }
};
