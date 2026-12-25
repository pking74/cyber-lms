require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const db = require('./db');
const { attachUser, buildAuthRouter } = require('./auth');
const apiRouter = require('./routes/api');
const instructorRouter = require('./routes/instructor');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(attachUser);

app.get('/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(503).json({ status: 'degraded', error: err.message });
  }
});

app.use('/auth', buildAuthRouter());
app.use('/api', apiRouter);
app.use('/api/instructor', instructorRouter);

app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/instructor', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'instructor.html'));
});

app.use((err, _req, res, _next) => {
  console.error('[server error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  await db.runMigrations();
  await db.seedDemoData();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cyber LMS listening on port ${PORT}`);
  });
}

if (require.main === module) {
  start().catch(err => {
    console.error('Failed to start Cyber LMS:', err);
    process.exit(1);
  });
}

module.exports = { app, start };
