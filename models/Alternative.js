const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Alternative',
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      decisionId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: { notEmpty: { msg: "Le nom de l'alternative est obligatoire." } },
      },
      description: { type: DataTypes.TEXT, allowNull: true },
    },
    { tableName: 'alternatives' }
  );
