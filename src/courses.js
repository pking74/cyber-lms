const fs = require('fs');
const path = require('path');

const COURSES_DIR = path.join(__dirname, '..', 'courses');
let cache = null;

function loadCourses(forceReload = false) {
  if (cache && !forceReload) return cache;
  const entries = fs.readdirSync(COURSES_DIR, { withFileTypes: true });
  const courses = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const filePath = path.join(COURSES_DIR, entry.name, 'course.json');
    if (!fs.existsSync(filePath)) continue;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    courses.push(raw);
  }
  // Ensure cyb-400 appears first, then alphabetical
  courses.sort((a, b) => {
    if (a.slug === 'cyb-400') return -1;
    if (b.slug === 'cyb-400') return 1;
    return a.title.localeCompare(b.title);
  });
  cache = courses;
  return courses;
}

function getCourse(slug) {
  return loadCourses().find(c => c.slug === slug) || null;
}

function getAllLessons(course) {
  const list = [];
  for (const mod of course.modules || []) {
    for (const lesson of mod.lessons || []) {
      list.push({ ...lesson, moduleId: mod.id, moduleTitle: mod.title });
    }
  }
  return list;
}

function findLesson(courseSlug, lessonId) {
  const course = getCourse(courseSlug);
  if (!course) return null;
  for (const mod of course.modules || []) {
    const lesson = (mod.lessons || []).find(l => l.id === lessonId);
    if (lesson) return { course, module: mod, lesson };
  }
  return null;
}

function getGradedItems(course) {
  const lessons = getAllLessons(course);
  return lessons
    .filter(l => l.graded && l.type !== 'game')
    .map(l => ({
      lessonId: l.id,
      title: l.title,
      type: l.type,
      maxPoints: l.type === 'lab'
        ? (l.lab?.checkpoints || []).reduce((sum, cp) => sum + (cp.points || 0), 0)
        : (l.points || 10),
      checkpoints: l.type === 'lab' ? (l.lab?.checkpoints || []) : []
    }));
}

module.exports = { loadCourses, getCourse, getAllLessons, findLesson, getGradedItems };
