const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Criterion',
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      decisionId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      parentId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: { notEmpty: { msg: 'Le nom du critère est obligatoire.' } },
      },
      description: { type: DataTypes.TEXT, allowNull: true },
      // Poids relatif à ses frères : la somme des poids d'une même fratrie doit faire 1.
      weight: {
        type: DataTypes.DECIMAL(6, 4),
        allowNull: false,
        defaultValue: 1,
        get() {
          return parseFloat(this.getDataValue('weight'));
        },
        validate: {
          min: { args: [0], msg: 'Le poids doit être entre 0 et 1.' },
          max: { args: [1], msg: 'Le poids doit être entre 0 et 1.' },
        },
      },
      type: {
        type: DataTypes.ENUM('quantitative', 'qualitative'),
        allowNull: false,
        defaultValue: 'quantitative',
      },
      unit: { type: DataTypes.STRING(50), allowNull: true },
      // true = bénéfique (plus c'est haut, mieux c'est) ; false = coût.
      isBeneficial: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: 'criteria' }
  );
