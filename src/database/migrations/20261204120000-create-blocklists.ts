import { QueryInterface, DataTypes } from "sequelize";

// One row per company and blocked number (opt-out "SAIR" or added by hand).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("Blocklists", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      number: { type: DataTypes.STRING, allowNull: false },
      companyId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "Companies", key: "id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE"
      },
      source: { type: DataTypes.STRING, allowNull: false, defaultValue: "manual" },
      reason: { type: DataTypes.STRING, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await queryInterface.addIndex("Blocklists", ["companyId", "number"], {
      unique: true,
      name: "blocklists_company_number"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("Blocklists");
  }
};
