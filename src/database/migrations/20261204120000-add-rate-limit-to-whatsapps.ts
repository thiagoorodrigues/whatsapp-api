import { QueryInterface, DataTypes } from "sequelize";

// Per-connection rate limit (B3): daily cap and minimum spacing applied inside
// a campaign. Null = no limit = today's behaviour.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Whatsapps", "dailyMessageLimit", {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null
    });
    await queryInterface.addColumn("Whatsapps", "messageIntervalSeconds", {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: null
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Whatsapps", "dailyMessageLimit");
    await queryInterface.removeColumn("Whatsapps", "messageIntervalSeconds");
  }
};
