import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('users', (table) => {
    table.increments('id');
    table.string('name', 120).notNullable();
    table.string('email', 255).notNullable().unique();
    table.string('password_hash', 255).notNullable();
    table.boolean('is_demo').notNullable().defaultTo(false);
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('installations', (table) => {
    table.increments('id');
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .unique()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('name', 120).notNullable();
    table.decimal('latitude', 9, 6).notNullable();
    table.decimal('longitude', 9, 6).notNullable();
    table.decimal('capacity_kwp', 7, 3).notNullable();
    table.decimal('performance_ratio', 4, 3).notNullable().defaultTo(0.75);
    table.decimal('emission_factor', 5, 3).notNullable().defaultTo(0.87);
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('consumptions', (table) => {
    table.increments('id');
    table
      .integer('installation_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('installations')
      .onDelete('CASCADE');
    table.date('date').notNullable();
    table.decimal('kwh', 10, 3).notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['installation_id', 'date'], {
      indexName: 'uq_consumptions_installation_date',
    });
  });

  await knex.schema.createTable('weather_daily', (table) => {
    table.increments('id');
    table
      .integer('installation_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('installations')
      .onDelete('CASCADE');
    table.date('date').notNullable();
    table.decimal('ghi', 8, 4).nullable();
    table.decimal('temp_c', 6, 2).nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['installation_id', 'date'], {
      indexName: 'uq_weather_installation_date',
    });
  });

  await knex.schema.createTable('forecast_models', (table) => {
    table.increments('id');
    table
      .integer('installation_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('installations')
      .onDelete('CASCADE');
    table.json('coefficients').notNullable();
    table.decimal('mae_model', 10, 6).notNullable();
    table.decimal('mae_baseline', 10, 6).notNullable();
    table.string('method', 32).notNullable();
    table.integer('train_rows').unsigned().notNullable();
    table.integer('train_ms').unsigned().notNullable();
    table.date('trained_until').notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.index(['installation_id', 'created_at'], 'idx_forecast_models_inst_created');
  });

  await knex.schema.createTable('forecasts', (table) => {
    table.increments('id');
    table
      .integer('installation_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('installations')
      .onDelete('CASCADE');
    table.date('target_date').notNullable();
    table.decimal('ghi', 8, 4).notNullable();
    table.decimal('kwh', 10, 3).notNullable();
    table.string('method', 32).notNullable();
    table.integer('latency_ms').unsigned().notNullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['installation_id', 'target_date'], {
      indexName: 'uq_forecasts_installation_target_date',
    });
  });

  await knex.schema.createTable('ai_cache', (table) => {
    table.increments('id');
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('hash', 64).notNullable();
    table.json('response').notNullable();
    table.integer('tokens').unsigned().notNullable().defaultTo(0);
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['user_id', 'hash'], {
      indexName: 'uq_ai_cache_user_hash',
    });
  });

  await knex.schema.createTable('ai_usage', (table) => {
    table.increments('id');
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.date('date').notNullable();
    table.integer('request_count').unsigned().notNullable().defaultTo(0);
    table.integer('cache_hits').unsigned().notNullable().defaultTo(0);
    table.integer('total_tokens').unsigned().notNullable().defaultTo(0);
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    table.unique(['user_id', 'date'], {
      indexName: 'uq_ai_usage_user_date',
    });
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('ai_usage');
  await knex.schema.dropTableIfExists('ai_cache');
  await knex.schema.dropTableIfExists('forecasts');
  await knex.schema.dropTableIfExists('forecast_models');
  await knex.schema.dropTableIfExists('weather_daily');
  await knex.schema.dropTableIfExists('consumptions');
  await knex.schema.dropTableIfExists('installations');
  await knex.schema.dropTableIfExists('users');
}
