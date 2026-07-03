const { Sequelize } = require('sequelize');

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    dialect: 'mysql',
    logging: false,
    define: {
      underscored: true, // colonnes snake_case (cf. database.sql)
    },
  }
);

const User = require('./User')(sequelize);
const Decision = require('./Decision')(sequelize);
const Criterion = require('./Criterion')(sequelize);
const Alternative = require('./Alternative')(sequelize);
const Evaluation = require('./Evaluation')(sequelize);
const PairwiseComparison = require('./PairwiseComparison')(sequelize);

// Associations
User.hasMany(Decision, { foreignKey: 'userId', onDelete: 'CASCADE' });
Decision.belongsTo(User, { foreignKey: 'userId' });

Decision.hasMany(Criterion, { foreignKey: 'decisionId', onDelete: 'CASCADE' });
Criterion.belongsTo(Decision, { foreignKey: 'decisionId' });

Criterion.belongsTo(Criterion, { as: 'parent', foreignKey: 'parentId' });
Criterion.hasMany(Criterion, { as: 'children', foreignKey: 'parentId', onDelete: 'CASCADE' });

Decision.hasMany(Alternative, { foreignKey: 'decisionId', onDelete: 'CASCADE' });
Alternative.belongsTo(Decision, { foreignKey: 'decisionId' });

Criterion.hasMany(Evaluation, { foreignKey: 'criterionId', onDelete: 'CASCADE' });
Evaluation.belongsTo(Criterion, { foreignKey: 'criterionId' });

Alternative.hasMany(Evaluation, { foreignKey: 'alternativeId', onDelete: 'CASCADE' });
Evaluation.belongsTo(Alternative, { foreignKey: 'alternativeId' });

Decision.hasMany(PairwiseComparison, { foreignKey: 'decisionId', onDelete: 'CASCADE' });
PairwiseComparison.belongsTo(Decision, { foreignKey: 'decisionId' });
PairwiseComparison.belongsTo(Criterion, { foreignKey: 'criterionId', onDelete: 'CASCADE' });

module.exports = {
  sequelize,
  User,
  Decision,
  Criterion,
  Alternative,
  Evaluation,
  PairwiseComparison,
};
