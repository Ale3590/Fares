// backend/src/controllers/config/db.js
const { Pool } = require('pg');
require('dotenv').config();

let pool;

if (process.env.DATABASE_URL) {
  // 🔹 Conexión para Render/Producción (usa Neon)
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }, // importante para Neon
  });
  console.log('🌐 Usando conexión DATABASE_URL (Render/Neon)');
} else {
  // 🔹 Conexión local
  pool = new Pool({
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'BD_ERP',
    password: process.env.DB_PASSWORD || 'Admin',
    port: Number(process.env.DB_PORT) || 5432,
  });
  console.log('💻 Usando conexión local (Postgres local)');
}

// Prueba de conexión
(async () => {
  try {
    const client = await pool.connect();
    console.log('✅ Conexión inicial a DB exitosa');
    client.release();
  } catch (err) {
    console.error('❌ Error inicial conexión DB:', err.message);
  }
})();

module.exports = pool;
