const { DataTypes } = require('sequelize');

// Comparaison par paires AHP (échelle de Saaty).
// Convention : seule la paire canonique (itemAId < itemBId) est stockée ;
// la valeur réciproque (1/value) est déduite par le moteur de calcul.
module.exports = (sequelize) =>
  sequelize.define(
    'PairwiseComparison',
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      decisionId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      // 'criteria'    : comparaison des critères racines (criterionId = NULL)
      // 'alternative' : comparaison des alternatives sur le critère feuille criterionId
      matrixType: { type: DataTypes.ENUM('criteria', 'alternative'), allowNull: false },
      criterionId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      itemAId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      itemBId: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      value: {
        type: DataTypes.DOUBLE,
        allowNull: false,
        validate: {
          min: { args: [1 / 9], msg: 'Valeur de Saaty entre 1/9 et 9.' },
          max: { args: [9], msg: 'Valeur de Saaty entre 1/9 et 9.' },
        },
      },
    },
    {
      tableName: 'pairwise_comparisons',
      indexes: [
        {
          name: 'uq_pairwise',
          unique: true,
          fields: ['decision_id', 'matrix_type', 'criterion_id', 'item_a_id', 'item_b_id'],
        },
      ],
    }
  );
