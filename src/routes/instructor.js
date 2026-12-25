const express = require('express');
const db = require('../db');
const courses = require('../courses');
const { requireInstructor, getProviderStatus, getAppUrl } = require('../auth');

const router = express.Router();

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

async function buildCourseRoster(courseSlug) {
  const course = courses.getCourse(courseSlug);
  if (!course) return null;

  const allLessons = courses.getAllLessons(course);
  const trackableLessons = allLessons.filter(l => l.type !== 'game');
  const gradedItems = courses.getGradedItems(course);
  const totalCheckpoints = gradedItems.reduce((sum, item) => sum + item.checkpoints.length, 0);
  const totalPossiblePoints = gradedItems.reduce((sum, item) => sum + item.maxPoints, 0);

  const [studentsRes, progRes, cpRes, quizRes] = await Promise.all([
    db.query(`SELECT id, email, full_name, auth_provider, last_active_at FROM users WHERE role = 'student' ORDER BY last_active_at DESC`),
    db.query(`SELECT user_id, lesson_id, status, completed_at FROM lesson_progress WHERE course_slug = $1`, [courseSlug]),
    db.query(`SELECT user_id, lesson_id, checkpoint_id, points, evidence_command, completed_at FROM lab_checkpoint_completions WHERE course_slug = $1`, [courseSlug]),
    db.query(`SELECT DISTINCT ON (user_id, lesson_id) user_id, lesson_id, score, max_score, submitted_at
              FROM quiz_attempts WHERE course_slug = $1
              ORDER BY user_id, lesson_id, score DESC, submitted_at DESC`, [courseSlug])
  ]);

  const roster = studentsRes.rows.map(u => {
    const uProg = progRes.rows.filter(r => r.user_id === u.id);
    const uCps = cpRes.rows.filter(r => r.user_id === u.id);
    const uQuizzes = quizRes.rows.filter(r => r.user_id === u.id);

    const completedLessonIds = new Set(uProg.filter(r => r.status === 'completed').map(r => r.lesson_id));
    const completedTrackableCount = trackableLessons.filter(l => completedLessonIds.has(l.id)).length;

    const itemScores = {};
    let earnedPoints = 0;
    for (const item of gradedItems) {
      if (item.type === 'lab') {
        const pts = uCps.filter(c => c.lesson_id === item.lessonId).reduce((s, c) => s + c.points, 0);
        itemScores[item.lessonId] = pts;
        earnedPoints += pts;
      } else if (item.type === 'quiz') {
        const q = uQuizzes.find(x => x.lesson_id === item.lessonId);
        const pts = q ? q.score : 0;
        itemScores[item.lessonId] = pts;
        earnedPoints += pts;
      }
    }

    const overallPercent = totalPossiblePoints > 0 ? Math.round((earnedPoints / totalPossiblePoints) * 100) : 0;

    return {
      id: u.id,
      fullName: u.full_name,
      email: u.email,
      authProvider: u.auth_provider,
      lastActiveAt: u.last_active_at,
      lessonsCompleted: completedTrackableCount,
      totalLessons: trackableLessons.length,
      checkpointsPassed: uCps.length,
      totalCheckpoints,
      earnedPoints,
      totalPossiblePoints,
      overallPercent,
      itemScores,
      lessonDetails: trackableLessons.map(l => ({
        lessonId: l.id,
        title: l.title,
        type: l.type,
        status: completedLessonIds.has(l.id) ? 'completed' : (uProg.some(p => p.lesson_id === l.id) ? 'in_progress' : 'not_started')
      })),
      checkpointDetails: gradedItems.flatMap(item =>
        item.checkpoints.map(cp => {
          const hit = uCps.find(c => c.lesson_id === item.lessonId && c.checkpoint_id === cp.id);
          return {
            lessonTitle: item.title,
            checkpointId: cp.id,
            title: cp.title,
            points: cp.points,
            passed: Boolean(hit),
            evidenceCommand: hit?.evidence_command || null,
            completedAt: hit?.completed_at || null
          };
        })
      )
    };
  });

  const avgCompletion = roster.length
    ? Math.round(roster.reduce((s, r) => s + (r.totalLessons ? (r.lessonsCompleted / r.totalLessons) * 100 : 0), 0) / roster.length)
    : 0;
  const avgScore = roster.length
    ? Math.round(roster.reduce((s, r) => s + r.overallPercent, 0) / roster.length)
    : 0;
  const totalCheckpointsPassedAll = roster.reduce((s, r) => s + r.checkpointsPassed, 0);

  return {
    course: { slug: course.slug, code: course.code, title: course.title },
    gradedItems,
    summary: {
      studentCount: roster.length,
      avgCompletion,
      avgScore,
      totalCheckpointsPassedAll
    },
    roster
  };
}

function formatMoodleCsv(rosterData) {
  const headers = [
    'Email address',
    'Full name',
    ...rosterData.gradedItems.map(item => `${item.title} (Max ${item.maxPoints})`),
    'Course Total (%)'
  ];
  const lines = [headers.map(csvEscape).join(',')];
  for (const s of rosterData.roster) {
    const row = [
      s.email,
      s.fullName,
      ...rosterData.gradedItems.map(item => s.itemScores[item.lessonId] ?? 0),
      s.overallPercent
    ];
    lines.push(row.map(csvEscape).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

router.get('/courses/:slug/overview', requireInstructor, async (req, res, next) => {
  try {
    const data = await buildCourseRoster(req.params.slug);
    if (!data) return res.status(404).json({ error: 'Course not found' });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/courses/:slug/moodle-export.csv', requireInstructor, async (req, res, next) => {
  try {
    const data = await buildCourseRoster(req.params.slug);
    if (!data) return res.status(404).json({ error: 'Course not found' });
    const csv = formatMoodleCsv(data);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.slug}-moodle-gradebook.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

router.get('/integrations', requireInstructor, async (req, res, next) => {
  try {
    const baseUrl = getAppUrl(req);
    const ltiRes = await db.query('SELECT COUNT(*)::int AS count FROM lti_deployments');
    res.json({
      appUrl: baseUrl,
      providers: getProviderStatus(baseUrl),
      lti13: {
        status: 'Schema Ready (v2)',
        deploymentsCount: ltiRes.rows[0].count,
        plannedEndpoints: {
          oidcLogin: `${baseUrl}/lti/login`,
          launchUrl: `${baseUrl}/lti/launch`,
          jwksUrl: `${baseUrl}/lti/jwks.json`
        },
        note: 'Use one-click Moodle Gradebook CSV export in v1 while awaiting Alvernia IT LTI 1.3 tool registration.'
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.formatMoodleCsv = formatMoodleCsv;
