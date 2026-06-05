const mysql = require('mysql2/promise');

// ==========================================
// DEBUG: Tampilkan environment variables
// =========================================
console.log('=== DATABASE DEBUG ===');
console.log('DATABASE_URL:', process.env.DATABASE_URL ? '✅ ADA (value: ' + process.env.DATABASE_URL.substring(0, 40) + '...)' : '❌ TIDAK ADA');
console.log('MYSQL_URL:', process.env.MYSQL_URL ? '✅ ADA' : '❌ TIDAK ADA');
console.log('MYSQL_HOST:', process.env.MYSQL_HOST || '❌ TIDAK ADA');
console.log('MYSQL_USER:', process.env.MYSQL_USER || '❌ TIDAK ADA');
console.log('PORT:', process.env.PORT || '❌ TIDAK ADA');
console.log('========================');

// ==========================================
// KONFIGURASI DATABASE
// ==========================================
// Prioritas:
// 1. DATABASE_URL (langsung dari Railway / env)
// 2. MYSQL_URL (alternatif)
// 3. MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE (env var individual)
// 4. localhost fallback (development)

const DB_NAME = process.env.MYSQL_DATABASE || 'db_spmb_sulsel';

let pool;

function getDatabaseConfig() {
  // Coba DATABASE_URL (Railway standard)
  const databaseUrl = process.env.DATABASE_URL || process.env.MYSQL_URL;
  if (databaseUrl) {
    console.log('Menggunakan DATABASE_URL untuk koneksi MySQL.');
    return { uri: databaseUrl };
  }

  // Coba env var individual
  const host = process.env.MYSQL_HOST;
  const user = process.env.MYSQL_USER;
  const password = process.env.MYSQL_PASSWORD;
  if (host && user) {
    console.log(`Menggunakan env var individual: ${host}`);
    return {
      host,
      user,
      password: password || '',
      database: DB_NAME,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    };
  }

  // Fallback localhost untuk development
  console.log('Menggunakan konfigurasi localhost (development).');
  return {
    host: 'localhost',
    user: 'root',
    password: '',
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  };
}

async function createDatabaseIfNeeded() {
  const databaseUrl = process.env.DATABASE_URL || process.env.MYSQL_URL;
  if (databaseUrl) {
    // URL-based: database sudah harus ada (managed service)
    return;
  }

  // Localhost: buat database jika belum ada
  const host = process.env.MYSQL_HOST || 'localhost';
  const user = process.env.MYSQL_USER || 'root';
  const password = process.env.MYSQL_PASSWORD || '';

  const tempConn = await mysql.createConnection({ host, user, password });
  await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``);
  await tempConn.end();
  console.log(`Database \`${DB_NAME}\` sudah siap.`);
}

async function initDB() {
  try {
    // Buat database dulu jika perlu (khusus development)
    await createDatabaseIfNeeded();

    // Buat connection pool
    const config = getDatabaseConfig();
    if (config.uri) {
      pool = mysql.createPool(config.uri);
    } else {
      pool = mysql.createPool(config);
    }

    // Test koneksi
    const connection = await pool.getConnection();
    console.log(`Terhubung ke MySQL database: ${DB_NAME}`);
    connection.release();

    // 1. Buat tabel admin
    await pool.query(`
      CREATE TABLE IF NOT EXISTS admin (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(255) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL
      )
    `);

    // 2. Masukkan admin default jika tabel admin kosong
    const [adminRows] = await pool.query(`SELECT * FROM admin WHERE username = 'admin'`);
    if (adminRows.length === 0) {
      await pool.query(`INSERT INTO admin (username, password) VALUES ('admin', 'admin123')`);
      console.log('Admin default berhasil dibuat (admin / admin123).');
    }

    // 3. Buat tabel pengaduan
    await pool.query(`
      CREATE TABLE IF NOT EXISTS complaints (
        id INT AUTO_INCREMENT PRIMARY KEY,
        ticketNumber VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(255),
        email VARCHAR(255),
        phone VARCHAR(50),
        nisn VARCHAR(50),
        ppdbPath VARCHAR(100),
        district VARCHAR(100),
        targetSchool VARCHAR(255),
        category VARCHAR(100),
        urgency VARCHAR(50),
        description TEXT,
        isAnonymous TINYINT(1),
        photoBase64 MEDIUMTEXT,
        photoName VARCHAR(255),
        status VARCHAR(50),
        response TEXT,
        createdAt DATETIME,
        updatedAt DATETIME
      )
    `);

    // 4. Buat tabel timelines
    await pool.query(`
      CREATE TABLE IF NOT EXISTS timelines (
        id INT AUTO_INCREMENT PRIMARY KEY,
        ticketNumber VARCHAR(50),
        date DATETIME,
        status VARCHAR(50),
        note TEXT
      )
    `);

    console.log("Struktur database MySQL berhasil disiapkan.");

  } catch (error) {
    console.error("Gagal inisialisasi database MySQL:", error.message);
    // Di Railway, pool tetap dibuat walau init gagal — koneksi akan dicoba ulang
  }
}

// Jalankan inisialisasi
initDB();

module.exports = {
  query: async (sql, params) => {
    if (!pool) throw new Error("Database pool belum siap.");
    return await pool.query(sql, params);
  },
  execute: async (sql, params) => {
    if (!pool) throw new Error("Database pool belum siap.");
    return await pool.execute(sql, params);
  }
};
