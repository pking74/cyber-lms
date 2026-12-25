(() => {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const $ = id => document.getElementById(id);
  let activeOverview = null;

  function formatDate(iso) {
    if (!iso) return '—';
    try { return new Date(iso).toLocaleString(); } catch { return iso; }
  }

  function openDrawer(student) {
    $('drawer-student-name').textContent = student.fullName;
    $('drawer-student-meta').textContent = `${student.email} · Auth: ${student.authProvider} · Overall: ${student.overallPercent}%`;

    const body = $('drawer-body');
    body.innerHTML = `
      <div class="drawer-section">
        <h3>Core Lessons (${student.lessonsCompleted} / ${student.totalLessons})</h3>
        ${student.lessonDetails.map(l => `
          <div class="drawer-row ${l.status === 'completed' ? 'passed' : ''}">
            <strong>${l.status === 'completed' ? '✅' : (l.status === 'in_progress' ? '🟡' : '⬜')} ${esc(l.title)}</strong>
            <div class="muted small">Status: ${esc(l.status.replace('_', ' '))}</div>
          </div>
        `).join('')}
      </div>
      <div class="drawer-section">
        <h3>Terminal Lab Checkpoints (${student.checkpointsPassed} / ${student.totalCheckpoints})</h3>
        ${student.checkpointDetails.map(cp => `
          <div class="drawer-row ${cp.passed ? 'passed' : ''}">
            <div style="display:flex;justify-content:space-between">
              <strong>${cp.passed ? '✅' : '⬜'} ${esc(cp.title)}</strong>
              <span class="small">${cp.points} pts</span>
            </div>
            ${cp.evidenceCommand ? `<div style="margin-top:5px"><code>$ ${esc(cp.evidenceCommand)}</code></div>` : '<div class="muted small">Not yet completed</div>'}
          </div>
        `).join('')}
      </div>
    `;
    $('detail-drawer-overlay').classList.remove('hidden');
  }

  async function loadOverview(slug) {
    const res = await fetch(`/api/instructor/courses/${encodeURIComponent(slug)}/overview`);
    if (!res.ok) return;
    const data = await res.json();
    activeOverview = data;

    $('moodle-export-btn').href = `/api/instructor/courses/${encodeURIComponent(slug)}/moodle-export.csv`;
    $('roster-title').textContent = `${data.course.code} — Student Roster (${data.roster.length})`;

    $('kpi-grid').innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Enrolled Students</div><div class="kpi-value">${data.summary.studentCount}</div></div>
      <div class="kpi-card"><div class="kpi-label">Avg Lesson Completion</div><div class="kpi-value">${data.summary.avgCompletion}%</div></div>
      <div class="kpi-card"><div class="kpi-label">Avg Graded Score</div><div class="kpi-value">${data.summary.avgScore}%</div></div>
      <div class="kpi-card"><div class="kpi-label">Lab Checkpoints Verified</div><div class="kpi-value">${data.summary.totalCheckpointsPassedAll}</div></div>
    `;

    const tbody = $('roster-tbody');
    tbody.innerHTML = data.roster.map((s, idx) => `
      <tr>
        <td><strong>${esc(s.fullName)}</strong><div class="muted small">${esc(s.email)}</div></td>
        <td><span class="badge badge-slate">${esc(s.authProvider)}</span></td>
        <td>${s.lessonsCompleted} / ${s.totalLessons}</td>
        <td>${s.checkpointsPassed} / ${s.totalCheckpoints}</td>
        <td><strong>${s.overallPercent}%</strong> <span class="muted small">(${s.earnedPoints}/${s.totalPossiblePoints} pts)</span></td>
        <td class="small muted">${esc(formatDate(s.lastActiveAt))}</td>
        <td><button type="button" class="btn btn-outline-dark btn-sm" data-inspect="${idx}">Inspect</button></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-inspect]').forEach(btn => {
      btn.addEventListener('click', () => openDrawer(data.roster[Number(btn.dataset.inspect)]));
    });
  }

  async function loadIntegrations() {
    const res = await fetch('/api/instructor/integrations');
    if (!res.ok) return;
    const data = await res.json();
    const cards = Object.entries(data.providers).map(([, p]) => `
      <div class="int-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <h3>${esc(p.name)}</h3>
          <span class="badge ${p.configured ? 'badge-emerald' : 'badge-amber'}">${p.configured ? 'Active' : 'Awaiting Env Vars'}</span>
        </div>
        <div class="muted small" style="margin-top:6px">Redirect / Callback URI:</div>
        <div class="code-block">${esc(p.callbackUrl)}</div>
        <div class="muted small">Required Railway Variables: <code>${esc(p.requiredEnv.join(', '))}</code></div>
      </div>
    `).join('');

    const ltiCard = `
      <div class="int-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <h3>Moodle LTI 1.3 (v2 Readiness)</h3>
          <span class="badge badge-blue">${esc(data.lti13.status)}</span>
        </div>
        <p class="muted small" style="margin:8px 0">${esc(data.lti13.note)}</p>
        <div class="code-block">OIDC Login: ${esc(data.lti13.plannedEndpoints.oidcLogin)}\nLaunch URL: ${esc(data.lti13.plannedEndpoints.launchUrl)}\nJWKS URL:   ${esc(data.lti13.plannedEndpoints.jwksUrl)}</div>
        <div class="muted small">PostgreSQL table <code>lti_deployments</code> migrated (${data.lti13.deploymentsCount} active registrations).</div>
      </div>
    `;
    $('integrations-content').innerHTML = cards + ltiCard;
  }

  async function bootInstructor() {
    const [meRes, coursesRes] = await Promise.all([fetch('/auth/me'), fetch('/api/courses')]);
    const me = (await meRes.json()).user;
    const cList = (await coursesRes.json()).courses || [];

    if (!me || me.role !== 'instructor') {
      $('inst-gate').classList.remove('hidden');
      $('inst-app').classList.add('hidden');
      return;
    }

    $('inst-gate').classList.add('hidden');
    $('inst-app').classList.remove('hidden');
    $('inst-user-badge').classList.remove('hidden');
    $('inst-user-name').textContent = me.full_name;

    const select = $('inst-course-select');
    select.innerHTML = cList.map(c => `<option value="${esc(c.slug)}">${esc(c.code)} — ${esc(c.title.replace(c.code + ' — ', ''))}</option>`).join('');
    select.addEventListener('change', () => loadOverview(select.value));

    if (cList[0]) await loadOverview(cList[0].slug);
    await loadIntegrations();
  }

  $('inst-login-form').addEventListener('submit', async e => {
    e.preventDefault();
    $('inst-login-error').classList.add('hidden');
    const res = await fetch('/auth/local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: $('inst-name').value.trim(),
        email: $('inst-email').value.trim(),
        asInstructor: true,
        accessCode: $('inst-code').value
      })
    });
    const data = await res.json();
    if (!res.ok) {
      $('inst-login-error').textContent = data.error || 'Access denied';
      $('inst-login-error').classList.remove('hidden');
      return;
    }
    bootInstructor();
  });

  $('inst-logout-btn').addEventListener('click', async () => {
    await fetch('/auth/logout', { method: 'POST' });
    location.reload();
  });

  $('drawer-close-btn').addEventListener('click', () => $('detail-drawer-overlay').classList.add('hidden'));
  $('detail-drawer-overlay').addEventListener('click', e => {
    if (e.target === $('detail-drawer-overlay')) $('detail-drawer-overlay').classList.add('hidden');
  });

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      $('tab-roster').classList.toggle('hidden', tab !== 'roster');
      $('tab-integrations').classList.toggle('hidden', tab !== 'integrations');
    });
  });

  bootInstructor();
})();
