(() => {
  const esc = window.CyberVisuals.esc;

  let currentUser = null;
  let providers = {};
  let courseList = [];
  let activeCourse = null;
  let progressMap = {};
  let checkpointsMap = {};
  let quizzesMap = {};
  let activeLessonId = null;

  const $ = id => document.getElementById(id);

  function flatLessons(course) {
    const out = [];
    for (const m of course.modules || []) {
      for (const l of m.lessons || []) out.push({ ...l, moduleTitle: m.title });
    }
    return out;
  }

  function renderAuthUI() {
    if (currentUser) {
      $('auth-modal').classList.add('hidden');
      $('user-badge').classList.remove('hidden');
      $('open-login-btn').classList.add('hidden');
      $('user-name-label').textContent = currentUser.full_name;
      const roleEl = $('user-role-pill');
      roleEl.textContent = currentUser.role;
      roleEl.classList.toggle('instructor', currentUser.role === 'instructor');
      $('instructor-nav-btn').classList.toggle('hidden', currentUser.role !== 'instructor');
    } else {
      $('user-badge').classList.add('hidden');
      $('open-login-btn').classList.remove('hidden');
      $('instructor-nav-btn').classList.add('hidden');
      $('auth-modal').classList.remove('hidden');
    }

    const oauthEl = $('oauth-buttons');
    oauthEl.innerHTML = Object.entries(providers).map(([, p]) => `
      <a href="${esc(p.loginPath)}" class="oauth-btn">
        <span>Sign in with ${esc(p.name)}</span>
        <span class="oauth-status ${p.configured ? 'live' : ''}">${p.configured ? 'Active' : 'Ready (Add Keys)'}</span>
      </a>
    `).join('');
  }

  function renderSidebar() {
    if (!activeCourse) return;
    $('topbar-course-code').textContent = activeCourse.code;

    const all = flatLessons(activeCourse);
    const trackable = all.filter(l => l.type !== 'game');
    const done = trackable.filter(l => progressMap[l.id]?.status === 'completed').length;
    const pct = trackable.length ? Math.round((done / trackable.length) * 100) : 0;

    $('progress-pct').textContent = `${pct}%`;
    $('progress-fill').style.width = `${pct}%`;
    $('progress-sub').textContent = `${done} of ${trackable.length} core lessons completed`;

    const tree = $('module-tree');
    tree.innerHTML = '';

    (activeCourse.modules || []).forEach(mod => {
      const group = document.createElement('div');
      group.className = 'module-group';
      group.innerHTML = `
        <button type="button" class="module-toggle" aria-expanded="true">
          <span>${esc(mod.title)}</span>
          <span class="chevron">▾</span>
        </button>
        <ul class="lesson-list"></ul>
      `;
      const list = group.querySelector('.lesson-list');
      group.querySelector('.module-toggle').addEventListener('click', e => {
        const collapsed = list.classList.toggle('hidden');
        e.currentTarget.setAttribute('aria-expanded', String(!collapsed));
        e.currentTarget.querySelector('.chevron').textContent = collapsed ? '▸' : '▾';
      });

      (mod.lessons || []).forEach(lesson => {
        const st = progressMap[lesson.id]?.status || 'not_started';
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lesson-item-btn' + (lesson.id === activeLessonId ? ' active' : '');
        btn.dataset.lessonId = lesson.id;
        btn.innerHTML = `
          <span class="status-dot status-${st}">${st === 'completed' ? '✓' : (st === 'in_progress' ? '•' : '')}</span>
          <span class="lesson-item-meta">
            <span class="lesson-item-title">${esc(lesson.title)}</span>
            <span class="lesson-item-badge">${esc(lesson.badge)} · ${esc(lesson.duration)}</span>
          </span>
        `;
        btn.addEventListener('click', () => {
          selectLesson(lesson.id);
          closeMobileDrawer();
        });
        li.appendChild(btn);
        list.appendChild(li);
      });

      tree.appendChild(group);
    });
  }

  function renderQuiz(container, lesson) {
    const questions = lesson.quiz?.questions || [];
    const prev = quizzesMap[lesson.id];
    const card = document.createElement('section');
    card.className = 'quiz-card';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
        <h2 style="margin:0;font-size:1.1rem">Knowledge Check (${lesson.points || 10} pts)</h2>
        ${prev ? `<span class="badge badge-emerald">Best Score: ${prev.score} / ${prev.maxScore}</span>` : ''}
      </div>
      <form id="quiz-form">
        ${questions.map((q, idx) => `
          <div class="quiz-q" data-qid="${esc(q.id)}">
            <h3>${idx + 1}. ${esc(q.prompt)}</h3>
            ${q.options.map((opt, oi) => `
              <label class="quiz-opt">
                <input type="radio" name="${esc(q.id)}" value="${oi}" required />
                <span>${esc(opt)}</span>
              </label>
            `).join('')}
            <div class="quiz-feedback hidden"></div>
          </div>
        `).join('')}
        <button type="submit" class="btn btn-primary">Submit Answers</button>
        <span id="quiz-result-msg" style="margin-left:12px;font-weight:700"></span>
      </form>
    `;

    card.querySelector('#quiz-form').addEventListener('submit', async e => {
      e.preventDefault();
      const answers = {};
      questions.forEach(q => {
        const checked = card.querySelector(`input[name="${q.id}"]:checked`);
        if (checked) answers[q.id] = Number(checked.value);
      });
      const res = await fetch(`/api/courses/${encodeURIComponent(activeCourse.slug)}/lessons/${encodeURIComponent(lesson.id)}/quiz`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers })
      });
      if (!res.ok) return;
      const data = await res.json();
      quizzesMap[lesson.id] = { score: data.score, maxScore: data.maxScore };
      progressMap[lesson.id] = { status: 'completed' };
      renderSidebar();

      data.feedback.forEach(fb => {
        const qEl = card.querySelector(`[data-qid="${fb.id}"] .quiz-feedback`);
        qEl.classList.remove('hidden', 'correct', 'incorrect');
        qEl.classList.add(fb.isCorrect ? 'correct' : 'incorrect');
        qEl.textContent = (fb.isCorrect ? '✓ Correct — ' : '✗ Review — ') + fb.explanation;
      });
      card.querySelector('#quiz-result-msg').textContent = `Saved Score: ${data.score} / ${data.maxScore} (${data.correct}/${data.total} correct)`;
    });

    container.appendChild(card);
  }

  async function selectLesson(lessonId) {
    activeLessonId = lessonId;
    const all = flatLessons(activeCourse);
    const idx = all.findIndex(l => l.id === lessonId);
    const lesson = all[idx] || all[0];
    if (!lesson) return;
    activeLessonId = lesson.id;

    // Mark in_progress if not started
    if (currentUser && !progressMap[lesson.id] && lesson.type !== 'game') {
      progressMap[lesson.id] = { status: 'in_progress' };
      fetch(`/api/courses/${encodeURIComponent(activeCourse.slug)}/lessons/${encodeURIComponent(lesson.id)}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in_progress' })
      }).catch(() => {});
    }

    renderSidebar();

    const container = $('lesson-container');
    container.innerHTML = '';

    const isCompleted = progressMap[lesson.id]?.status === 'completed';
    const header = document.createElement('header');
    header.className = 'lesson-header';
    header.innerHTML = `
      <div class="lesson-eyebrow">
        <span class="badge ${lesson.type === 'game' ? 'badge-amber' : (lesson.type === 'lab' ? 'badge-emerald' : 'badge-blue')}">${esc(lesson.badge)}</span>
        <span class="badge badge-slate">${esc(lesson.duration)}</span>
        <span class="badge badge-slate">${esc(lesson.moduleTitle)}</span>
      </div>
      <h1>${esc(lesson.title)}</h1>
      <p class="lesson-intro">${esc(lesson.intro || '')}</p>
      <div class="lesson-header-actions">
        <span class="points-note">${esc(lesson.pointsNote || (lesson.type === 'game' ? 'Optional ungraded practice — not included in Moodle gradebook.' : ''))}</span>
        ${lesson.type !== 'lab' && lesson.type !== 'quiz' && lesson.type !== 'game'
          ? `<button type="button" id="mark-complete-btn" class="btn ${isCompleted ? 'btn-emerald' : 'btn-primary'} btn-sm">${isCompleted ? '✓ Completed' : 'Mark Lesson Complete'}</button>`
          : ''}
      </div>
    `;
    container.appendChild(header);

    const markBtn = header.querySelector('#mark-complete-btn');
    if (markBtn) {
      markBtn.addEventListener('click', async () => {
        if (!currentUser) { $('auth-modal').classList.remove('hidden'); return; }
        const res = await fetch(`/api/courses/${encodeURIComponent(activeCourse.slug)}/lessons/${encodeURIComponent(lesson.id)}/progress`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'completed' })
        });
        if (res.ok) {
          progressMap[lesson.id] = { status: 'completed' };
          markBtn.textContent = '✓ Completed';
          markBtn.classList.remove('btn-primary');
          markBtn.classList.add('btn-emerald');
          renderSidebar();
        }
      });
    }

    // Render blocks
    (lesson.blocks || []).forEach(block => {
      container.appendChild(window.CyberVisuals.renderBlock(block));
    });

    // Render Lab
    if (lesson.type === 'lab') {
      const labMount = document.createElement('div');
      container.appendChild(labMount);
      await window.CyberTerminal.mount(labMount, {
        courseSlug: activeCourse.slug,
        lesson,
        onProgressUpdated: (lessonStatus, cpMap) => {
          checkpointsMap[lesson.id] = cpMap;
          if (lessonStatus) progressMap[lesson.id] = { status: lessonStatus };
          renderSidebar();
        }
      });
    }

    // Render Quiz
    if (lesson.type === 'quiz') {
      renderQuiz(container, lesson);
    }

    // Footer Prev / Next
    const prevLesson = all[idx - 1];
    const nextLesson = all[idx + 1];
    const footer = document.createElement('nav');
    footer.className = 'lesson-footer-nav';
    footer.innerHTML = `
      <div>${prevLesson ? `<button type="button" class="btn btn-outline-dark" id="prev-lesson-btn">← ${esc(prevLesson.title)}</button>` : ''}</div>
      <div>${nextLesson ? `<button type="button" class="btn btn-primary" id="next-lesson-btn">${esc(nextLesson.title)} →</button>` : ''}</div>
    `;
    if (prevLesson) footer.querySelector('#prev-lesson-btn').addEventListener('click', () => selectLesson(prevLesson.id));
    if (nextLesson) footer.querySelector('#next-lesson-btn').addEventListener('click', () => selectLesson(nextLesson.id));
    container.appendChild(footer);

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function loadCourse(slug) {
    const res = await fetch(`/api/courses/${encodeURIComponent(slug)}`);
    if (!res.ok) return;
    const data = await res.json();
    activeCourse = data.course;
    progressMap = data.progress || {};
    checkpointsMap = data.checkpoints || {};
    quizzesMap = data.quizzes || {};

    const first = flatLessons(activeCourse)[0];
    await selectLesson(first ? first.id : null);
  }

  function closeMobileDrawer() {
    $('sidebar').classList.remove('open');
    $('sidebar-backdrop').classList.add('hidden');
  }

  async function init() {
    const [meRes, coursesRes] = await Promise.all([fetch('/auth/me'), fetch('/api/courses')]);
    const meData = await meRes.json();
    currentUser = meData.user;
    providers = meData.providers || {};
    renderAuthUI();

    const cData = await coursesRes.json();
    courseList = cData.courses || [];

    const select = $('course-select');
    select.innerHTML = courseList.map(c => `<option value="${esc(c.slug)}">${esc(c.code)} — ${esc(c.title.replace(c.code + ' — ', ''))}</option>`).join('');
    select.addEventListener('change', () => loadCourse(select.value));

    if (courseList[0]) await loadCourse(courseList[0].slug);

    $('drawer-toggle').addEventListener('click', () => {
      $('sidebar').classList.toggle('open');
      $('sidebar-backdrop').classList.toggle('hidden');
    });
    $('sidebar-backdrop').addEventListener('click', closeMobileDrawer);
    $('open-login-btn').addEventListener('click', () => $('auth-modal').classList.remove('hidden'));

    $('login-instructor-toggle').addEventListener('change', e => {
      $('instructor-code-row').classList.toggle('hidden', !e.target.checked);
    });

    $('local-login-form').addEventListener('submit', async e => {
      e.preventDefault();
      $('login-error').classList.add('hidden');
      const res = await fetch('/auth/local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: $('login-name').value.trim(),
          email: $('login-email').value.trim(),
          asInstructor: $('login-instructor-toggle').checked,
          accessCode: $('login-access-code').value
        })
      });
      const data = await res.json();
      if (!res.ok) {
        $('login-error').textContent = data.error || 'Sign in failed';
        $('login-error').classList.remove('hidden');
        return;
      }
      currentUser = data.user;
      renderAuthUI();
      if (activeCourse) await loadCourse(activeCourse.slug);
    });

    $('logout-btn').addEventListener('click', async () => {
      await fetch('/auth/logout', { method: 'POST' });
      currentUser = null;
      renderAuthUI();
    });
  }

  init();
})();
