const express = require('express');
const db = require('../db');
const courses = require('../courses');
const { requireAuth } = require('../auth');
const { getLabRunner } = require('../labs/runner');

const router = express.Router();
const labRunner = getLabRunner();

router.get('/courses', (_req, res) => {
  const list = courses.loadCourses().map(c => ({
    slug: c.slug,
    code: c.code,
    title: c.title,
    subtitle: c.subtitle,
    description: c.description,
    lessonCount: courses.getAllLessons(c).length
  }));
  res.json({ courses: list });
});

router.get('/courses/:slug', async (req, res, next) => {
  try {
    const course = courses.getCourse(req.params.slug);
    if (!course) return res.status(404).json({ error: 'Course not found' });

    let progress = {};
    let checkpoints = {};
    let quizzes = {};

    if (req.user) {
      await db.query(
        'INSERT INTO course_enrollments (user_id, course_slug) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [req.user.id, course.slug]
      );
      const [progRes, cpRes, quizRes] = await Promise.all([
        db.query('SELECT lesson_id, status, completed_at FROM lesson_progress WHERE user_id = $1 AND course_slug = $2', [req.user.id, course.slug]),
        db.query('SELECT lesson_id, checkpoint_id, points, evidence_command, completed_at FROM lab_checkpoint_completions WHERE user_id = $1 AND course_slug = $2', [req.user.id, course.slug]),
        db.query('SELECT DISTINCT ON (lesson_id) lesson_id, score, max_score, submitted_at FROM quiz_attempts WHERE user_id = $1 AND course_slug = $2 ORDER BY lesson_id, score DESC, submitted_at DESC', [req.user.id, course.slug])
      ]);
      for (const r of progRes.rows) progress[r.lesson_id] = { status: r.status, completedAt: r.completed_at };
      for (const r of cpRes.rows) {
        if (!checkpoints[r.lesson_id]) checkpoints[r.lesson_id] = {};
        checkpoints[r.lesson_id][r.checkpoint_id] = { points: r.points, evidenceCommand: r.evidence_command, completedAt: r.completed_at };
      }
      for (const r of quizRes.rows) quizzes[r.lesson_id] = { score: r.score, maxScore: r.max_score, submittedAt: r.submitted_at };
    }

    res.json({ course, progress, checkpoints, quizzes });
  } catch (err) {
    next(err);
  }
});

router.post('/courses/:slug/lessons/:lessonId/progress', requireAuth, async (req, res, next) => {
  try {
    const found = courses.findLesson(req.params.slug, req.params.lessonId);
    if (!found) return res.status(404).json({ error: 'Lesson not found' });

    const status = req.body?.status === 'completed' ? 'completed' : 'in_progress';
    await db.query(
      `INSERT INTO lesson_progress (user_id, course_slug, lesson_id, status, completed_at, updated_at)
       VALUES ($1, $2, $3, $4, CASE WHEN $4 = 'completed' THEN NOW() ELSE NULL END, NOW())
       ON CONFLICT (user_id, course_slug, lesson_id)
       DO UPDATE SET status = CASE WHEN lesson_progress.status = 'completed' AND $4 = 'in_progress' THEN 'completed' ELSE $4 END,
                     completed_at = CASE WHEN $4 = 'completed' THEN COALESCE(lesson_progress.completed_at, NOW()) ELSE lesson_progress.completed_at END,
                     updated_at = NOW()`,
      [req.user.id, req.params.slug, req.params.lessonId, status]
    );
    res.json({ ok: true, status });
  } catch (err) {
    next(err);
  }
});

router.get('/labs/:slug/:lessonId/state', requireAuth, async (req, res, next) => {
  try {
    const found = courses.findLesson(req.params.slug, req.params.lessonId);
    if (!found || found.lesson.type !== 'lab') return res.status(404).json({ error: 'Lab lesson not found' });

    const runnerType = found.lesson.lab.runnerType;
    let sessionRow = (await db.query(
      'SELECT state_json, command_history_json FROM lab_sessions WHERE user_id = $1 AND course_slug = $2 AND lesson_id = $3',
      [req.user.id, req.params.slug, req.params.lessonId]
    )).rows[0];

    if (!sessionRow) {
      const initialState = await labRunner.initSession(runnerType);
      await db.query(
        `INSERT INTO lab_sessions (user_id, course_slug, lesson_id, runner_type, state_json, command_history_json)
         VALUES ($1, $2, $3, $4, $5::jsonb, '[]'::jsonb)`,
        [req.user.id, req.params.slug, req.params.lessonId, runnerType, JSON.stringify(initialState)]
      );
      sessionRow = { state_json: initialState, command_history_json: [] };
    }

    const cpRows = (await db.query(
      'SELECT checkpoint_id, points, evidence_command, completed_at FROM lab_checkpoint_completions WHERE user_id = $1 AND course_slug = $2 AND lesson_id = $3',
      [req.user.id, req.params.slug, req.params.lessonId]
    )).rows;

    const completedMap = {};
    for (const r of cpRows) completedMap[r.checkpoint_id] = r;

    res.json({
      history: sessionRow.command_history_json || [],
      checkpoints: completedMap
    });
  } catch (err) {
    next(err);
  }
});

router.post('/labs/:slug/:lessonId/exec', requireAuth, async (req, res, next) => {
  try {
    const found = courses.findLesson(req.params.slug, req.params.lessonId);
    if (!found || found.lesson.type !== 'lab') return res.status(404).json({ error: 'Lab lesson not found' });

    const command = String(req.body?.command || '').slice(0, 400);
    const runnerType = found.lesson.lab.runnerType;

    let row = (await db.query(
      'SELECT state_json, command_history_json FROM lab_sessions WHERE user_id = $1 AND course_slug = $2 AND lesson_id = $3',
      [req.user.id, req.params.slug, req.params.lessonId]
    )).rows[0];

    const state = row ? row.state_json : await labRunner.initSession(runnerType);
    const history = Array.isArray(row?.command_history_json) ? row.command_history_json : [];

    const result = await labRunner.execute(runnerType, state, command);
    const evals = await labRunner.evaluateCheckpoints(runnerType, result.state);

    const nextHistory = result.clear
      ? []
      : [...history, { command, output: result.output, isError: result.isError }].slice(-60);

    await db.query(
      `INSERT INTO lab_sessions (user_id, course_slug, lesson_id, runner_type, state_json, command_history_json, updated_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, NOW())
       ON CONFLICT (user_id, course_slug, lesson_id)
       DO UPDATE SET state_json = $5::jsonb, command_history_json = $6::jsonb, updated_at = NOW()`,
      [req.user.id, req.params.slug, req.params.lessonId, runnerType, JSON.stringify(result.state), JSON.stringify(nextHistory)]
    );

    const newlyPassed = [];
    for (const cp of found.lesson.lab.checkpoints || []) {
      const ev = evals[cp.id];
      if (ev && ev.passed) {
        const ins = await db.query(
          `INSERT INTO lab_checkpoint_completions (user_id, course_slug, lesson_id, checkpoint_id, points, evidence_command)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id, course_slug, lesson_id, checkpoint_id) DO NOTHING
           RETURNING checkpoint_id`,
          [req.user.id, req.params.slug, req.params.lessonId, cp.id, cp.points || 0, ev.evidence || command]
        );
        if (ins.rows[0]) newlyPassed.push(cp.id);
      }
    }

    const cpRows = (await db.query(
      'SELECT checkpoint_id, points, evidence_command, completed_at FROM lab_checkpoint_completions WHERE user_id = $1 AND course_slug = $2 AND lesson_id = $3',
      [req.user.id, req.params.slug, req.params.lessonId]
    )).rows;

    const completedMap = {};
    for (const r of cpRows) completedMap[r.checkpoint_id] = r;

    // Auto-mark lesson completed once all checkpoints pass, otherwise in_progress
    const totalCps = (found.lesson.lab.checkpoints || []).length;
    const lessonStatus = totalCps > 0 && cpRows.length >= totalCps ? 'completed' : 'in_progress';
    await db.query(
      `INSERT INTO lesson_progress (user_id, course_slug, lesson_id, status, completed_at, updated_at)
       VALUES ($1, $2, $3, $4, CASE WHEN $4 = 'completed' THEN NOW() ELSE NULL END, NOW())
       ON CONFLICT (user_id, course_slug, lesson_id)
       DO UPDATE SET status = CASE WHEN lesson_progress.status = 'completed' THEN 'completed' ELSE $4 END,
                     completed_at = CASE WHEN $4 = 'completed' THEN COALESCE(lesson_progress.completed_at, NOW()) ELSE lesson_progress.completed_at END,
                     updated_at = NOW()`,
      [req.user.id, req.params.slug, req.params.lessonId, lessonStatus]
    );

    res.json({
      output: result.output,
      clear: result.clear,
      isError: result.isError,
      newlyPassed,
      checkpoints: completedMap,
      lessonStatus
    });
  } catch (err) {
    next(err);
  }
});

router.post('/labs/:slug/:lessonId/reset', requireAuth, async (req, res, next) => {
  try {
    const found = courses.findLesson(req.params.slug, req.params.lessonId);
    if (!found || found.lesson.type !== 'lab') return res.status(404).json({ error: 'Lab lesson not found' });

    const runnerType = found.lesson.lab.runnerType;
    const freshState = await labRunner.reset(runnerType);
    await db.query(
      `INSERT INTO lab_sessions (user_id, course_slug, lesson_id, runner_type, state_json, command_history_json, updated_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, '[]'::jsonb, NOW())
       ON CONFLICT (user_id, course_slug, lesson_id)
       DO UPDATE SET state_json = $5::jsonb, command_history_json = '[]'::jsonb, updated_at = NOW()`,
      [req.user.id, req.params.slug, req.params.lessonId, runnerType, JSON.stringify(freshState)]
    );
    res.json({ ok: true, message: 'Lab environment reset to clean initial state. Previously earned checkpoints remain saved.' });
  } catch (err) {
    next(err);
  }
});

router.post('/courses/:slug/lessons/:lessonId/quiz', requireAuth, async (req, res, next) => {
  try {
    const found = courses.findLesson(req.params.slug, req.params.lessonId);
    if (!found || found.lesson.type !== 'quiz') return res.status(404).json({ error: 'Quiz not found' });

    const answers = req.body?.answers || {};
    const questions = found.lesson.quiz.questions || [];
    const maxScore = found.lesson.points || 10;
    let correct = 0;
    const feedback = questions.map(q => {
      const selected = Number(answers[q.id]);
      const isCorrect = selected === q.correctIndex;
      if (isCorrect) correct++;
      return { id: q.id, isCorrect, correctIndex: q.correctIndex, explanation: q.explanation };
    });

    const score = questions.length ? Math.round((correct / questions.length) * maxScore) : 0;

    await db.query(
      `INSERT INTO quiz_attempts (user_id, course_slug, lesson_id, score, max_score, answers_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [req.user.id, req.params.slug, req.params.lessonId, score, maxScore, JSON.stringify(answers)]
    );

    await db.query(
      `INSERT INTO lesson_progress (user_id, course_slug, lesson_id, status, completed_at, updated_at)
       VALUES ($1, $2, $3, 'completed', NOW(), NOW())
       ON CONFLICT (user_id, course_slug, lesson_id)
       DO UPDATE SET status = 'completed', completed_at = COALESCE(lesson_progress.completed_at, NOW()), updated_at = NOW()`,
      [req.user.id, req.params.slug, req.params.lessonId]
    );

    res.json({ correct, total: questions.length, score, maxScore, feedback });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
