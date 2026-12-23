/* Граф каналов @mathin2049 — Obsidian-style canvas graph + список + доказательства */
(() => {
  'use strict';
  const DATA = window.GRAPH_DATA;
  if (!DATA) { document.body.innerHTML = '<p style="color:#fff;padding:24px">Нет data.js</p>'; return; }

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmtSubs = (s) => (s ? s : '—');

  const CAT_COLORS = { main: '#ff5d6c', persona: '#b07cff', 'mathin-family': '#4da3ff', club: '#2ec4b6', alias: '#ff9f43', isolated: '#e8e8f0', uncertain: '#8a919c' };
  const CAT_RU = { main: 'основные', persona: 'персоны (Галуа/Дуров/Риман)', 'mathin-family': 'mathin* / Math474', club: '«матклуб»', alias: 'алиасы', isolated: 'изолированный', uncertain: 'спорный / есть утверждение', account: 'личный аккаунт' };

  function nodeColor(n) {
    if (n.category === 'account') return n.premium ? '#ffcc33' : '#35c46f';
    return CAT_COLORS[n.category] || '#999';
  }
  const isUncertain = (n) => n.status === 'uncertain';

  // ---------- модель ----------
  const nodes = DATA.nodes.map((n, i) => ({
    ...n, idx: i,
    wx: n.x * 520, wy: n.y * 520, vx: 0, vy: 0, fixed: false,
    degree: 0, neighbors: new Set(), edges: [],
  }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = DATA.edges.map((e) => {
    const s = byId.get(e.a), t = byId.get(e.b);
    return s && t ? { a: e.a, b: e.b, s, t, weight: e.weight || 1 } : null;
  }).filter(Boolean);
  edges.forEach((e) => { e.s.neighbors.add(e.t); e.t.neighbors.add(e.s); e.s.edges.push(e); e.t.edges.push(e); });
  nodes.forEach((n) => { n.degree = n.neighbors.size; if (n.degree === 0) n.fixed = true; });

  const drawOrder = [...nodes].sort((a, b) => {
    const rank = (n) => (n.category === 'account' ? 3 : n.status === 'uncertain' ? 0 : n.category === 'isolated' ? 1 : 2);
    return rank(a) - rank(b) || baseRadius(a) - baseRadius(b);
  });

  function baseRadius(n) {
    if (n.category === 'account') return n.premium ? 15 : 11.5;
    if (isUncertain(n)) return 4.4 + Math.min(3.2, Math.sqrt(n.degree) * 1.05);
    let r = 6.0 + Math.min(8.2, Math.sqrt(n.degree) * 2.0);
    if ((n.posts || 0) > 1000) r += 1.2;
    return r;
  }

  // ---------- состояние ----------
  let W = 0, H = 0, DPR = 1;
  let zoom = 1, panX = 0, panY = 0, zoom0 = 1, didInit = false;
  let hovered = null, selected = null;
  let labelsOn = true;
  let simAlpha = 0;
  let viewAnim = null;
  let filter = 'all', query = '';
  const mouse = { x: -1e4, y: -1e4 };

  // ---------- canvas ----------
  const canvas = $('#graph');
  const ctx = canvas.getContext('2d');

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    W = Math.max(320, r.width); H = Math.max(320, r.height);
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!didInit) { didInit = true; fitView(false); }
  }
  function fitView(animate = true) {
    zoom0 = Math.min(W / 1300, H / 1070) * 0.98;
    if (animate) animateView(zoom0, 0, 0);
    else { zoom = zoom0; panX = 0; panY = 0; }
  }
  function screenRadius(n) { return baseRadius(n) * (0.72 + 0.28 * clamp(zoom / zoom0, 0.45, 2.4)); }
  function toScreen(x, y) { return [W / 2 + panX + x * zoom, H / 2 + panY + y * zoom]; }
  function toWorld(sx, sy) { return [(sx - W / 2 - panX) / zoom, (sy - H / 2 - panY) / zoom]; }

  function animateView(z1, x1, y1, dur = 420) {
    viewAnim = { z0: zoom, x0: panX, y0: panY, z1, x1, y1, t0: performance.now(), dur };
  }
  function stepViewAnim(now) {
    if (!viewAnim) return;
    const k = Math.min(1, (now - viewAnim.t0) / viewAnim.dur);
    const e = 1 - Math.pow(1 - k, 3);
    zoom = viewAnim.z0 + (viewAnim.z1 - viewAnim.z0) * e;
    panX = viewAnim.x0 + (viewAnim.x1 - viewAnim.x0) * e;
    panY = viewAnim.y0 + (viewAnim.y1 - viewAnim.y0) * e;
    if (k >= 1) viewAnim = null;
  }

  function hexA(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  // ---------- физика ----------
  function stepPhysics() {
    const a = simAlpha;
    if (a < 0.0015) { simAlpha = 0; return; }
    const REP = 3000, K = 0.0065, GRAV = 0.0005, DAMP = 0.88, BX_R = 350, BX_L = 520, BY = 405;
    for (let i = 0; i < nodes.length; i++) {
      const A = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const B = nodes[j];
        let dx = B.wx - A.wx, dy = B.wy - A.wy;
        let d2 = dx * dx + dy * dy;
        if (d2 > 420 * 420) continue;
        if (d2 < 4) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 4; }
        const d = Math.sqrt(d2);
        const f = (REP * a) / Math.max(d2, 1100);
        const fx = (dx / d) * f, fy = (dy / d) * f;
        A.vx -= fx; A.vy -= fy; B.vx += fx; B.vy += fy;
      }
    }
    for (const e of edges) {
      const A = e.s, B = e.t;
      const dx = B.wx - A.wx, dy = B.wy - A.wy;
      const d = Math.max(1, Math.hypot(dx, dy));
      const rest = 240 - Math.min(155, (e.weight - 1) * 9);
      const f = K * a * (d - rest);
      const ux = dx / d, uy = dy / d;
      A.vx += ux * f; A.vy += uy * f; B.vx -= ux * f; B.vy -= uy * f;
    }
    for (const n of nodes) {
      if (n.fixed) { n.vx = 0; n.vy = 0; continue; }
      // очень слабое притяжение к центру
      n.vx -= n.wx * GRAV * a; n.vy -= n.wy * GRAV * a;
      // мягкие границы: справа оставляем колонку под изолированные компоненты
      if (n.wx > BX_R) n.vx -= (n.wx - BX_R) * 0.11 * a;
      if (n.wx < -BX_L) n.vx -= (n.wx + BX_L) * 0.11 * a;
      if (n.wy > BY) n.vy -= (n.wy - BY) * 0.11 * a;
      if (n.wy < -BY) n.vy -= (n.wy + BY) * 0.11 * a;
      n.vx *= DAMP; n.vy *= DAMP;
      const sp = Math.hypot(n.vx, n.vy);
      if (sp > 22) { n.vx = (n.vx / sp) * 22; n.vy = (n.vy / sp) * 22; }
      n.wx += n.vx; n.wy += n.vy;
    }
    simAlpha *= 0.991;
  }

  // ---------- отрисовка ----------
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const focus = hovered || selected;
    const focusSet = focus ? focus.neighbors : null;

    // рёбра
    for (const e of edges) {
      const [x1, y1] = toScreen(e.s.wx, e.s.wy);
      const [x2, y2] = toScreen(e.t.wx, e.t.wy);
      if ((x1 < -40 && x2 < -40) || (x1 > W + 40 && x2 > W + 40) || (y1 < -40 && y2 < -40) || (y1 > H + 40 && y2 > H + 40)) continue;
      const active = focus && (e.s === focus || e.t === focus);
      let alpha, lw, color;
      if (focus) {
        if (active) { alpha = 0.85; lw = 1.55; color = '#b8a6ff'; }
        else { alpha = 0.032; lw = 0.8; color = '#b8a6ff'; }
      } else {
        color = '#b9b9cf';
        alpha = (isUncertain(e.s) || isUncertain(e.t)) ? 0.075 : 0.15 + Math.min(0.15, (e.weight || 1) * 0.016);
        lw = 0.9 + Math.min(1.1, Math.log2((e.weight || 1) + 1) * 0.28);
      }
      ctx.strokeStyle = hexA(color, alpha);
      ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }

    // узлы
    const sp = new Map();
    for (const n of nodes) {
      const [sx, sy] = toScreen(n.wx, n.wy);
      sp.set(n.id, { x: sx, y: sy, r: screenRadius(n) });
    }
    const scaleR = 0.72 + 0.28 * clamp(zoom / zoom0, 0.45, 2.4);

    for (const n of drawOrder) {
      const p = sp.get(n.id);
      if (!p || p.x < -60 || p.x > W + 60 || p.y < -60 || p.y > H + 60) continue;
      let alpha = 1;
      if (focus) alpha = (n === focus || focusSet.has(n)) ? 1 : 0.16;
      const r = p.r;

      if (n.category === 'account') {
        if (n.premium) {
          ctx.save();
          ctx.globalAlpha = alpha;
          // внешнее свечение
          ctx.beginPath(); ctx.arc(p.x, p.y, r + 7, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 204, 51, 0.16)'; ctx.fill();
          ctx.shadowColor = 'rgba(255, 204, 51, 0.9)'; ctx.shadowBlur = 20;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = '#ffcc33'; ctx.fill();
          ctx.shadowBlur = 0;
          ctx.lineWidth = 2.2; ctx.strokeStyle = '#fff3c4'; ctx.stroke();
          ctx.beginPath(); ctx.arc(p.x, p.y, r + 4.5, 0, Math.PI * 2);
          ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(255, 204, 51, 0.65)'; ctx.stroke();
          ctx.restore();
        } else {
          ctx.save(); ctx.globalAlpha = alpha;
          ctx.beginPath(); ctx.arc(p.x, p.y, r + 4, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(53, 196, 111, 0.14)'; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = '#35c46f'; ctx.fill();
          ctx.lineWidth = 2; ctx.strokeStyle = '#0d2f1b'; ctx.stroke();
          ctx.restore();
        }
      } else if (isUncertain(n)) {
        ctx.save(); ctx.globalAlpha = alpha;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(140, 146, 158, 0.20)'; ctx.fill();
        ctx.setLineDash([2.5, 2.5]); ctx.lineWidth = 1.3; ctx.strokeStyle = '#8f96a2'; ctx.stroke();
        ctx.restore();
      } else {
        const col = nodeColor(n);
        ctx.save(); ctx.globalAlpha = alpha;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = col; ctx.fill();
        ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(12,12,18,0.9)'; ctx.stroke();
        ctx.restore();
      }

      // обводка выбранного / наведённого
      if (n === selected || n === hovered) {
        ctx.save();
        ctx.beginPath(); ctx.arc(p.x, p.y, r + 4.5, 0, Math.PI * 2);
        ctx.lineWidth = n === selected ? 2 : 1.5;
        ctx.strokeStyle = n === selected ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.55)';
        if (n === selected) { ctx.shadowColor = 'rgba(184,166,255,0.9)'; ctx.shadowBlur = 14; }
        ctx.stroke();
        ctx.restore();
      }
    }

    // подписи
    if (labelsOn) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineJoin = 'round';
      const dimZoom = zoom < zoom0 * 0.72;
      for (const n of nodes) {
        const p = sp.get(n.id);
        if (!p || p.x < -80 || p.x > W + 80 || p.y < -30 || p.y > H + 30) continue;
        const isFocus = n === focus || (focusSet && focusSet.has(n));
        if (isUncertain(n) && dimZoom && !isFocus && n !== selected && n !== hovered) continue;
        if (!labelsOn) continue;
        let alpha = 1;
        if (focus) alpha = (n === focus || focusSet.has(n)) ? 1 : 0.14;
        const account = n.category === 'account';
        const fs = account ? 12.5 : isUncertain(n) ? 10.2 : 11.4;
        const weight = account || n === focus || n === selected || isFocus ? 700 : 600;
        const label = '@' + n.handle + (n.premium ? ' ★' : '');
        let color = account ? (n.premium ? '#ffe89a' : '#c9ffe0') : isUncertain(n) ? '#aab0bc' : '#e7e8f1';
        if (n === focus || n === selected) color = '#ffffff';
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `${weight} ${fs}px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif`;
        const y = p.y - p.r - (account ? 7 : 5);
        ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(17,17,23,0.86)';
        ctx.strokeText(label, p.x, y);
        ctx.fillStyle = color;
        ctx.fillText(label, p.x, y);
        ctx.restore();
      }
    }
  }

  function drawComponents() {
    const iso = (DATA.meta.isolated || []);
    if (!iso.length) return;
    const [dx] = toScreen(440, 0);
    const [, y1] = toScreen(0, -425), [, y2] = toScreen(0, 425);
    ctx.save();
    ctx.setLineDash([4, 8]); ctx.strokeStyle = 'rgba(255,255,255,0.075)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(dx, y1); ctx.lineTo(dx, y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.fillStyle = 'rgba(160,166,180,0.78)';
    iso.forEach((id, idx) => {
      const n = byId.get(id); if (!n) return;
      const [sx, sy] = toScreen(n.wx, n.wy);
      const r = screenRadius(n);
      ctx.fillText(`компонента ${idx + 2} · 1 узел`, sx, sy + r + 15);
    });
    ctx.restore();
  }

  function spin(now) {
    requestAnimationFrame(spin);
    if (simAlpha > 0.0015) stepPhysics();
    stepViewAnim(now || performance.now());
    draw();
    drawComponents();
  }

  function findNodeAt(mx, my) {
    let best = null, bestD = Infinity;
    for (let i = drawOrder.length - 1; i >= 0; i--) {
      const n = drawOrder[i];
      const [sx, sy] = toScreen(n.wx, n.wy);
      const r = screenRadius(n) + 5;
      const d = Math.hypot(mx - sx, my - sy);
      if (d <= r && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }

  // ---------- взаимодействие с canvas ----------
  const pointer = { mode: null, node: null, startX: 0, startY: 0, panX0: 0, panY0: 0, offX: 0, offY: 0, moved: false };
  function localXY(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  canvas.addEventListener('pointerdown', (e) => {
    const [mx, my] = localXY(e);
    const hit = findNodeAt(mx, my);
    viewAnim = null;
    canvas.setPointerCapture(e.pointerId);
    pointer.moved = false; pointer.startX = mx; pointer.startY = my;
    if (hit) {
      pointer.mode = 'node'; pointer.node = hit;
      const [wx, wy] = toWorld(mx, my);
      pointer.offX = hit.wx - wx; pointer.offY = hit.wy - wy;
      hit.fixed = true;
    } else {
      pointer.mode = 'pan'; pointer.node = null;
      pointer.panX0 = panX; pointer.panY0 = panY;
    }
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    const [mx, my] = localXY(e);
    mouse.x = mx; mouse.y = my;
    if (pointer.mode === 'node' && pointer.node) {
      const [wx, wy] = toWorld(mx, my);
      pointer.node.wx = wx + pointer.offX; pointer.node.wy = wy + pointer.offY;
      if (Math.hypot(mx - pointer.startX, my - pointer.startY) > 3) pointer.moved = true;
    } else if (pointer.mode === 'pan') {
      panX = pointer.panX0 + (mx - pointer.startX);
      panY = pointer.panY0 + (my - pointer.startY);
      if (Math.hypot(mx - pointer.startX, my - pointer.startY) > 3) pointer.moved = true;
    } else {
      hovered = findNodeAt(mx, my);
      canvas.style.cursor = hovered ? 'pointer' : 'grab';
    }
  });
  function endPointer(e) {
    const [mx, my] = localXY(e);
    if (pointer.mode === 'node' && pointer.node) {
      const n = pointer.node;
      if (!pointer.moved) {
        n.fixed = n.degree === 0;
        selectNode(n);
      } else {
        n.fixed = n.degree === 0;
        simAlpha = Math.max(simAlpha, 0.22);
      }
    } else if (pointer.mode === 'pan' && !pointer.moved) {
      selectNode(null);
    }
    pointer.mode = null; pointer.node = null;
    canvas.classList.remove('dragging');
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', () => { pointer.mode = null; pointer.node = null; canvas.classList.remove('dragging'); });
  canvas.addEventListener('pointerleave', () => { hovered = null; mouse.x = -1e4; mouse.y = -1e4; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [mx, my] = localXY(e);
    const [wx, wy] = toWorld(mx, my);
    const nz = clamp(zoom * Math.exp(-e.deltaY * 0.0013), zoom0 * 0.34, zoom0 * 7.5);
    panX = mx - W / 2 - wx * nz;
    panY = my - H / 2 - wy * nz;
    zoom = nz; viewAnim = null;
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => { if (!findNodeAt(...localXY(e))) fitView(true); });

  function zoomCenter(factor) {
    const nz = clamp(zoom * factor, zoom0 * 0.34, zoom0 * 7.5);
    const k = nz / zoom;
    panX = (W / 2 + panX - W / 2) * k; panY = (H / 2 + panY - H / 2) * k;
    zoom = nz; viewAnim = null;
  }
  function focusNode(n, openDetails = true) {
    const offX = openDetails ? -Math.min(180, W * 0.16) : 0;
    const z = Math.max(zoom, zoom0 * 1.02);
    const px = W / 2 + offX - W / 2 - n.wx * z;
    const py = H / 2 + 10 - H / 2 - n.wy * z;
    animateView(z, px, py, 460);
  }

  // ---------- UI: список ----------
  const listEl = $('#list'), chipsEl = $('#chips'), detailsEl = $('#details');
  const counts = { all: nodes.length, account: 0, sure: 0, uncertain: 0 };
  nodes.forEach((n) => { counts[n.status]++; });
  const CHIPS = [
    ['all', 'Все', null],
    ['account', 'Аккаунты', '#35c46f'],
    ['sure', 'Уверенные', '#4da3ff'],
    ['uncertain', 'Спорные', '#8a919c'],
  ];
  function renderChips() {
    chipsEl.innerHTML = CHIPS.map(([id, label, col]) =>
      `<button class="chip ${filter === id ? 'active' : ''}" data-filter="${id}">${col ? `<span class="dot" style="background:${col}"></span>` : ''}${label}<span class="cnt">${counts[id]}</span></button>`
    ).join('');
  }
  function matches(n) {
    if (filter !== 'all' && n.status !== filter) return false;
    if (!query) return true;
    const hay = (n.handle + ' ' + (n.title || '') + ' ' + (n.evidence || '') + ' ' + (CAT_RU[n.category] || '')).toLowerCase();
    return query.split(/\s+/).every((w) => hay.includes(w));
  }
  function itemHTML(n) {
    const active = selected === n ? 'active' : '';
    const unc = isUncertain(n) ? 'uncertain' : '';
    const dot = `<span class="dot" style="background:${nodeColor(n)}"></span>`;
    const subs = n.subs ? `${esc(n.subs)} подп.` : '';
    let badge = '';
    if (n.category === 'account') badge = n.premium ? '<span class="badge premium">★ PREMIUM</span>' : '<span class="badge account">АККАУНТ</span>';
    else if (n.status === 'sure') badge = '<span class="badge sure">УВЕРЕН</span>';
    else badge = '<span class="badge uncertain">СПОРНЫЙ</span>';
    return `<div class="item ${unc} ${active}" data-id="${esc(n.id)}" title="${esc(n.title || n.handle)}">
      <span class="dot-wrap">${dot}</span>
      <span class="txt"><span class="h">@${esc(n.handle)}${n.premium ? '<span class="star">★</span>' : ''}</span><span class="t">${esc(n.title || '—')}</span></span>
      <span class="side"><span class="subs">${subs}</span>${badge}</span>
    </div>`;
  }
  function renderList() {
    const shown = nodes.filter(matches);
    let html = '';
    if (filter === 'all') {
      const groups = [
        ['account', 'Личные аккаунты'],
        ['sure', 'Уверенные каналы'],
        ['uncertain', 'Спорные / есть утверждения'],
      ];
      for (const [st, title] of groups) {
        const arr = shown.filter((n) => n.status === st);
        if (!arr.length) continue;
        html += `<div class="list-section">${title} · ${arr.length}</div>` + arr.map(itemHTML).join('');
      }
    } else {
      html = shown.map(itemHTML).join('');
    }
    listEl.innerHTML = html || '<div class="empty">Ничего не найдено.<br>Попробуй другой запрос или фильтр.</div>';
    $('#listCount').textContent = `Показано ${shown.length} из ${nodes.length}`;
  }
  function renderLegend() {
    const cnt = { main: 0, persona: 0, 'mathin-family': 0, club: 0, alias: 0, isolated: 0, uncertain: 0 };
    nodes.forEach((n) => { if (cnt[n.category] !== undefined) cnt[n.category]++; });
    const rows = [
      `<div class="lg-row" data-cat="account"><span class="lg-dot" style="background:#35c46f"></span>Личные аккаунты<span class="lg-cnt">4</span></div>`,
      `<div class="lg-row" data-cat="premium"><span class="lg-diamond"></span>@i2048 — Premium (предп.)<span class="lg-cnt">1</span></div>`,
      `<div class="lg-sep"></div><div class="lg-title">Каналы (уверенные · ${nodes.filter((n) => n.status === 'sure').length})</div>`,
      `<div class="lg-row" data-cat="main"><span class="lg-dot" style="background:${CAT_COLORS.main}"></span>Основные<span class="lg-cnt">${cnt.main}</span></div>`,
      `<div class="lg-row" data-cat="persona"><span class="lg-dot" style="background:${CAT_COLORS.persona}"></span>Персоны<span class="lg-cnt">${cnt.persona}</span></div>`,
      `<div class="lg-row" data-cat="mathin-family"><span class="lg-dot" style="background:${CAT_COLORS['mathin-family']}"></span>mathin* / Math474<span class="lg-cnt">${cnt['mathin-family']}</span></div>`,
      `<div class="lg-row" data-cat="club"><span class="lg-dot" style="background:${CAT_COLORS.club}"></span>«Матклуб»<span class="lg-cnt">${cnt.club}</span></div>`,
      `<div class="lg-row" data-cat="alias"><span class="lg-dot" style="background:${CAT_COLORS.alias}"></span>Алиасы<span class="lg-cnt">${cnt.alias}</span></div>`,
      `<div class="lg-row" data-cat="isolated"><span class="lg-dot" style="background:${CAT_COLORS.isolated}"></span>Изолированные<span class="lg-cnt">${cnt.isolated}</span></div>`,
      `<div class="lg-row" data-cat="uncertain"><span class="lg-hollow"></span>Спорные / с утверждениями<span class="lg-cnt">${cnt.uncertain}</span></div>`,
    ];
    $('#legend').innerHTML = rows.join('');
  }

  // ---------- детали ----------
  function renderDetails(n) {
    if (!n) { detailsEl.hidden = true; detailsEl.innerHTML = ''; return; }
    detailsEl.hidden = false;
    const color = nodeColor(n);
    const isAcc = n.category === 'account';
    const badges = [];
    if (isAcc) {
      badges.push(n.premium ? '<span class="d-badge gold">★ Premium (предположительно)</span>' : '<span class="d-badge green">личный аккаунт</span>');
    } else {
      badges.push(n.status === 'sure' ? '<span class="d-badge green">уверенный канал</span>' : '<span class="d-badge">спорный / есть утверждение</span>');
      badges.push(`<span class="d-badge purple">${esc(CAT_RU[n.category] || n.category)}</span>`);
    }
    const links = (n.evidence_links || []).map((u) =>
      `<a class="d-link" href="${esc(u)}" target="_blank" rel="noopener"><span>${esc(u.replace('https://t.me/', 't.me/'))}</span><span class="arrow">↗</span></a>`
    ).join('');
    const linksBlock = links || '<div class="d-note">Прямых ссылок на сообщения нет — только утверждение/упоминание в переписке каналов.</div>';
    const grid = isAcc ? '' : `<div class="d-grid">
        <div class="d-cell"><div class="k">Подписчики</div><div class="v">${esc(fmtSubs(n.subs))}</div></div>
        <div class="d-cell"><div class="k">Создан</div><div class="v">${esc((n.created || '').slice(0, 10) || '—')}</div></div>
        <div class="d-cell"><div class="k">Постов в дампе</div><div class="v">${n.posts ? n.posts.toLocaleString('ru-RU') : '—'}</div></div>
        <div class="d-cell"><div class="k">Связей в графе</div><div class="v">${n.degree}</div></div>
      </div>`;
    detailsEl.innerHTML = `
      <div class="d-head">
        <div class="d-orb" style="background:${color}">${isAcc ? (n.premium ? '★' : '@') : ''}</div>
        <div class="d-title-wrap">
          <div class="d-handle">@${esc(n.handle)}</div>
          <div class="d-title">${esc(n.title || '')}</div>
        </div>
        <button class="d-close" title="Закрыть (Esc)">✕</button>
      </div>
      <div class="d-body">
        <div class="d-badges">${badges.join('')}</div>
        ${grid}
        <div class="d-section-title">Доказательство / утверждение</div>
        <div class="d-evidence">${esc(n.evidence || 'Нет описания.')}</div>
        <div class="d-section-title">Ссылки на сообщения</div>
        <div class="d-links">${linksBlock}</div>
        <div class="d-actions">
          <a class="d-btn" href="${esc(n.url)}" target="_blank" rel="noopener">Открыть в Telegram ↗</a>
          <button class="d-btn ghost" id="dFocusBtn" title="Центрировать на графе">Найти на графе</button>
        </div>
        <div class="d-note">${isAcc ? 'Личный аккаунт автора (не канал).' : (n.status === 'uncertain' ? 'Спорный: канал существует, но его принадлежность автору не подтверждена однозначно.' : 'Уверенный канал: принадлежность подтверждена постами/репостами/био связанных каналов.')}</div>
      </div>`;
    detailsEl.querySelector('.d-close').onclick = () => selectNode(null);
    const fb = detailsEl.querySelector('#dFocusBtn');
    if (fb) fb.onclick = () => focusNode(n, true);
  }

  function selectNode(n, opts = {}) {
    selected = n;
    renderDetails(n);
    renderList();
    if (n && opts.focus) focusNode(n, true);
  }

  // ---------- обработчики UI ----------
  chipsEl.addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    filter = b.dataset.filter; renderChips(); renderList();
  });
  listEl.addEventListener('click', (e) => {
    const it = e.target.closest('.item'); if (!it) return;
    const n = byId.get(it.dataset.id); if (!n) return;
    selectNode(n, { focus: true });
  });
  $('#legend').addEventListener('click', (e) => {
    const row = e.target.closest('.lg-row'); if (!row) return;
    const cat = row.dataset.cat;
    if (cat === 'account') filter = 'account';
    else if (cat === 'uncertain') filter = 'uncertain';
    else if (cat === 'premium') { filter = 'all'; query = 'i2048'; $('#search').value = 'i2048'; }
    else { filter = 'all'; renderLegend(); renderChips(); return; }
    renderChips(); renderList();
  });
  $('#search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); renderList(); });
  $('#btnZoomIn').onclick = () => zoomCenter(1.28);
  $('#btnZoomOut').onclick = () => zoomCenter(1 / 1.28);
  $('#btnFit').onclick = () => fitView(true);
  $('#btnLabels').onclick = (e) => { labelsOn = !labelsOn; e.currentTarget.classList.toggle('on', labelsOn); };
  $('#btnReheat').onclick = () => {
    for (const n of nodes) {
      if (n.fixed) continue;
      n.wx = -100 + (Math.random() - 0.5) * 720; n.wy = (Math.random() - 0.5) * 560;
    }
    simAlpha = 1;
  };
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') selectNode(null); });
  window.addEventListener('resize', () => { resize(); });
  $('#mobileMenu').onclick = () => { $('#sidebar').classList.add('open'); $('#backdrop').classList.add('show'); };
  $('#sidebarClose').onclick = () => { $('#sidebar').classList.remove('open'); $('#backdrop').classList.remove('show'); };
  $('#backdrop').onclick = () => { $('#sidebar').classList.remove('open'); $('#backdrop').classList.remove('show'); };

  // ---------- старт ----------
  function initUI() {
    const m = DATA.meta;
    $('#statsLine').textContent = `${m.counts.nodes} узлов · ${m.counts.edges} связей · ${m.counts.accounts} аккаунта · ${m.counts.sure} уверенных · ${m.counts.uncertain} спорных`;
    $('#viewStats').textContent = `${m.counts.nodes} узлов · ${m.counts.edges} рёбер · ${m.components ? m.components.length : 4} компоненты связности (${m.components ? m.components.join(' + ') : '82 + 1 + 1 + 1'})`;
    if (m.github) { const g = $('#btnGithub'); g.hidden = false; g.href = m.github; }
    renderChips(); renderList(); renderLegend();
  }

  // фоновая сетка точек (лёгкая, в стиле Obsidian graph)
  function drawDotsGrid() {
    // вызывается перед draw в spin через полупрозрачные слои canvas не нужно; пропускаем
  }

  initUI();
  resize();
  requestAnimationFrame(spin);
})();
