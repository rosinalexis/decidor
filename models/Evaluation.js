const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Evaluation',
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      criterionId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      alternativeId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      value: { type: DataTypes.DOUBLE, allowNull: false },
    },
    {
      tableName: 'evaluations',
      indexes: [{ name: 'uq_eval', unique: true, fields: ['criterion_id', 'alternative_id'] }],
    }
  );
