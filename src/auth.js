const crypto = require('crypto');
const express = require('express');
const db = require('./db');

const COOKIE_NAME = 'cyber_lms_session';
const SESSION_DAYS = 14;

function getAppUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}`;
}

function getInstructorAccessCode() {
  return process.env.INSTRUCTOR_ACCESS_CODE || 'cyber-faculty-2026';
}

function getProviderStatus(baseUrl) {
  return {
    microsoft: {
      name: 'Microsoft Entra ID (School SSO)',
      configured: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
      loginPath: '/auth/microsoft',
      callbackUrl: `${baseUrl}/auth/microsoft/callback`,
      requiredEnv: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_TENANT_ID']
    },
    github: {
      name: 'GitHub',
      configured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
      loginPath: '/auth/github',
      callbackUrl: `${baseUrl}/auth/github/callback`,
      requiredEnv: ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET']
    },
    google: {
      name: 'Google',
      configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      loginPath: '/auth/google',
      callbackUrl: `${baseUrl}/auth/google/callback`,
      requiredEnv: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']
    }
  };
}

async function createSession(userId, res) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.query('INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)', [token, userId, expiresAt]);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    expires: expiresAt,
    path: '/'
  });
  return token;
}

async function upsertUser({ email, fullName, role = 'student', provider = 'local', subject = null }) {
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanName = String(fullName).trim();
  const existing = await db.query('SELECT * FROM users WHERE email = $1', [cleanEmail]);
  if (existing.rows[0]) {
    const nextRole = role === 'instructor' ? 'instructor' : existing.rows[0].role;
    const updated = await db.query(
      `UPDATE users SET full_name = $1, role = $2, auth_provider = $3, provider_subject = COALESCE($4, provider_subject), last_active_at = NOW()
       WHERE id = $5 RETURNING *`,
      [cleanName || existing.rows[0].full_name, nextRole, provider, subject, existing.rows[0].id]
    );
    return updated.rows[0];
  }
  const inserted = await db.query(
    `INSERT INTO users (email, full_name, role, auth_provider, provider_subject)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [cleanEmail, cleanName, role, provider, subject]
  );
  return inserted.rows[0];
}

async function attachUser(req, _res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) { req.user = null; return next(); }
    const { rows } = await db.query(
      `SELECT u.id, u.email, u.full_name, u.role, u.auth_provider, u.last_active_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token = $1 AND s.expires_at > NOW()`,
      [token]
    );
    req.user = rows[0] || null;
    if (req.user) {
      db.query('UPDATE users SET last_active_at = NOW() WHERE id = $1', [req.user.id]).catch(() => {});
    }
    next();
  } catch (err) {
    next(err);
  }
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  next();
}

function requireInstructor(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.role !== 'instructor') return res.status(403).json({ error: 'Instructor role required' });
  next();
}

function buildAuthRouter() {
  const router = express.Router();

  router.get('/me', (req, res) => {
    const baseUrl = getAppUrl(req);
    res.json({
      user: req.user || null,
      providers: getProviderStatus(baseUrl)
    });
  });

  router.post('/local', async (req, res, next) => {
    try {
      const { fullName, email, asInstructor, accessCode } = req.body || {};
      if (!fullName || !email || !String(email).includes('@')) {
        return res.status(400).json({ error: 'Please enter both your full name and a valid email address.' });
      }
      let role = 'student';
      if (asInstructor) {
        if (String(accessCode || '').trim() !== getInstructorAccessCode()) {
          return res.status(403).json({ error: 'Invalid Instructor Access Code.' });
        }
        role = 'instructor';
      }
      const user = await upsertUser({ email, fullName, role, provider: 'local' });
      await db.query('INSERT INTO course_enrollments (user_id, course_slug) VALUES ($1, $2) ON CONFLICT DO NOTHING', [user.id, 'cyb-400']);
      await createSession(user.id, res);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      const token = req.cookies?.[COOKIE_NAME];
      if (token) await db.query('DELETE FROM sessions WHERE token = $1', [token]);
      res.clearCookie(COOKIE_NAME, { path: '/' });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  function setStateCookie(res) {
    const state = crypto.randomBytes(16).toString('hex');
    res.cookie('oauth_state', state, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 * 1000, path: '/' });
    return state;
  }

  function verifyState(req, res) {
    const expected = req.cookies?.oauth_state;
    res.clearCookie('oauth_state', { path: '/' });
    return expected && req.query.state === expected;
  }

  function unconfiguredHtml(providerName, envList) {
    return `<!doctype html><html><body style="font-family:system-ui;max-width:600px;margin:60px auto;padding:20px;background:#0f172a;color:#e2e8f0">
      <h2>${providerName} Sign-In Not Yet Activated</h2>
      <p>This OAuth route is ready. Add these Railway environment variables to enable it:</p>
      <pre style="background:#1e293b;padding:12px;border-radius:8px">${envList.join('\n')}</pre>
      <p><a href="/" style="color:#38bdf8">Return to Cyber LMS</a> (Quick Access sign-in is active now)</p>
    </body></html>`;
  }

  // --- Microsoft Entra ID ---
  router.get('/microsoft', (req, res) => {
    const clientId = process.env.MICROSOFT_CLIENT_ID;
    const secret = process.env.MICROSOFT_CLIENT_SECRET;
    if (!clientId || !secret) {
      return res.status(501).send(unconfiguredHtml('Microsoft Entra ID', ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_TENANT_ID']));
    }
    const tenant = process.env.MICROSOFT_TENANT_ID || 'common';
    const state = setStateCookie(res);
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: `${getAppUrl(req)}/auth/microsoft/callback`,
      response_mode: 'query',
      scope: 'openid profile email User.Read',
      state
    });
    res.redirect(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize?${params}`);
  });

  router.get('/microsoft/callback', async (req, res, next) => {
    try {
      if (!verifyState(req, res)) return res.status(400).send('Invalid OAuth state');
      const tenant = process.env.MICROSOFT_TENANT_ID || 'common';
      const tokenRes = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.MICROSOFT_CLIENT_ID,
          client_secret: process.env.MICROSOFT_CLIENT_SECRET,
          code: String(req.query.code || ''),
          redirect_uri: `${getAppUrl(req)}/auth/microsoft/callback`,
          grant_type: 'authorization_code'
        })
      });
      const tokenData = await tokenRes.json();
      if (!tokenData.access_token) return res.status(400).send('Microsoft token exchange failed');
      const meRes = await fetch('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      });
      const me = await meRes.json();
      const email = me.mail || me.userPrincipalName;
      const user = await upsertUser({ email, fullName: me.displayName || email, provider: 'microsoft', subject: me.id });
      await createSession(user.id, res);
      res.redirect('/');
    } catch (err) {
      next(err);
    }
  });

  // --- GitHub ---
  router.get('/github', (req, res) => {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const secret = process.env.GITHUB_CLIENT_SECRET;
    if (!clientId || !secret) {
      return res.status(501).send(unconfiguredHtml('GitHub', ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET']));
    }
    const state = setStateCookie(res);
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: `${getAppUrl(req)}/auth/github/callback`,
      scope: 'read:user user:email',
      state
    });
    res.redirect(`https://github.com/login/oauth/authorize?${params}`);
  });

  router.get('/github/callback', async (req, res, next) => {
    try {
      if (!verifyState(req, res)) return res.status(400).send('Invalid OAuth state');
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID,
          client_secret: process.env.GITHUB_CLIENT_SECRET,
          code: String(req.query.code || '')
        })
      });
      const tokenData = await tokenRes.json();
      if (!tokenData.access_token) return res.status(400).send('GitHub token exchange failed');
      const ghHeaders = { Authorization: `Bearer ${tokenData.access_token}`, 'User-Agent': 'cyber-lms' };
      const profile = await (await fetch('https://api.github.com/user', { headers: ghHeaders })).json();
      let email = profile.email;
      if (!email) {
        const emails = await (await fetch('https://api.github.com/user/emails', { headers: ghHeaders })).json();
        const primary = Array.isArray(emails) ? emails.find(e => e.primary) || emails[0] : null;
        email = primary ? primary.email : `${profile.login}@users.noreply.github.com`;
      }
      const user = await upsertUser({ email, fullName: profile.name || profile.login, provider: 'github', subject: String(profile.id) });
      await createSession(user.id, res);
      res.redirect('/');
    } catch (err) {
      next(err);
    }
  });

  // --- Google ---
  router.get('/google', (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const secret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !secret) {
      return res.status(501).send(unconfiguredHtml('Google', ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']));
    }
    const state = setStateCookie(res);
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: `${getAppUrl(req)}/auth/google/callback`,
      response_type: 'code',
      scope: 'openid email profile',
      state
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  });

  router.get('/google/callback', async (req, res, next) => {
    try {
      if (!verifyState(req, res)) return res.status(400).send('Invalid OAuth state');
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID,
          client_secret: process.env.GOOGLE_CLIENT_SECRET,
          code: String(req.query.code || ''),
          redirect_uri: `${getAppUrl(req)}/auth/google/callback`,
          grant_type: 'authorization_code'
        })
      });
      const tokenData = await tokenRes.json();
      if (!tokenData.access_token) return res.status(400).send('Google token exchange failed');
      const profile = await (await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      })).json();
      const user = await upsertUser({ email: profile.email, fullName: profile.name || profile.email, provider: 'google', subject: profile.sub });
      await createSession(user.id, res);
      res.redirect('/');
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = {
  attachUser,
  requireAuth,
  requireInstructor,
  buildAuthRouter,
  getProviderStatus,
  getAppUrl
};
