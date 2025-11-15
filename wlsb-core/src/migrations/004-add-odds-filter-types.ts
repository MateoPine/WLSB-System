import { QueryInterface, DataTypes } from 'sequelize';

/**
 * Migration to add odds filter types to event_filters table
 * 
 * Adds two new filter types:
 * - odds_max_value: Maximum allowed value for individual odds (default 6)
 * - odds_max_multiplication: Maximum allowed multiplication of all odds (default 20)
 */

export async function up(queryInterface: QueryInterface): Promise<void> {
  console.log('Running migration: 004-add-odds-filter-types');

  // MySQL doesn't support ALTER ENUM directly, need to recreate the column
  // First, add a temporary column
  await queryInterface.addColumn('event_filters', 'filter_type_temp', {
    type: DataTypes.ENUM('league', 'sport', 'country', 'odds_max_value', 'odds_max_multiplication'),
    allowNull: true
  });

  // Copy data to temporary column
  await queryInterface.sequelize.query(`
    UPDATE event_filters 
    SET filter_type_temp = filter_type
  `);

  // Remove old column
  await queryInterface.removeColumn('event_filters', 'filter_type');

  // Rename temporary column to original name
  await queryInterface.renameColumn('event_filters', 'filter_type_temp', 'filter_type');

  // Set NOT NULL constraint
  await queryInterface.changeColumn('event_filters', 'filter_type', {
    type: DataTypes.ENUM('league', 'sport', 'country', 'odds_max_value', 'odds_max_multiplication'),
    allowNull: false
  });

  // Insert default odds filter configurations
  await queryInterface.bulkInsert('event_filters', [
    {
      filter_type: 'odds_max_value',
      filter_value: '6',
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    },
    {
      filter_type: 'odds_max_multiplication',
      filter_value: '20',
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    }
  ]);

  console.log('✅ Migration 004 completed: Added odds filter types');
}

export async function down(queryInterface: QueryInterface): Promise<void> {
  console.log('Rolling back migration: 004-add-odds-filter-types');

  // Delete odds filter configurations
  await queryInterface.bulkDelete('event_filters', {
    filter_type: ['odds_max_value', 'odds_max_multiplication']
  });

  // Revert ENUM to original values
  await queryInterface.addColumn('event_filters', 'filter_type_temp', {
    type: DataTypes.ENUM('league', 'sport', 'country'),
    allowNull: true
  });

  await queryInterface.sequelize.query(`
    UPDATE event_filters 
    SET filter_type_temp = filter_type
  `);

  await queryInterface.removeColumn('event_filters', 'filter_type');
  await queryInterface.renameColumn('event_filters', 'filter_type_temp', 'filter_type');

  await queryInterface.changeColumn('event_filters', 'filter_type', {
    type: DataTypes.ENUM('league', 'sport', 'country'),
    allowNull: false
  });

  console.log('✅ Migration 004 rollback completed');
}
