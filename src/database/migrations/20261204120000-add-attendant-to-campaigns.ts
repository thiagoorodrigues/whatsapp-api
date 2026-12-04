import { QueryInterface, DataTypes } from "sequelize";

// Campaign keeps the ticket's attendant (owner): remarketing no longer needs to
// split campaigns by (connection × attendant). attendantId is the owner applied
// at dispatch; keepAttendant preserves an owner already set on a reused ticket.
// onDelete SET NULL: removing the user must not remove the campaign.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Campaigns", "attendantId", {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "Users", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "SET NULL"
    });
    await queryInterface.addColumn("Campaigns", "keepAttendant", {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Campaigns", "keepAttendant");
    await queryInterface.removeColumn("Campaigns", "attendantId");
  }
};
