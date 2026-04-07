const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// TiDB connection pool
let pool;

function getPool() {
  if (!pool) {
    const connStr = process.env.TIDB_CONNECTION_STRING;
    if (!connStr) {
      console.warn('TIDB_CONNECTION_STRING not set, running without database');
      return null;
    }
    pool = mysql.createPool({
      uri: connStr,
      ssl: { rejectUnauthorized: true },
      waitForConnections: true,
      connectionLimit: 5,
    });
  }
  return pool;
}

// Initialize schema
async function initSchema() {
  const p = getPool();
  if (!p) return;
  try {
    await p.execute(`CREATE TABLE IF NOT EXISTS leads (
      id INT AUTO_INCREMENT PRIMARY KEY,
      company_name VARCHAR(255) NOT NULL,
      industry VARCHAR(128),
      website VARCHAR(512),
      location VARCHAR(255),
      description TEXT,
      contact_email VARCHAR(255),
      contact_name VARCHAR(255),
      score INT DEFAULT 0,
      status VARCHAR(32) DEFAULT 'discovered',
      intel TEXT,
      outreach_draft TEXT,
      source VARCHAR(255),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`);
    await p.execute(`CREATE TABLE IF NOT EXISTS activity_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      action_type VARCHAR(32) NOT NULL,
      message TEXT NOT NULL,
      lead_id INT,
      metadata JSON,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    await p.execute(`CREATE TABLE IF NOT EXISTS insights (
      id INT AUTO_INCREMENT PRIMARY KEY,
      industry VARCHAR(128),
      keyword VARCHAR(255),
      summary TEXT,
      source_url VARCHAR(512),
      relevance_score INT DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
    console.log('Schema initialized');
  } catch (err) {
    console.error('Schema init error:', err.message);
  }
}

// API Routes

// Get all leads
app.get('/api/leads', async (req, res) => {
  const p = getPool();
  if (!p) return res.json([]);
  try {
    const [rows] = await p.execute('SELECT * FROM leads ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create a lead
app.post('/api/leads', async (req, res) => {
  const p = getPool();
  if (!p) return res.status(503).json({ error: 'No database' });
  const { company_name, industry, website, location, description, contact_email, contact_name, score, status, intel, source } = req.body;
  try {
    const [result] = await p.execute(
      'INSERT INTO leads (company_name, industry, website, location, description, contact_email, contact_name, score, status, intel, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [company_name, industry, website, location, description, contact_email, contact_name, score || 0, status || 'discovered', intel, source]
    );
    res.json({ id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update a lead
app.patch('/api/leads/:id', async (req, res) => {
  const p = getPool();
  if (!p) return res.status(503).json({ error: 'No database' });
  const fields = req.body;
  const sets = Object.keys(fields).map(k => `${k} = ?`).join(', ');
  const values = Object.values(fields);
  try {
    await p.execute(`UPDATE leads SET ${sets} WHERE id = ?`, [...values, req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get pipeline stats
app.get('/api/pipeline', async (req, res) => {
  const p = getPool();
  if (!p) return res.json([]);
  try {
    const [rows] = await p.execute('SELECT status, COUNT(*) as count, AVG(score) as avg_score FROM leads GROUP BY status');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get activity log
app.get('/api/activity', async (req, res) => {
  const p = getPool();
  if (!p) return res.json([]);
  try {
    const [rows] = await p.execute('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 50');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create activity log entry
app.post('/api/activity', async (req, res) => {
  const p = getPool();
  if (!p) return res.status(503).json({ error: 'No database' });
  const { action_type, message, lead_id, metadata } = req.body;
  try {
    const [result] = await p.execute(
      'INSERT INTO activity_log (action_type, message, lead_id, metadata) VALUES (?, ?, ?, ?)',
      [action_type, message, lead_id || null, metadata ? JSON.stringify(metadata) : null]
    );
    res.json({ id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get insights
app.get('/api/insights', async (req, res) => {
  const p = getPool();
  if (!p) return res.json([]);
  try {
    const [rows] = await p.execute('SELECT * FROM insights ORDER BY relevance_score DESC LIMIT 20');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get dashboard stats
app.get('/api/stats', async (req, res) => {
  const p = getPool();
  if (!p) return res.json({ total_leads: 0, qualified: 0, outreach_sent: 0, closed: 0 });
  try {
    const [total] = await p.execute('SELECT COUNT(*) as c FROM leads');
    const [qualified] = await p.execute("SELECT COUNT(*) as c FROM leads WHERE status IN ('qualified', 'outreach_sent', 'interested', 'negotiation', 'closed_won')");
    const [outreach] = await p.execute("SELECT COUNT(*) as c FROM leads WHERE status IN ('outreach_sent', 'interested', 'negotiation', 'closed_won')");
    const [closed] = await p.execute("SELECT COUNT(*) as c FROM leads WHERE status = 'closed_won'");
    res.json({
      total_leads: total[0].c,
      qualified: qualified[0].c,
      outreach_sent: outreach[0].c,
      closed: closed[0].c,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'salesforge-ai' });
});

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`SalesForge AI dashboard running on port ${PORT}`);
  initSchema();
});
