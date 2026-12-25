window.CyberVisuals = (() => {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderExplodedTeardown(block) {
    const card = document.createElement('section');
    card.className = 'visual-card';
    card.innerHTML = `
      <div class="visual-card-head">
        <div>
          <h2>${esc(block.title)}</h2>
          <p>${esc(block.subtitle)}</p>
        </div>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-outline-dark btn-sm" data-action="expand-all">Expand All</button>
          <button type="button" class="btn btn-outline-dark btn-sm" data-action="collapse-all">Collapse All</button>
        </div>
      </div>
      <div class="teardown-stage">
        <div class="teardown-stack"></div>
      </div>
    `;

    const stack = card.querySelector('.teardown-stack');
    const layers = block.layers || [];
    layers.forEach((layer, idx) => {
      const el = document.createElement('div');
      el.className = 'teardown-layer' + (idx === 0 ? ' expanded' : '');
      el.style.setProperty('--layer-accent', layer.accent || '#38bdf8');
      el.innerHTML = `
        <button type="button" class="teardown-trigger" aria-expanded="${idx === 0 ? 'true' : 'false'}">
          <div>
            <div class="layer-tier">${esc(layer.tier)}</div>
            <div class="layer-name">${esc(layer.name)}</div>
          </div>
          <span class="layer-tag">${esc(layer.tag)}</span>
        </button>
        <div class="teardown-body ${idx === 0 ? '' : 'hidden'}">
          <p>${esc(layer.summary)}</p>
          <ul>${(layer.details || []).map(d => `<li>${esc(d)}</li>`).join('')}</ul>
          ${layer.commandHint ? `<div class="cmd-chip">$ ${esc(layer.commandHint)}</div>` : ''}
        </div>
      `;
      el.querySelector('.teardown-trigger').addEventListener('click', () => {
        const body = el.querySelector('.teardown-body');
        const isOpen = !body.classList.contains('hidden');
        body.classList.toggle('hidden', isOpen);
        el.classList.toggle('expanded', !isOpen);
        el.querySelector('.teardown-trigger').setAttribute('aria-expanded', String(!isOpen));
      });
      stack.appendChild(el);
    });

    card.querySelector('[data-action="expand-all"]').addEventListener('click', () => {
      stack.querySelectorAll('.teardown-layer').forEach(el => {
        el.classList.add('expanded');
        el.querySelector('.teardown-body').classList.remove('hidden');
        el.querySelector('.teardown-trigger').setAttribute('aria-expanded', 'true');
      });
    });
    card.querySelector('[data-action="collapse-all"]').addEventListener('click', () => {
      stack.querySelectorAll('.teardown-layer').forEach(el => {
        el.classList.remove('expanded');
        el.querySelector('.teardown-body').classList.add('hidden');
        el.querySelector('.teardown-trigger').setAttribute('aria-expanded', 'false');
      });
    });

    return card;
  }

  function renderBlueprint(block) {
    const steps = block.steps || [];
    let activeIdx = 0;
    const card = document.createElement('section');
    card.className = 'visual-card';
    card.innerHTML = `
      <div class="visual-card-head">
        <div>
          <h2>${esc(block.title)}</h2>
          <p>${esc(block.subtitle)}</p>
        </div>
        <span class="badge badge-blue">Blueprint Schematic</span>
      </div>
      <div class="blueprint-stage">
        <div class="blueprint-flow"></div>
        <div class="bp-detail"></div>
        <div class="bp-controls">
          <button type="button" class="btn btn-outline btn-sm" data-bp="prev">← Previous Step</button>
          <button type="button" class="btn btn-primary btn-sm" data-bp="next">Next Step →</button>
        </div>
      </div>
    `;

    const flowEl = card.querySelector('.blueprint-flow');
    const detailEl = card.querySelector('.bp-detail');

    function draw() {
      flowEl.innerHTML = '';
      steps.forEach((st, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bp-node' + (i === activeIdx ? ' active' : '');
        btn.innerHTML = `<div class="bp-code">${esc(st.code)}</div><div class="bp-title">${esc(st.node)}</div>`;
        btn.addEventListener('click', () => { activeIdx = i; draw(); });
        flowEl.appendChild(btn);
      });
      const cur = steps[activeIdx];
      if (cur) {
        detailEl.innerHTML = `
          <div class="bp-detail-head">
            <strong>${esc(cur.code)} — ${esc(cur.node)}</strong>
            <span class="badge badge-blue">${esc(cur.component)}</span>
          </div>
          <div style="font-size:0.9rem;color:#e0f2fe">${esc(cur.annotation)}</div>
          <div class="bp-evidence">Evidence: ${esc(cur.evidence)}</div>
        `;
      }
    }

    card.querySelector('[data-bp="prev"]').addEventListener('click', () => {
      activeIdx = (activeIdx - 1 + steps.length) % steps.length;
      draw();
    });
    card.querySelector('[data-bp="next"]').addEventListener('click', () => {
      activeIdx = (activeIdx + 1) % steps.length;
      draw();
    });

    draw();
    return card;
  }

  function renderDarkKeynote(block) {
    const card = document.createElement('section');
    card.className = 'visual-card';
    card.innerHTML = `
      <div class="visual-card-head">
        <div>
          <h2>${esc(block.title)}</h2>
          <p>${esc(block.subtitle)}</p>
        </div>
        <span class="badge badge-slate">Dark Tech Keynote</span>
      </div>
      <div class="keynote-stage">
        <div class="keynote-grid">
          ${(block.cards || []).map(c => `
            <article class="keynote-card" style="--card-accent:${esc(c.accent || '#22d3ee')}">
              <div class="keynote-eyebrow">${esc(c.eyebrow)}</div>
              <div class="keynote-metric">${esc(c.metric)}</div>
              <h3>${esc(c.title)}</h3>
              <p>${esc(c.summary)}</p>
              <code class="keynote-snippet">$ ${esc(c.snippet)}</code>
            </article>
          `).join('')}
        </div>
      </div>
    `;
    return card;
  }

  function renderVideo(block) {
    const chapters = block.chapters || [];
    let activeChap = 0;
    let timer = null;

    const card = document.createElement('section');
    card.className = 'visual-card';
    card.innerHTML = `
      <div class="visual-card-head">
        <div>
          <h2>${esc(block.title)}</h2>
          <p>Duration: ${esc(block.duration || 'Self-paced')} · Interactive Chapter Walkthrough</p>
        </div>
        <span class="badge badge-blue">Video Lesson</span>
      </div>
      <div class="video-stage">
        ${block.videoUrl
          ? `<video controls style="width:100%;border-radius:8px;background:#000" src="${esc(block.videoUrl)}"></video>`
          : `<div class="video-slate">
              <span class="video-slate-badge">Ready for Instructor Video (Blender / Lemo-Opuscar MP4)</span>
              <div style="font-size:0.9rem;color:#cbd5e1;margin-bottom:12px">${esc(block.producerNote || '')}</div>
              <button type="button" class="btn btn-primary btn-sm" data-walkthrough-toggle>▶ Play Interactive Chapter Walkthrough</button>
              <div class="video-chapters"></div>
              <div class="chapter-summary"></div>
            </div>`
        }
      </div>
    `;

    if (!block.videoUrl && chapters.length) {
      const chEl = card.querySelector('.video-chapters');
      const sumEl = card.querySelector('.chapter-summary');
      const playBtn = card.querySelector('[data-walkthrough-toggle]');

      function drawChapters() {
        chEl.innerHTML = '';
        chapters.forEach((ch, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'chapter-btn' + (idx === activeChap ? ' active' : '');
          btn.innerHTML = `<div class="chapter-time">${esc(ch.time)}</div><div class="chapter-title">${esc(ch.label)}</div>`;
          btn.addEventListener('click', () => { activeChap = idx; drawChapters(); });
          chEl.appendChild(btn);
        });
        const cur = chapters[activeChap];
        sumEl.innerHTML = `<strong>${esc(cur.time)} — ${esc(cur.label)}:</strong> ${esc(cur.summary)}`;
      }

      playBtn.addEventListener('click', () => {
        if (timer) {
          clearInterval(timer);
          timer = null;
          playBtn.textContent = '▶ Play Interactive Chapter Walkthrough';
        } else {
          playBtn.textContent = '⏸ Pause Walkthrough';
          timer = setInterval(() => {
            activeChap = (activeChap + 1) % chapters.length;
            drawChapters();
          }, 3500);
        }
      });

      drawChapters();
    }

    return card;
  }

  function renderGameEmbed(block) {
    const card = document.createElement('section');
    card.className = 'visual-card';
    card.innerHTML = `
      <div class="visual-card-head">
        <div>
          <h2>${esc(block.title)}</h2>
          <p>Interactive Scenario Practice</p>
        </div>
        <span class="badge badge-amber">Optional Ungraded Practice</span>
      </div>
      <div class="game-banner">
        <span>${esc(block.notice)}</span>
        <a href="${esc(block.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-dark btn-sm">Open in New Tab ↗</a>
      </div>
      <iframe class="game-iframe" src="${esc(block.url)}" title="${esc(block.title)}" loading="lazy" referrerpolicy="no-referrer"></iframe>
    `;
    return card;
  }

  function renderCallout(block) {
    const div = document.createElement('div');
    div.className = 'callout';
    div.innerHTML = `<strong>${esc(block.title)}</strong><p>${esc(block.body)}</p>`;
    return div;
  }

  function renderBlock(block) {
    switch (block.type) {
      case 'exploded-teardown': return renderExplodedTeardown(block);
      case 'blueprint': return renderBlueprint(block);
      case 'dark-keynote': return renderDarkKeynote(block);
      case 'video': return renderVideo(block);
      case 'game-embed': return renderGameEmbed(block);
      case 'callout': return renderCallout(block);
      default: return document.createElement('div');
    }
  }

  return { renderBlock, esc };
})();
