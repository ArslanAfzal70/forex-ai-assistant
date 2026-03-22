const { Pool } = require('pg');
const env = require('./env');

const pool = new Pool({
  connectionString: env.databaseUrl,
});

const query = (text, params = []) => pool.query(text, params);

const withTransaction = async (handler) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await handler(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const isHealthy = async () => {
  await query('SELECT 1');
  return true;
};

module.exports = {
  pool,
  query,
  withTransaction,
  isHealthy,
};
