/* Граф каналов @mathin2049 — острова-кластеры, hover по ребру = доказательства, клик по группе = подсветка */
(() => {
  'use strict';
  const DATA = window.GRAPH_DATA;
  if (!DATA) { document.body.innerHTML = '<p style="color:#fff;padding:24px">Нет data.js</p>'; return; }

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const CAT_COLORS = { main: '#ff5d6c', persona: '#b07cff', 'mathin-family': '#4da3ff', club: '#2ec4b6', alias: '#ff9f43', isolated: '#e8e8f0', uncertain: '#8a919c' };
  const CAT_RU = { main: 'основные', persona: 'персоны (Галуа/Дуров/Риман)', 'mathin-family': 'mathin* / Math474', club: '«матклуб»', alias: 'алиасы', isolated: 'изолированный', uncertain: 'спорный / есть утверждение', account: 'личный аккаунт' };

  function nodeColor(n) { return n.category === 'account' ? (n.premium ? '#ffcc33' : '#35c46f') : (CAT_COLORS[n.category] || '#999'); }
  const isUncertain = (n) => n.status === 'uncertain';

  // ---------- модель ----------
  const nodes = DATA.nodes.map((n, i) => ({ ...n, idx: i, wx: n.x, wy: n.y, vx: 0, vy: 0, fixed: false, degree: 0, neighbors: new Set(), edges: [], ccx: 0, ccy: 0, cr: 60 }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = DATA.edges.map((e) => { const s = byId.get(e.a), t = byId.get(e.b); return s && t ? { a: e.a, b: e.b, s, t, weight: e.weight || 1, evidence: e.evidence || [] } : null; }).filter(Boolean);
  edges.forEach((e) => { e.s.neighbors.add(e.t); e.t.neighbors.add(e.s); e.s.edges.push(e); e.t.edges.push(e); });
  nodes.forEach((n) => { n.degree = n.neighbors.size; if (n.degree === 0) n.fixed = true; });

  const clusters = (DATA.clusters || []).map((c) => ({ ...c, members: new Set(c.nodes) }));
  const clusterById = new Map(clusters.map((c) => [c.id, c]));
  nodes.forEach((n) => { const c = clusterById.get(n.cluster); if (c) { n.ccx = c.center[0]; n.ccy = c.center[1]; n.cr = c.radius; } });

  function layoutClustersAndNodes() {
    const MIN_NODE_GAP = 54;
    for (const c of clusters) {
      const members = nodes.filter((n) => n.cluster === c.id);
      if (!members.length) continue;
      // Sort by importance: accounts/main first, then higher degree, then handle
      members.sort((a, b) => {
        const ra = a.category === 'account' ? 3 : a.category === 'main' ? 2 : isUncertain(a) ? 0 : 1;
        const rb = b.category === 'account' ? 3 : b.category === 'main' ? 2 : isUncertain(b) ? 0 : 1;
        return rb - ra || b.degree - a.degree || a.handle.localeCompare(b.handle);
      });

      if (members.length === 1) {
        c.radius = Math.max(c.radius || 52, 52);
        members[0].wx = c.center[0];
        members[0].wy = c.center[1];
        continue;
      }

      // Concentric ring layout with guaranteed spacing
      const rings = [];
      let idx = 0;
      if (members.length >= 6) {
        rings.push({ r: 0, items: [members[idx++]] });
      }
      let ringIdx = 1;
      while (idx < members.length) {
        const r = ringIdx * MIN_NODE_GAP;
        const cap = Math.max(4, Math.floor((2 * Math.PI * r) / MIN_NODE_GAP));
        const items = members.slice(idx, idx + cap);
        rings.push({ r, items });
        idx += items.length;
        ringIdx++;
      }
      const maxR = rings[rings.length - 1].r;
      c.radius = Math.max(c.radius || 60, maxR + 38);

      for (let ri = 0; ri < rings.length; ri++) {
        const ring = rings[ri];
        if (ring.r === 0) {
          ring.items[0].wx = c.center[0];
          ring.items[0].wy = c.center[1];
        } else {
          const offset = (ri % 2) * (Math.PI / ring.items.length);
          for (let k = 0; k < ring.items.length; k++) {
            const ang = offset + (k / ring.items.length) * Math.PI * 2 - Math.PI / 2;
            ring.items[k].wx = c.center[0] + Math.cos(ang) * ring.r;
            ring.items[k].wy = c.center[1] + Math.sin(ang) * ring.r;
          }
        }
      }
    }

    // Separate overlapping cluster islands
    for (let iter = 0; iter < 60; iter++) {
      let moved = false;
      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          const A = clusters[i], B = clusters[j];
          let dx = B.center[0] - A.center[0], dy = B.center[1] - A.center[1];
          let d = Math.hypot(dx, dy);
          const minD = A.radius + B.radius + 46;
          if (d < minD) {
            if (d < 1) { dx = 1; dy = 0; d = 1; }
            const push = (minD - d) * 0.5;
            const ux = dx / d, uy = dy / d;
            A.center[0] -= ux * push; A.center[1] -= uy * push;
            B.center[0] += ux * push; B.center[1] += uy * push;
            moved = true;
          }
        }
      }
      if (!moved) break;
    }

    // Sync node cluster centers & positions after island separation
    for (const c of clusters) {
      const members = nodes.filter((n) => n.cluster === c.id);
      if (!members.length) continue;
      const oldCx = members.reduce((s, n) => s + n.wx, 0) / members.length;
      const oldCy = members.reduce((s, n) => s + n.wy, 0) / members.length;
      const shiftX = c.center[0] - oldCx, shiftY = c.center[1] - oldCy;
      for (const n of members) {
        n.ccx = c.center[0]; n.ccy = c.center[1]; n.cr = c.radius;
        n.wx += shiftX; n.wy += shiftY;
        n.vx = 0; n.vy = 0;
      }
    }
  }

  const drawOrder = [...nodes].sort((a, b) => { const rank = (n) => (n.category === 'account' ? 3 : n.status === 'uncertain' ? 0 : n.category === 'isolated' ? 1 : 2); return rank(a) - rank(b) || baseRadius(a) - baseRadius(b); });
  function baseRadius(n) {
    if (n.category === 'account') return n.premium ? 13 : 10;
    if (isUncertain(n)) return 4.0 + Math.min(3, Math.sqrt(n.degree) * 1.0);
    let r = 5.4 + Math.min(7.5, Math.sqrt(n.degree) * 1.9);
    if ((n.posts || 0) > 1000) r += 1.1;
    return r;
  }

  // ---------- состояние ----------
  let W = 0, H = 0, DPR = 1;
  let zoom = 1, panX = 0, panY = 0, zoom0 = 1, didInit = false;
  let hovered = null, selected = null, selectedCluster = null, hoveredEdge = null;
  let labelsOn = true, simAlpha = 0, viewAnim = null;
  let filter = 'all', query = '';
  const bounds = DATA.meta.bounds || [-520, 520, -520, 520];
  layoutClustersAndNodes();
  if (clusters.length) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of clusters) {
      minX = Math.min(minX, c.center[0] - c.radius);
      maxX = Math.max(maxX, c.center[0] + c.radius);
      minY = Math.min(minY, c.center[1] - c.radius);
      maxY = Math.max(maxY, c.center[1] + c.radius);
    }
    bounds[0] = minX; bounds[1] = maxX; bounds[2] = minY; bounds[3] = maxY;
  }

  // ---------- canvas ----------
  const canvas = $('#graph');
  const ctx = canvas.getContext('2d');
  const tooltip = $('#tooltip');

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    W = Math.max(320, r.width); H = Math.max(320, r.height);
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!didInit) { didInit = true; fitView(false); }
  }
  function worldW() { return (bounds[1] - bounds[0]) + 260; }
  function worldH() { return (bounds[3] - bounds[2]) + 220; }
  function fitView(animate = true) {
    zoom0 = clamp(Math.min(W / worldW(), H / worldH()), 0.25, 1.6);
    const cx = (bounds[0] + bounds[1]) / 2, cy = (bounds[2] + bounds[3]) / 2;
    const z = zoom0;
    if (animate) animateView(z, -cx * z, -cy * z);
    else { zoom = z; panX = -cx * z; panY = -cy * z; }
  }
  function screenRadius(n) { return baseRadius(n) * (0.72 + 0.28 * clamp(zoom / zoom0, 0.45, 2.4)); }
  function toScreen(x, y) { return [W / 2 + panX + x * zoom, H / 2 + panY + y * zoom]; }
  function toWorld(sx, sy) { return [(sx - W / 2 - panX) / zoom, (sy - H / 2 - panY) / zoom]; }
  function animateView(z1, x1, y1, dur = 420) { viewAnim = { z0: zoom, x0: panX, y0: panY, z1, x1, y1, t0: performance.now(), dur }; }
  function stepViewAnim(now) {
    if (!viewAnim) return;
    const k = Math.min(1, (now - viewAnim.t0) / viewAnim.dur), e = 1 - Math.pow(1 - k, 3);
    zoom = viewAnim.z0 + (viewAnim.z1 - viewAnim.z0) * e;
    panX = viewAnim.x0 + (viewAnim.x1 - viewAnim.x0) * e;
    panY = viewAnim.y0 + (viewAnim.y1 - viewAnim.y0) * e;
    if (k >= 1) viewAnim = null;
  }
  function hexA(hex, a) { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }

  // ---------- физика (острова сохраняются) ----------
  function stepPhysics() {
    const a = simAlpha;
    if (a < 0.0015) { simAlpha = 0; return; }
    const REP = 1500, K = 0.006, GRAV = 0.00012, CGRAV = 0.02, DAMP = 0.87;
    for (let i = 0; i < nodes.length; i++) {
      const A = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const B = nodes[j];
        let dx = B.wx - A.wx, dy = B.wy - A.wy, d2 = dx * dx + dy * dy;
        if (d2 > 480 * 480) continue;
        if (d2 < 4) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 4; }
        const d = Math.sqrt(d2);
        const f = (REP * a) / Math.max(d2, 900);
        const fx = (dx / d) * f, fy = (dy / d) * f;
        A.vx -= fx; A.vy -= fy; B.vx += fx; B.vy += fy;
      }
    }
    for (const e of edges) {
      const A = e.s, B = e.t;
      const dx = B.wx - A.wx, dy = B.wy - A.wy;
      const d = Math.max(1, Math.hypot(dx, dy));
      const rest = 130 - Math.min(62, e.weight * 5);
      const f = K * a * (d - rest);
      const ux = dx / d, uy = dy / d;
      A.vx += ux * f; A.vy += uy * f; B.vx -= ux * f; B.vy -= uy * f;
    }
    for (const n of nodes) {
      if (n.fixed) { n.vx = 0; n.vy = 0; continue; }
      n.vx += (n.ccx - n.wx) * CGRAV * a; n.vy += (n.ccy - n.wy) * CGRAV * a;
      n.vx -= n.wx * GRAV * a; n.vy -= n.wy * GRAV * a;
      n.vx *= DAMP; n.vy *= DAMP;
      const sp = Math.hypot(n.vx, n.vy);
      if (sp > 20) { n.vx = (n.vx / sp) * 20; n.vy = (n.vy / sp) * 20; }
      n.wx += n.vx; n.wy += n.vy;
      // Keep inside cluster island
      const dc = Math.hypot(n.wx - n.ccx, n.wy - n.ccy);
      const maxR = Math.max(16, (n.cr || 60) - 22);
      if (dc > maxR) {
        n.wx = n.ccx + ((n.wx - n.ccx) / dc) * maxR;
        n.wy = n.ccy + ((n.wy - n.ccy) / dc) * maxR;
      }
    }
    // Enforce minimum node-to-node spacing
    const MIN_DIST = 42;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const A = nodes[i], B = nodes[j];
        const dx = B.wx - A.wx, dy = B.wy - A.wy;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < MIN_DIST) {
          const push = (MIN_DIST - d) * 0.35;
          const ux = dx / d, uy = dy / d;
          if (!A.fixed) { A.wx -= ux * push; A.wy -= uy * push; }
          if (!B.fixed) { B.wx += ux * push; B.wy += uy * push; }
        }
      }
    }
    simAlpha *= 0.99;
  }

  // ---------- отрисовка ----------
  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Subtle background dot grid
    const gridStep = 44 * zoom;
    if (gridStep >= 14) {
      const ox = ((W / 2 + panX) % gridStep + gridStep) % gridStep;
      const oy = ((H / 2 + panY) % gridStep + gridStep) % gridStep;
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      for (let gx = ox; gx < W; gx += gridStep) {
        for (let gy = oy; gy < H; gy += gridStep) {
          ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
        }
      }
    }

    // фон кластеров (острова)
    for (const c of clusters) {
      const [cx, cy] = toScreen(c.center[0], c.center[1]);
      const cr = c.radius * zoom;
      if (cx < -cr - 40 || cx > W + cr + 40 || cy < -cr - 40 || cy > H + cr + 40) continue;
      const sel = selectedCluster === c;
      const focus = selectedCluster || hovered || selected;
      let alpha = focus ? (sel ? 0.22 : 0.04) : 0.11;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, cr * 0.1, cx, cy, cr);
      grad.addColorStop(0, hexA(c.color, alpha * 1.35));
      grad.addColorStop(1, hexA(c.color, alpha * 0.45));
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fillStyle = grad; ctx.fill();
      ctx.lineWidth = sel ? 2.2 : 1.1;
      ctx.strokeStyle = sel ? hexA(c.color, 0.92) : hexA(c.color, 0.30);
      ctx.setLineDash(sel ? [] : [5, 5]);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }

    const focusNode = hovered || selected;
    const focusSet = focusNode ? focusNode.neighbors : null;
    const clusterSelSet = selectedCluster ? selectedCluster.members : null;

    function dimOf(n) {
      if (selectedCluster) return clusterSelSet.has(n) ? 1 : 0.10;
      if (focusNode) return (n === focusNode || focusSet.has(n)) ? 1 : 0.13;
      return 1;
    }

    // рёбра
    for (const e of edges) {
      const [x1, y1] = toScreen(e.s.wx, e.s.wy);
      const [x2, y2] = toScreen(e.t.wx, e.t.wy);
      if ((x1 < -40 && x2 < -40) || (x1 > W + 40 && x2 > W + 40) || (y1 < -40 && y2 < -40) || (y1 > H + 40 && y2 > H + 40)) continue;
      const isHover = e === hoveredEdge;
      const active = focusNode && (e.s === focusNode || e.t === focusNode);
      const inCluster = clusterSelSet && clusterSelSet.has(e.s) && clusterSelSet.has(e.t);
      let alpha, lw, color;
      if (isHover) { alpha = 0.95; lw = 2.0; color = '#ffd24a'; }
      else if (selectedCluster) { if (inCluster) { alpha = 0.5; lw = 1.1; color = '#b9b9cf'; } else { alpha = 0.02; lw = 0.7; color = '#b9b9cf'; } }
      else if (focusNode) { if (active) { alpha = 0.8; lw = 1.4; color = '#b8a6ff'; } else { alpha = 0.03; lw = 0.7; color = '#b8a6ff'; } }
      else { color = '#b9b9cf'; alpha = (isUncertain(e.s) || isUncertain(e.t)) ? 0.07 : 0.14 + Math.min(0.14, (e.weight || 1) * 0.015); lw = 0.8 + Math.min(1.0, Math.log2((e.weight || 1) + 1) * 0.25); }
      ctx.strokeStyle = hexA(color, alpha);
      ctx.lineWidth = lw;
      ctx.beginPath();
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const dx = x2 - x1, dy = y2 - y1;
      const cpx = mx - dy * 0.08, cpy = my + dx * 0.08;
      ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cpx, cpy, x2, y2); ctx.stroke();
    }

    // узлы
    const sp = new Map();
    for (const n of nodes) { const [sx, sy] = toScreen(n.wx, n.wy); sp.set(n.id, { x: sx, y: sy, r: screenRadius(n) }); }
    for (const n of drawOrder) {
      const p = sp.get(n.id);
      if (!p || p.x < -60 || p.x > W + 60 || p.y < -60 || p.y > H + 60) continue;
      const alpha = dimOf(n);
      const r = p.r;
      ctx.save(); ctx.globalAlpha = alpha;
      if (n.category === 'account') {
        if (n.premium) {
          ctx.beginPath(); ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,204,51,0.16)'; ctx.fill();
          ctx.shadowColor = 'rgba(255,204,51,0.9)'; ctx.shadowBlur = 18;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = '#ffcc33'; ctx.fill();
          ctx.shadowBlur = 0; ctx.lineWidth = 2; ctx.strokeStyle = '#fff3c4'; ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(p.x, p.y, r + 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(53,196,111,0.14)'; ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = '#35c46f'; ctx.fill();
          ctx.lineWidth = 2; ctx.strokeStyle = '#0d2f1b'; ctx.stroke();
        }
      } else if (isUncertain(n)) {
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = 'rgba(140,146,158,0.22)'; ctx.fill();
        ctx.setLineDash([2.5, 2.5]); ctx.lineWidth = 1.3; ctx.strokeStyle = '#8f96a2'; ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = nodeColor(n); ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(12,12,18,0.9)'; ctx.stroke();
      }
      ctx.restore();
      if (n === selected || n === hovered) {
        ctx.save(); ctx.beginPath(); ctx.arc(p.x, p.y, r + 4.5, 0, Math.PI * 2);
        ctx.lineWidth = n === selected ? 2 : 1.5; ctx.strokeStyle = n === selected ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.55)';
        if (n === selected) { ctx.shadowColor = 'rgba(184,166,255,0.9)'; ctx.shadowBlur = 14; }
        ctx.stroke(); ctx.restore();
      }
    }

    // подписи кластеров
    if (labelsOn) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineJoin = 'round';
      for (const c of clusters) {
        const [cx, cy] = toScreen(c.center[0], c.center[1]);
        if (cx < -80 || cx > W + 80 || cy < -40 || cy > H + 40) continue;
        const sel = selectedCluster === c;
        ctx.save();
        ctx.globalAlpha = (selectedCluster || focusNode) ? (sel ? 1 : 0.25) : 0.95;
        ctx.font = '700 11.5px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
        const y = cy - c.radius * zoom - 10;
        const tw = ctx.measureText(c.label).width;
        const pw = tw + 16, ph = 20, px = cx - pw / 2, py = y - ph + 4;
        ctx.fillStyle = sel ? hexA(c.color, 0.32) : 'rgba(17,17,24,0.88)';
        ctx.strokeStyle = sel ? hexA(c.color, 0.95) : hexA(c.color, 0.45);
        ctx.lineWidth = sel ? 1.5 : 1;
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, 10);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = sel ? '#ffffff' : hexA(c.color, 1);
        ctx.fillText(c.label, cx, y);
        ctx.restore();
      }
      // подписи узлов (LOD + collision avoidance)
      const showAll = zoom >= zoom0 * 0.62;
      const placedBoxes = [];
      const prioritized = [...nodes].sort((a, b) => {
        const pa = (a === focusNode || a === selected || a === hovered) ? 4 : a.category === 'account' ? 3 : a.category === 'main' ? 2 : isUncertain(a) ? 0 : 1;
        const pb = (b === focusNode || b === selected || b === hovered) ? 4 : b.category === 'account' ? 3 : b.category === 'main' ? 2 : isUncertain(b) ? 0 : 1;
        return pb - pa || b.degree - a.degree;
      });
      for (const n of prioritized) {
        const p = sp.get(n.id);
        if (!p || p.x < -80 || p.x > W + 80 || p.y < -30 || p.y > H + 30) continue;
        const isFocus = n === focusNode || (focusSet && focusSet.has(n));
        if (!showAll && !isFocus && n !== selected && n !== hovered && n.category !== 'account') continue;
        const account = n.category === 'account';
        const fs = account ? 12 : isUncertain(n) ? 9.8 : 10.8;
        const weight = account || n === focusNode || n === selected || isFocus ? 700 : 600;
        const label = '@' + n.handle + (n.premium ? ' ★' : '');
        ctx.font = `${weight} ${fs}px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif`;
        const tw = ctx.measureText(label).width;
        const y = p.y - p.r - (account ? 6 : 5);
        const box = { x1: p.x - tw / 2 - 4, y1: y - fs - 2, x2: p.x + tw / 2 + 4, y2: y + 2 };
        const mustShow = n === focusNode || n === selected || n === hovered || isFocus || account;
        if (!mustShow && placedBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2))) continue;
        placedBoxes.push(box);
        let color = account ? (n.premium ? '#ffe89a' : '#c9ffe0') : isUncertain(n) ? '#aab0bc' : '#e7e8f1';
        if (n === focusNode || n === selected) color = '#ffffff';
        ctx.save();
        ctx.globalAlpha = dimOf(n) * 1;
        ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(17,17,23,0.88)';
        ctx.strokeText(label, p.x, y);
        ctx.fillStyle = color; ctx.fillText(label, p.x, y);
        ctx.restore();
      }
    }
  }

  function spin(now) {
    requestAnimationFrame(spin);
    if (simAlpha > 0.0015) stepPhysics();
    stepViewAnim(now || performance.now());
    draw();
  }

  function findNodeAt(mx, my) {
    let best = null, bestD = Infinity;
    for (let i = drawOrder.length - 1; i >= 0; i--) {
      const n = drawOrder[i];
      const [sx, sy] = toScreen(n.wx, n.wy);
      const d = Math.hypot(mx - sx, my - sy);
      if (d <= screenRadius(n) + 5 && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }
  function findEdgeAt(mx, my) {
    let best = null, bestD = 7;
    for (const e of edges) {
      const [x1, y1] = toScreen(e.s.wx, e.s.wy), [x2, y2] = toScreen(e.t.wx, e.t.wy);
      const L2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
      let t = L2 ? ((mx - x1) * (x2 - x1) + (my - y1) * (y2 - y1)) / L2 : 0;
      t = clamp(t, 0, 1);
      const d = Math.hypot(mx - (x1 + t * (x2 - x1)), my - (y1 + t * (y2 - y1)));
      if (d < bestD) { best = e; bestD = d; }
    }
    return best;
  }
  function findClusterAt(mx, my) {
    const [wx, wy] = toWorld(mx, my);
    for (const c of clusters) {
      if (c.nodes.length <= 1) continue;
      const d = Math.hypot(wx - c.center[0], wy - c.center[1]);
      if (d <= c.radius * 1.0) return c;
    }
    return null;
  }

  // ---------- tooltip ----------
  function showEdgeTooltip(e, mx, my) {
    if (!e || !e.evidence.length) { tooltip.hidden = true; return; }
    const links = e.evidence.slice(0, 4).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace('https://t.me/', 't.me/'))}</a>`).join('');
    tooltip.innerHTML = `<div class="tt-title">@${esc(e.s.handle)} ↔ @${esc(e.t.handle)} — доказательства</div>${links}${e.evidence.length > 4 ? `<div class="tt-more">и ещё ${e.evidence.length - 4}…</div>` : ''}`;
    tooltip.hidden = false;
    const r = canvas.parentElement.getBoundingClientRect();
    tooltip.style.left = clamp(mx + 16, 4, r.width - 240) + 'px';
    tooltip.style.top = clamp(my + 12, 4, r.height - 120) + 'px';
  }

  // ---------- взаимодействие ----------
  const pointer = { mode: null, node: null, startX: 0, startY: 0, panX0: 0, panY0: 0, offX: 0, offY: 0, moved: false };
  function localXY(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  canvas.addEventListener('pointerdown', (e) => {
    const [mx, my] = localXY(e);
    viewAnim = null;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointer.moved = false; pointer.startX = mx; pointer.startY = my;
    const hit = findNodeAt(mx, my);
    if (hit) {
      pointer.mode = 'node'; pointer.node = hit;
      const [wx, wy] = toWorld(mx, my);
      pointer.offX = hit.wx - wx; pointer.offY = hit.wy - wy;
      hit.fixed = true;
    } else if (hoveredEdge) {
      pointer.mode = 'edge';
    } else {
      pointer.mode = 'pan'; pointer.panX0 = panX; pointer.panY0 = panY;
    }
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    const [mx, my] = localXY(e);
    if (pointer.mode === 'node' && pointer.node) {
      const [wx, wy] = toWorld(mx, my);
      pointer.node.wx = wx + pointer.offX; pointer.node.wy = wy + pointer.offY;
      if (Math.hypot(mx - pointer.startX, my - pointer.startY) > 3) pointer.moved = true;
    } else if (pointer.mode === 'pan') {
      panX = pointer.panX0 + (mx - pointer.startX); panY = pointer.panY0 + (my - pointer.startY);
      if (Math.hypot(mx - pointer.startX, my - pointer.startY) > 3) pointer.moved = true;
    } else {
      hovered = findNodeAt(mx, my);
      hoveredEdge = hovered ? null : findEdgeAt(mx, my);
      canvas.style.cursor = hovered ? 'pointer' : (hoveredEdge ? 'pointer' : 'grab');
      showEdgeTooltip(hoveredEdge, mx, my);
      if (!hoveredEdge) tooltip.hidden = true;
    }
  });
  function endPointer(e) {
    const [mx, my] = localXY(e);
    if (pointer.mode === 'node' && pointer.node) {
      const n = pointer.node;
      if (!pointer.moved) { n.fixed = n.degree === 0; selectNode(n); }
      else { n.fixed = true; }
    } else if (pointer.mode === 'edge') {
      if (!pointer.moved && hoveredEdge && hoveredEdge.evidence.length) window.open(hoveredEdge.evidence[0], '_blank');
    } else if (pointer.mode === 'pan' && !pointer.moved) {
      const c = findClusterAt(mx, my);
      if (c) selectCluster(c); else { selectNode(null); selectCluster(null); }
    }
    pointer.mode = null; pointer.node = null;
    canvas.classList.remove('dragging');
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', () => { pointer.mode = null; pointer.node = null; canvas.classList.remove('dragging'); tooltip.hidden = true; });
  canvas.addEventListener('pointerleave', () => { hovered = null; hoveredEdge = null; tooltip.hidden = true; canvas.style.cursor = 'grab'; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [mx, my] = localXY(e);
    const [wx, wy] = toWorld(mx, my);
    const nz = clamp(zoom * Math.exp(-e.deltaY * 0.0013), zoom0 * 0.3, zoom0 * 7);
    panX = mx - W / 2 - wx * nz; panY = my - H / 2 - wy * nz;
    zoom = nz; viewAnim = null; tooltip.hidden = true;
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => { if (!findNodeAt(...localXY(e))) fitView(true); });
  function zoomCenter(factor) {
    const nz = clamp(zoom * factor, zoom0 * 0.3, zoom0 * 7);
    const k = nz / zoom;
    panX = (W / 2 + panX - W / 2) * k; panY = (H / 2 + panY - H / 2) * k;
    zoom = nz; viewAnim = null;
  }
  function focusNode(n) {
    const z = Math.max(zoom, zoom0 * 1.1);
    animateView(z, W / 2 - 150 - W / 2 - n.wx * z, H / 2 + 10 - H / 2 - n.wy * z, 460);
  }
  function focusCluster(c) {
    const z = Math.max(zoom, zoom0 * 1.05);
    animateView(z, W / 2 - 150 - W / 2 - c.center[0] * z, H / 2 - H / 2 - c.center[1] * z, 460);
  }

  // ---------- UI ----------
  const listEl = $('#list'), chipsEl = $('#chips'), detailsEl = $('#details');
  const counts = { all: nodes.length, account: 0, sure: 0, uncertain: 0 };
  nodes.forEach((n) => { counts[n.status]++; });
  const CHIPS = [['all', 'Все', null], ['account', 'Аккаунты', '#35c46f'], ['sure', 'Уверенные', '#4da3ff'], ['uncertain', 'Спорные', '#8a919c']];
  function renderChips() {
    chipsEl.innerHTML = CHIPS.map(([id, label, col]) => `<button class="chip ${filter === id ? 'active' : ''}" data-filter="${id}">${col ? `<span class="dot" style="background:${col}"></span>` : ''}${label}<span class="cnt">${counts[id]}</span></button>`).join('');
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
    if (n.category === 'account') badge = n.premium ? '<span class="badge premium">★</span>' : '<span class="badge account">АКК</span>';
    else if (n.status === 'sure') badge = '<span class="badge sure">УВЕРЕН</span>';
    else badge = '<span class="badge uncertain">СПОРНЫЙ</span>';
    return `<div class="item ${unc} ${active}" data-id="${esc(n.id)}" title="${esc(n.title || n.handle)}"><span class="dot-wrap">${dot}</span><span class="txt"><span class="h">@${esc(n.handle)}${n.premium ? '<span class="star">★</span>' : ''}</span><span class="t">${esc(n.title || '—')}</span></span><span class="side"><span class="subs">${subs}</span>${badge}</span></div>`;
  }
  function renderList() {
    const shown = nodes.filter(matches);
    let html = '';
    if (filter === 'all') {
      const groups = [['account', 'Личные аккаунты'], ['sure', 'Уверенные каналы'], ['uncertain', 'Спорные / есть утверждения']];
      for (const [st, title] of groups) {
        const arr = shown.filter((n) => n.status === st);
        if (!arr.length) continue;
        html += `<div class="list-section">${title} · ${arr.length}</div>` + arr.map(itemHTML).join('');
      }
    } else html = shown.map(itemHTML).join('');
    listEl.innerHTML = html || '<div class="empty">Ничего не найдено.</div>';
    $('#listCount').textContent = `Показано ${shown.length} из ${nodes.length}`;
  }
  function renderLegend() {
    const cnt = { main: 0, persona: 0, 'mathin-family': 0, club: 0, alias: 0, isolated: 0, uncertain: 0 };
    nodes.forEach((n) => { if (cnt[n.category] !== undefined) cnt[n.category]++; });
    $('#legend').innerHTML = [
      `<div class="lg-row" data-cat="account"><span class="lg-dot" style="background:#35c46f"></span>Личные аккаунты<span class="lg-cnt">4</span></div>`,
      `<div class="lg-row" data-cat="premium"><span class="lg-diamond"></span>@i2048 — Premium (предп.)<span class="lg-cnt">1</span></div>`,
      `<div class="lg-sep"></div><div class="lg-title">Каналы (уверенные · ${counts.sure})</div>`,
      `<div class="lg-row" data-cat="main"><span class="lg-dot" style="background:${CAT_COLORS.main}"></span>Основные<span class="lg-cnt">${cnt.main}</span></div>`,
      `<div class="lg-row" data-cat="persona"><span class="lg-dot" style="background:${CAT_COLORS.persona}"></span>Персоны<span class="lg-cnt">${cnt.persona}</span></div>`,
      `<div class="lg-row" data-cat="mathin-family"><span class="lg-dot" style="background:${CAT_COLORS['mathin-family']}"></span>mathin* / Math474<span class="lg-cnt">${cnt['mathin-family']}</span></div>`,
      `<div class="lg-row" data-cat="club"><span class="lg-dot" style="background:${CAT_COLORS.club}"></span>«Матклуб»<span class="lg-cnt">${cnt.club}</span></div>`,
      `<div class="lg-row" data-cat="alias"><span class="lg-dot" style="background:${CAT_COLORS.alias}"></span>Алиасы<span class="lg-cnt">${cnt.alias}</span></div>`,
      `<div class="lg-row" data-cat="isolated"><span class="lg-dot" style="background:${CAT_COLORS.isolated}"></span>Изолированные<span class="lg-cnt">${cnt.isolated}</span></div>`,
      `<div class="lg-row" data-cat="uncertain"><span class="lg-hollow"></span>Спорные / с утверждениями<span class="lg-cnt">${cnt.uncertain}</span></div>`,
      `<div class="lg-sep"></div><div class="lg-title" style="color:#8a919c">клик по острову — выделить группу · наведи на ребро — доказательства</div>`,
    ].join('');
  }

  function renderDetails(n) {
    if (!n) { detailsEl.hidden = true; detailsEl.innerHTML = ''; return; }
    detailsEl.hidden = false;
    const color = nodeColor(n);
    const isAcc = n.category === 'account';
    const badges = [];
    if (isAcc) badges.push(n.premium ? '<span class="d-badge gold">★ Premium (предположительно)</span>' : '<span class="d-badge green">личный аккаунт</span>');
    else { badges.push(n.status === 'sure' ? '<span class="d-badge green">уверенный канал</span>' : '<span class="d-badge">спорный / есть утверждение</span>'); badges.push(`<span class="d-badge purple">${esc(CAT_RU[n.category] || n.category)}</span>`); }
    const links = (n.evidence_links || []).map((u) => `<a class="d-link" href="${esc(u)}" target="_blank" rel="noopener"><span>${esc(u.replace('https://t.me/', 't.me/'))}</span><span class="arrow">↗</span></a>`).join('') || '<div class="d-note">Прямых ссылок на сообщения нет.</div>';
    const grid = isAcc ? '' : `<div class="d-grid"><div class="d-cell"><div class="k">Подписчики</div><div class="v">${esc(n.subs || '—')}</div></div><div class="d-cell"><div class="k">Создан</div><div class="v">${esc((n.created || '').slice(0, 10) || '—')}</div></div><div class="d-cell"><div class="k">Постов</div><div class="v">${n.posts ? n.posts.toLocaleString('ru-RU') : '—'}</div></div><div class="d-cell"><div class="k">Связей</div><div class="v">${n.degree}</div></div></div>`;
    detailsEl.innerHTML = `<div class="d-head"><div class="d-orb" style="background:${color}">${isAcc ? (n.premium ? '★' : '@') : ''}</div><div class="d-title-wrap"><div class="d-handle">@${esc(n.handle)}</div><div class="d-title">${esc(n.title || '')}</div></div><button class="d-close" title="Закрыть (Esc)">✕</button></div><div class="d-body"><div class="d-badges">${badges.join('')}</div>${grid}<div class="d-section-title">Доказательство</div><div class="d-evidence">${esc(n.evidence || 'Нет описания.')}</div><div class="d-section-title">Ссылки на сообщения</div><div class="d-links">${links}</div><div class="d-actions"><a class="d-btn" href="${esc(n.url)}" target="_blank" rel="noopener">Открыть в Telegram ↗</a><button class="d-btn ghost" id="dFocusBtn">Найти на графе</button></div><div class="d-note">${isAcc ? 'Личный аккаунт автора (не канал).' : (n.status === 'uncertain' ? 'Спорный: принадлежность автору не подтверждена однозначно.' : 'Уверенный канал: принадлежность подтверждена постами/репостами/био.')}</div></div>`;
    detailsEl.querySelector('.d-close').onclick = () => { selectNode(null); selectCluster(null); };
    detailsEl.querySelector('#dFocusBtn').onclick = () => focusNode(n);
  }
  function renderClusterDetails(c) {
    if (!c) { detailsEl.hidden = true; detailsEl.innerHTML = ''; return; }
    detailsEl.hidden = false;
    const members = c.nodes.map((id) => byId.get(id)).filter(Boolean);
    const list = members.map((n) => `<a class="d-link" href="${esc(n.url)}" target="_blank" rel="noopener"><span style="width:10px;height:10px;border-radius:50%;background:${nodeColor(n)};display:inline-block;flex:none"></span><span>@${esc(n.handle)}</span><span class="arrow">↗</span></a>`).join('');
    detailsEl.innerHTML = `<div class="d-head"><div class="d-orb" style="background:${c.color}">▣</div><div class="d-title-wrap"><div class="d-handle">${esc(c.label)}</div><div class="d-title">группа из ${members.length} ${members.length === 1 ? 'узла' : 'узлов'} · клик по узлу — его доказательства</div></div><button class="d-close">✕</button></div><div class="d-body"><div class="d-links">${list}</div><div class="d-actions"><button class="d-btn ghost" id="dClusterFocus">Показать группу</button></div></div>`;
    detailsEl.querySelector('.d-close').onclick = () => { selectCluster(null); };
    detailsEl.querySelector('#dClusterFocus').onclick = () => focusCluster(c);
  }

  function selectNode(n, opts = {}) { selected = n; if (n) selectedCluster = null; renderDetails(n); renderList(); if (n && opts.focus) focusNode(n); }
  function selectCluster(c, opts = {}) { selectedCluster = c; if (c) selected = null; renderClusterDetails(c); renderList(); if (c && opts.focus) focusCluster(c); }

  chipsEl.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; filter = b.dataset.filter; renderChips(); renderList(); });
  listEl.addEventListener('click', (e) => { const it = e.target.closest('.item'); if (!it) return; const n = byId.get(it.dataset.id); if (n) selectNode(n, { focus: true }); });
  $('#legend').addEventListener('click', (e) => {
    const row = e.target.closest('.lg-row'); if (!row) return;
    const cat = row.dataset.cat;
    if (cat === 'account') filter = 'account';
    else if (cat === 'uncertain') filter = 'uncertain';
    else if (cat === 'premium') { filter = 'all'; query = 'i2048'; $('#search').value = 'i2048'; }
    else { filter = 'all'; }
    renderChips(); renderList();
  });
  $('#search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); renderList(); });
  $('#btnZoomIn').onclick = () => zoomCenter(1.28);
  $('#btnZoomOut').onclick = () => zoomCenter(1 / 1.28);
  $('#btnFit').onclick = () => fitView(true);
  $('#btnLabels').onclick = (e) => { labelsOn = !labelsOn; e.currentTarget.classList.toggle('on', labelsOn); };
  $('#btnReheat').onclick = () => {
    for (const n of nodes) { if (n.fixed) continue; n.wx = n.ccx + (Math.random() - 0.5) * n.cr * 1.6; n.wy = n.ccy + (Math.random() - 0.5) * n.cr * 1.6; }
    simAlpha = 1;
  };
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { selectNode(null); selectCluster(null); } });
  window.addEventListener('resize', () => resize());
  function isMobile() { return window.innerWidth <= 920; }
  function closeMobileSidebar() { $('#sidebar').classList.remove('open'); $('#backdrop').classList.remove('show'); }
  function toggleSidebar() {
    if (isMobile()) {
      const open = $('#sidebar').classList.toggle('open');
      $('#backdrop').classList.toggle('show', open);
    } else {
      const app = $('#app');
      app.classList.toggle('sidebar-collapsed');
      try { localStorage.setItem('m2049_sidebar_hidden', app.classList.contains('sidebar-collapsed') ? '1' : '0'); } catch (_) {}
      setTimeout(() => resize(), 260);
    }
  }
  $('#btnSidebar').onclick = toggleSidebar;
  $('#sidebarClose').onclick = () => { if (isMobile()) closeMobileSidebar(); else toggleSidebar(); };
  $('#backdrop').onclick = closeMobileSidebar;
  const sbEl = $('#sidebar');
  if (sbEl) sbEl.addEventListener('transitionend', (e) => { if (e.propertyName === 'margin-left') resize(); });
  if (!isMobile()) {
    try { if (localStorage.getItem('m2049_sidebar_hidden') === '1') $('#app').classList.add('sidebar-collapsed'); } catch (_) {}
  }

  function initUI() {
    const m = DATA.meta;
    $('#statsLine').textContent = `${m.counts.nodes} узлов · ${m.counts.edges} связей · ${m.counts.accounts} аккаунта · ${m.counts.sure} уверенных · ${m.counts.uncertain} спорных · ${m.counts.clusters} островов`;
    $('#viewStats').textContent = `${m.counts.nodes} узлов · ${m.counts.edges} рёбер · ${m.counts.clusters} групп-островов`;
    if (m.github) { const g = $('#btnGithub'); g.hidden = false; g.href = m.github; }
    renderChips(); renderList(); renderLegend();
  }
  initUI();
  resize();
  requestAnimationFrame(spin);
  const _ld = document.getElementById('loader'); if (_ld) { _ld.classList.add('hidden'); setTimeout(() => _ld.remove(), 350); }
  window.__graph = { byId, clusters, edges, nodes, toScreen, toWorld, selectNode, selectCluster, findClusterAt, findEdgeAt, showEdgeTooltip };

})();
