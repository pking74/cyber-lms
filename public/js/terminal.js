window.CyberTerminal = (() => {
  const esc = window.CyberVisuals.esc;

  async function mount(container, { courseSlug, lesson, onProgressUpdated }) {
    const lab = lesson.lab;
    const checkpoints = lab.checkpoints || [];
    let completedMap = {};
    let cmdHistory = [];
    let histCursor = -1;
    let showHints = false;

    container.innerHTML = `
      <div class="lab-layout">
        <div class="terminal-card">
          <div class="terminal-bar">
            <div class="term-dots">
              <span class="term-dot dot-red"></span>
              <span class="term-dot dot-yellow"></span>
              <span class="term-dot dot-green"></span>
              <span class="term-title">${esc(lab.runnerType.toUpperCase())} Stateful Sandbox (v1)</span>
            </div>
            <div style="display:flex;gap:6px">
              <button type="button" class="btn btn-ghost btn-sm" id="term-hints-btn">Show Hints</button>
              <button type="button" class="btn btn-ghost btn-sm" id="term-reset-btn">Reset Environment</button>
            </div>
          </div>
          <div id="term-output" class="terminal-output">
            <div class="term-banner">${esc(lab.welcomeBanner)}</div>
          </div>
          <form id="term-form" class="terminal-input-row" autocomplete="off">
            <span class="term-prompt">${esc(lab.prompt)}</span>
            <input id="term-input" class="term-input" type="text" placeholder="Type a command and press Enter (e.g. help)…" spellcheck="false" />
            <button type="submit" class="btn btn-primary btn-sm">Run</button>
          </form>
        </div>

        <aside class="checkpoints-card">
          <div class="checkpoints-head">
            <h3>Graded Checkpoints</h3>
            <span id="cp-score-pill" class="cp-score-pill">Loading…</span>
          </div>
          <div id="cp-list" class="cp-list"></div>
        </aside>
      </div>
    `;

    const outEl = container.querySelector('#term-output');
    const inputEl = container.querySelector('#term-input');
    const cpListEl = container.querySelector('#cp-list');
    const cpScoreEl = container.querySelector('#cp-score-pill');
    const hintsBtn = container.querySelector('#term-hints-btn');
    const resetBtn = container.querySelector('#term-reset-btn');

    function appendEntry(command, output, isError, newlyPassed = []) {
      const entry = document.createElement('div');
      entry.className = 'term-entry';
      entry.innerHTML = `
        <div class="term-cmd-line">${esc(lab.prompt)} ${esc(command)}</div>
        ${output ? `<div class="term-res ${isError ? 'term-err' : ''}">${esc(output)}</div>` : ''}
        ${newlyPassed.length ? `<div class="term-pass-toast">✓ Checkpoint verified &amp; saved to PostgreSQL!</div>` : ''}
      `;
      outEl.appendChild(entry);
      outEl.scrollTop = outEl.scrollHeight;
    }

    function renderCheckpoints() {
      const passedCount = checkpoints.filter(cp => Boolean(completedMap[cp.id])).length;
      cpScoreEl.textContent = `${passedCount} / ${checkpoints.length} Passed`;
      cpListEl.innerHTML = checkpoints.map(cp => {
        const passed = Boolean(completedMap[cp.id]);
        return `
          <div class="cp-item ${passed ? 'passed' : ''}" data-cp-id="${esc(cp.id)}">
            <div class="cp-item-top">
              <div class="cp-title">
                <span>${passed ? '✅' : '⬜'}</span>
                <span>${esc(cp.title)}</span>
              </div>
              <span class="cp-pts">${cp.points} pts</span>
            </div>
            <p class="cp-desc">${esc(cp.description)}</p>
            ${showHints && !passed ? `<div class="cp-hint-box">Hint: ${esc(cp.hint)}</div>` : ''}
          </div>
        `;
      }).join('');
    }

    // Event listeners attached synchronously before async state load (prevents form submit race)

    hintsBtn.addEventListener('click', () => {
      showHints = !showHints;
      hintsBtn.textContent = showHints ? 'Hide Hints' : 'Show Hints';
      renderCheckpoints();
    });

    resetBtn.addEventListener('click', async () => {
      const res = await fetch(`/api/labs/${encodeURIComponent(courseSlug)}/${encodeURIComponent(lesson.id)}/reset`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        outEl.innerHTML = `<div class="term-banner">${esc(lab.welcomeBanner)}\n\n[System] ${esc(data.message)}</div>`;
      }
    });

    inputEl.addEventListener('keydown', e => {
      if (e.key === 'ArrowUp') {
        if (!cmdHistory.length) return;
        e.preventDefault();
        if (histCursor === -1) histCursor = cmdHistory.length - 1;
        else if (histCursor > 0) histCursor--;
        inputEl.value = cmdHistory[histCursor] || '';
      } else if (e.key === 'ArrowDown') {
        if (histCursor === -1) return;
        e.preventDefault();
        if (histCursor < cmdHistory.length - 1) {
          histCursor++;
          inputEl.value = cmdHistory[histCursor] || '';
        } else {
          histCursor = -1;
          inputEl.value = '';
        }
      }
    });

    container.querySelector('#term-form').addEventListener('submit', async e => {
      e.preventDefault();
      const command = inputEl.value.trim();
      if (!command) return;
      inputEl.value = '';
      cmdHistory.push(command);
      histCursor = -1;

      const res = await fetch(`/api/labs/${encodeURIComponent(courseSlug)}/${encodeURIComponent(lesson.id)}/exec`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command })
      });
      if (!res.ok) {
        appendEntry(command, 'Sign in required to execute lab commands.', true);
        return;
      }
      const data = await res.json();
      if (data.clear) {
        outEl.innerHTML = `<div class="term-banner">${esc(lab.welcomeBanner)}</div>`;
      } else {
        appendEntry(command, data.output, data.isError, data.newlyPassed || []);
      }
      completedMap = data.checkpoints || completedMap;
      renderCheckpoints();
      if (onProgressUpdated) onProgressUpdated(data.lessonStatus, completedMap);
    });

    // Load persisted state from Postgres
    try {
      const res = await fetch(`/api/labs/${encodeURIComponent(courseSlug)}/${encodeURIComponent(lesson.id)}/state`);
      if (res.ok) {
        const data = await res.json();
        completedMap = data.checkpoints || {};
        (data.history || []).forEach(item => {
          cmdHistory.push(item.command);
          appendEntry(item.command, item.output, item.isError);
        });
      }
    } catch (_) {}

    renderCheckpoints();
  }

  return { mount };
})();
