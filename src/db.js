const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
const isProduction = process.env.NODE_ENV === 'production';

const pool = new Pool({
  connectionString,
  ssl: connectionString && (connectionString.includes('railway') || connectionString.includes('rlwy') || isProduction) && !connectionString.includes('.railway.internal')
    ? { rejectUnauthorized: false }
    : false
});

async function query(text, params) {
  return pool.query(text, params);
}

async function runMigrations() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      auth_provider TEXT NOT NULL DEFAULT 'local',
      provider_subject TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS course_enrollments (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_slug TEXT NOT NULL,
      enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, course_slug)
    );

    CREATE TABLE IF NOT EXISTS lesson_progress (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_slug TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_progress',
      completed_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, course_slug, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS lab_sessions (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_slug TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      runner_type TEXT NOT NULL,
      state_json JSONB NOT NULL,
      command_history_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, course_slug, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS lab_checkpoint_completions (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_slug TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      checkpoint_id TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0,
      evidence_command TEXT,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, course_slug, lesson_id, checkpoint_id)
    );

    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_slug TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      score INTEGER NOT NULL,
      max_score INTEGER NOT NULL,
      answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS lti_deployments (
      id SERIAL PRIMARY KEY,
      issuer TEXT NOT NULL,
      client_id TEXT NOT NULL,
      deployment_id TEXT NOT NULL,
      platform_name TEXT NOT NULL DEFAULT 'Moodle',
      auth_login_url TEXT,
      auth_token_url TEXT,
      jwks_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (issuer, client_id, deployment_id)
    );
  `);
}

async function seedDemoData() {
  const { rows } = await query('SELECT COUNT(*)::int AS count FROM users');
  if (rows[0].count > 0) return;

  const demoStudents = [
    {
      email: 'maya.patel@student.demo.edu',
      fullName: 'Maya Patel (Demo)',
      provider: 'microsoft',
      hoursAgo: 2,
      courses: ['cyb-400', 'bash-101'],
      completedLessons: [
        ['cyb-400', 'w01-architecture'],
        ['cyb-400', 'w01-reconciliation'],
        ['cyb-400', 'w01-lab-kubectl'],
        ['cyb-400', 'w01-quiz'],
        ['bash-101', 'bash-m1-keynote']
      ],
      checkpoints: [
        ['cyb-400', 'w01-lab-kubectl', 'k8s-list-nodes', 4, 'kubectl get nodes -o wide'],
        ['cyb-400', 'w01-lab-kubectl', 'k8s-describe-node', 4, 'kubectl describe node worker-01'],
        ['cyb-400', 'w01-lab-kubectl', 'k8s-inspect-pods', 4, 'kubectl get pods -A'],
        ['cyb-400', 'w01-lab-kubectl', 'k8s-scale-deploy', 4, 'kubectl scale deploy web-gateway --replicas=3'],
        ['cyb-400', 'w01-lab-kubectl', 'k8s-self-heal', 4, 'kubectl delete pod web-gateway-7d8f9c6b4-k9m2p']
      ],
      quizzes: [
        ['cyb-400', 'w01-quiz', 10, 10]
      ]
    },
    {
      email: 'jordan.brooks@student.demo.edu',
      fullName: 'Jordan Brooks (Demo)',
      provider: 'github',
      hoursAgo: 6,
      courses: ['cyb-400'],
      completedLessons: [
        ['cyb-400', 'w01-architecture'],
        ['cyb-400', 'w01-reconciliation']
      ],
      checkpoints: [
        ['cyb-400', 'w01-lab-kubectl', 'k8s-list-nodes', 4, 'kubectl get nodes'],
        ['cyb-400', 'w01-lab-kubectl', 'k8s-describe-node', 4, 'kubectl describe node worker-02'],
        ['cyb-400', 'w01-lab-kubectl', 'k8s-inspect-pods', 4, 'kubectl get pods -A']
      ],
      quizzes: [
        ['cyb-400', 'w01-quiz', 7, 10]
      ]
    },
    {
      email: 'devon.chen@student.demo.edu',
      fullName: 'Devon Chen (Demo)',
      provider: 'local',
      hoursAgo: 18,
      courses: ['cyb-400', 'powershell-101'],
      completedLessons: [
        ['cyb-400', 'w01-architecture'],
        ['powershell-101', 'pwsh-m1-blueprint']
      ],
      checkpoints: [
        ['cyb-400', 'w01-lab-kubectl', 'k8s-list-nodes', 4, 'kubectl get nodes'],
        ['powershell-101', 'pwsh-m1-lab', 'pwsh-get-process', 5, 'Get-Process'],
        ['powershell-101', 'pwsh-m1-lab', 'pwsh-filter-service', 5, 'Get-Service | Where-Object Status -eq Running']
      ],
      quizzes: []
    }
  ];

  for (const s of demoStudents) {
    const res = await query(
      `INSERT INTO users (email, full_name, role, auth_provider, last_active_at)
       VALUES ($1, $2, 'student', $3, NOW() - ($4 || ' hours')::interval)
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [s.email, s.fullName, s.provider, String(s.hoursAgo)]
    );
    if (!res.rows[0]) continue;
    const uid = res.rows[0].id;
    for (const slug of s.courses) {
      await query('INSERT INTO course_enrollments (user_id, course_slug) VALUES ($1, $2) ON CONFLICT DO NOTHING', [uid, slug]);
    }
    for (const [slug, lid] of s.completedLessons) {
      await query(
        `INSERT INTO lesson_progress (user_id, course_slug, lesson_id, status, completed_at)
         VALUES ($1, $2, $3, 'completed', NOW()) ON CONFLICT DO NOTHING`,
        [uid, slug, lid]
      );
    }
    for (const [slug, lid, cid, pts, cmd] of s.checkpoints) {
      await query(
        `INSERT INTO lab_checkpoint_completions (user_id, course_slug, lesson_id, checkpoint_id, points, evidence_command)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [uid, slug, lid, cid, pts, cmd]
      );
    }
    for (const [slug, lid, score, maxScore] of s.quizzes) {
      await query(
        `INSERT INTO quiz_attempts (user_id, course_slug, lesson_id, score, max_score, answers_json)
         VALUES ($1, $2, $3, $4, $5, '{}'::jsonb)`,
        [uid, slug, lid, score, maxScore]
      );
    }
  }
}

module.exports = { pool, query, runMigrations, seedDemoData };
