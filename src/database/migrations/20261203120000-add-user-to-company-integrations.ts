import { QueryInterface, DataTypes } from "sequelize";

// Token de integração por atendente: cada usuário cola o próprio token (a venda
// fica com o dono do token). As linhas antigas, da empresa, ficam com userId
// nulo e deixam de ser usadas.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("CompanyIntegrations", "userId", {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "Users", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "CASCADE"
    });
    await queryInterface.removeIndex("CompanyIntegrations", "company_integrations_company_provider");
    await queryInterface.addIndex("CompanyIntegrations", ["userId", "provider"], {
      unique: true,
      name: "company_integrations_user_provider"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeIndex("CompanyIntegrations", "company_integrations_user_provider");
    await queryInterface.sequelize.query('DELETE FROM "CompanyIntegrations" WHERE "userId" IS NOT NULL');
    await queryInterface.removeColumn("CompanyIntegrations", "userId");
    await queryInterface.addIndex("CompanyIntegrations", ["companyId", "provider"], {
      unique: true,
      name: "company_integrations_company_provider"
    });
  }
};
