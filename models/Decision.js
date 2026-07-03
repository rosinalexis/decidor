const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Decision',
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      title: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: { notEmpty: { msg: 'Le titre est obligatoire.' } },
      },
      description: { type: DataTypes.TEXT, allowNull: true },
    },
    { tableName: 'decisions' }
  );
