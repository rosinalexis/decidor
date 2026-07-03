const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'User',
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: { isEmail: { msg: 'Adresse e-mail invalide.' } },
      },
      passwordHash: { type: DataTypes.STRING, allowNull: false },
    },
    { tableName: 'users' }
  );
