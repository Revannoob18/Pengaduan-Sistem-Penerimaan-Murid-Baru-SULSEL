const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const db = require('./db');
const path = require('path');
const jwt = require('jsonwebtoken');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE']
  }
});

const SECRET_KEY = process.env.JWT_SECRET || 'super_secret_spmb_key_2026';

app.use(cors({
  origin: process.env.CORS_ORIGIN || '*'
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, '')));

// ==========================================
// MIDDLEWARE KEAMANAN JWT
// ==========================================
function authenticateJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    jwt.verify(token, SECRET_KEY, (err, user) => {
      if (err) return res.status(403).json({ error: "Sesi admin berakhir atau token tidak valid." });
      req.user = user;
      next();
    });
  } else {
    res.status(401).json({ error: "Akses ditolak. Token autentikasi tidak ditemukan." });
  }
}

// ==========================================
// ENDPOINT ADMIN (DIPROTEKSI JWT)
// ==========================================

// 1. Get ALL complaints (HANYA UNTUK ADMIN)
app.get('/api/admin/complaints', authenticateJWT, async (req, res) => {
  try {
    const [rows] = await db.query(`SELECT * FROM complaints ORDER BY createdAt DESC`);
    if (rows.length === 0) return res.json([]);
    for (let row of rows) {
      const [timelines] = await db.query(`SELECT * FROM timelines WHERE ticketNumber = ? ORDER BY date ASC`, [row.ticketNumber]);
      row.timeline = timelines || [];
      row.isAnonymous = row.isAnonymous === 1; 
    }
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Update complaint status (HANYA UNTUK ADMIN)
app.patch('/api/admin/complaints/:ticket', authenticateJWT, async (req, res) => {
  try {
    const ticketNumber = req.params.ticket;
    const { status, response } = req.body;
    const updatedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const [result] = await db.execute(`UPDATE complaints SET status = ?, response = ?, updatedAt = ? WHERE ticketNumber = ?`, [status, response, updatedAt, ticketNumber]);
    if (result.affectedRows === 0) return res.status(404).json({ error: "Tiket tidak ditemukan" });

    const note = response || `Status diperbarui menjadi ${status}`;
    await db.execute(`INSERT INTO timelines (ticketNumber, date, status, note) VALUES (?, ?, ?, ?)`, [ticketNumber, updatedAt, status, note]);
    
    io.emit('status-updated', { ticketNumber, status, response });
    res.json({ success: true, ticketNumber, status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// ENDPOINT PUBLIK (PELAPOR)
// ==========================================

// 3. Track Single Complaint (PUBLIK) - Privasi Tinggi
app.get('/api/complaints/track/:query', async (req, res) => {
  try {
    const query = req.params.query; // Bisa berupa tiket atau NISN
    const [rows] = await db.query(`SELECT * FROM complaints WHERE ticketNumber = ? OR nisn = ? ORDER BY createdAt DESC LIMIT 1`, [query, query]);
    if (rows.length === 0) return res.status(404).json({ error: "Data pengaduan tidak ditemukan." });
    
    let row = rows[0];
    const [timelines] = await db.query(`SELECT * FROM timelines WHERE ticketNumber = ? ORDER BY date ASC`, [row.ticketNumber]);
    row.timeline = timelines || [];
    row.isAnonymous = row.isAnonymous === 1;
    
    res.json([row]); // Mengembalikan array agar kompatibel dengan filter existing
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Submit a new complaint (PUBLIK)
app.post('/api/complaints', async (req, res) => {
  try {
    const data = req.body;
    const ticketNumber = generateTicketNumber();
    const createdAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
    
    await db.execute(`
      INSERT INTO complaints (
        ticketNumber, name, email, phone, nisn, ppdbPath, district, targetSchool, category, urgency, description, isAnonymous, photoBase64, photoName, status, response, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      ticketNumber, data.name, data.email, data.phone, data.nisn, data.ppdbPath, data.district, data.targetSchool, data.category, data.urgency, data.description, data.isAnonymous ? 1 : 0, data.photoBase64 || null, data.photoName || null, 'Baru', '', createdAt, createdAt
    ]);

    await db.execute(`INSERT INTO timelines (ticketNumber, date, status, note) VALUES (?, ?, ?, ?)`, 
      [ticketNumber, createdAt, 'Baru', 'Pengaduan diterima sistem']
    );

    const responseData = { ...data, ticketNumber, status: 'Baru', createdAt, updatedAt: createdAt, isAnonymous: data.isAnonymous };
    io.emit('new-complaint', responseData); 
    res.json(responseData);
    
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// 5. Admin login (Generates JWT)
app.post('/api/admin/login', async (req, res) => {
  try {
    const { password } = req.body;
    const [rows] = await db.query(`SELECT * FROM admin WHERE username = 'admin'`);
    
    if (rows.length > 0 && rows[0].password === password) {
      const token = jwt.sign({ username: 'admin' }, SECRET_KEY, { expiresIn: '8h' });
      res.json({ success: true, token });
    } else {
      res.status(401).json({ success: false, message: "Password admin salah." });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Serve frontend fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

function generateTicketNumber() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, "0");
  return `TKT-${year}${month}${day}-${random}`;
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});
