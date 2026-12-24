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

  const clusters = (DATA.clusters || []).map((c) => {
    const first = byId.get(c.nodes[0]);
    const category = first ? first.category : 'uncertain';
    return { ...c, category, members: new Set(c.nodes) };
  });
  const clusterById = new Map(clusters.map((c) => [c.id, c]));

  const ZONE_META = {
    main:            { title: 'Основные',          color: CAT_COLORS.main,            anchor: [0, 30] },
    account:         { title: 'Личные аккаунты',   color: '#35c46f',                  anchor: [0, -210] },
    persona:         { title: 'Персоны',           color: CAT_COLORS.persona,         anchor: [-340, -220] },
    club:            { title: '«Матклуб»',         color: CAT_COLORS.club,            anchor: [-580, 120] },
    'mathin-family': { title: 'mathin* / Math474', color: CAT_COLORS['mathin-family'], anchor: [-160, 410] },
    alias:           { title: 'Алиасы',            color: CAT_COLORS.alias,           anchor: [310, 350] },
    uncertain:       { title: 'Спорные',           color: CAT_COLORS.uncertain,       anchor: [520, -30] },
    isolated:        { title: 'Изолированные',     color: CAT_COLORS.isolated,        anchor: [420, -350] }
  };

  let macroZones = [];

  function layoutClusterNodes(c) {
    const members = nodes.filter((n) => n.cluster === c.id);
    if (!members.length) return;
    members.sort((a, b) => {
      const ra = a.category === 'account' ? (a.premium ? 4 : 3) : a.category === 'main' ? 2 : isUncertain(a) ? 0 : 1;
      const rb = b.category === 'account' ? (b.premium ? 4 : 3) : b.category === 'main' ? 2 : isUncertain(b) ? 0 : 1;
      return rb - ra || b.degree - a.degree || a.handle.localeCompare(b.handle);
    });

    const cx = c.center[0], cy = c.center[1];
    if (members.length === 1) {
      c.radius = 56;
      members[0].wx = cx; members[0].wy = cy;
      return;
    }
    if (members.length === 2) {
      c.radius = 84;
      members[0].wx = cx - 46; members[0].wy = cy;
      members[1].wx = cx + 46; members[1].wy = cy;
      return;
    }
    if (members.length <= 4) {
      const r = 78;
      c.radius = 116;
      const off = -Math.PI / 2;
      for (let k = 0; k < members.length; k++) {
        const ang = off + (k / members.length) * Math.PI * 2;
        members[k].wx = cx + Math.cos(ang) * r;
        members[k].wy = cy + Math.sin(ang) * r;
      }
      return;
    }
    if (members.length === 5) {
      const r = 66;
      c.radius = 106;
      members[0].wx = cx; members[0].wy = cy;
      const off = Math.PI / 4;
      for (let k = 1; k < 5; k++) {
        const ang = off + ((k - 1) / 4) * Math.PI * 2;
        members[k].wx = cx + Math.cos(ang) * r;
        members[k].wy = cy + Math.sin(ang) * r;
      }
      return;
    }

    // 6+ nodes: center + evenly balanced concentric rings
    const RING_STEP = 72;
    const MIN_ARC_GAP = 68;
    const rings = [{ r: 0, items: [members[0]] }];
    let rem = members.length - 1;
    const capacities = [];
    let ringIdx = 1;
    let totalCap = 0;
    while (totalCap < rem) {
      const r = ringIdx * RING_STEP;
      const cap = Math.max(6, Math.floor((2 * Math.PI * r) / MIN_ARC_GAP));
      capacities.push({ r, cap });
      totalCap += cap;
      ringIdx++;
    }
    let idx = 1;
    for (let i = 0; i < capacities.length; i++) {
      const ringsLeft = capacities.length - i;
      const count = Math.min(capacities[i].cap, Math.ceil((members.length - idx) / ringsLeft));
      rings.push({ r: capacities[i].r, items: members.slice(idx, idx + count) });
      idx += count;
    }
    const maxR = rings[rings.length - 1].r;
    c.radius = maxR + 44;

    for (let ri = 0; ri < rings.length; ri++) {
      const ring = rings[ri];
      if (ring.r === 0) {
        ring.items[0].wx = cx; ring.items[0].wy = cy;
      } else {
        const off = (ri % 2) * (Math.PI / ring.items.length) - Math.PI / 2;
        for (let k = 0; k < ring.items.length; k++) {
          const ang = off + (k / ring.items.length) * Math.PI * 2;
          ring.items[k].wx = cx + Math.cos(ang) * ring.r;
          ring.items[k].wy = cy + Math.sin(ang) * ring.r;
        }
      }
    }
  }

  function layoutGraph() {
    // 1. Lay out members inside each cluster around origin first
    for (const c of clusters) {
      c.center[0] = 0; c.center[1] = 0;
      layoutClusterNodes(c);
    }

    // 2. Group clusters by semantic category into Macro-Zones
    const byCat = new Map();
    for (const c of clusters) {
      if (!byCat.has(c.category)) byCat.set(c.category, []);
      byCat.get(c.category).push(c);
    }

    macroZones = [];
    for (const [cat, list] of byCat.entries()) {
      const meta = ZONE_META[cat] || { title: cat, color: '#999', anchor: [0, 0] };
      const ax = meta.anchor[0], ay = meta.anchor[1];
      list.sort((a, b) => b.nodes.length - a.nodes.length || a.id.localeCompare(b.id));

      if (list.length === 1) {
        const c = list[0];
        c.center[0] = ax; c.center[1] = ay;
        macroZones.push({
          category: cat, title: `${meta.title} · ${c.nodes.length}`,
          color: meta.color, cx: ax, cy: ay, radius: c.radius,
          clusters: list, multi: false, members: new Set(c.nodes)
        });
        continue;
      }

      // Pack multiple sub-clusters cleanly around (0, 0)
      if (list.length <= 3) {
        const ringR = 115;
        for (let i = 0; i < list.length; i++) {
          const ang = (i / list.length) * Math.PI * 2 - Math.PI / 2;
          list[i].center[0] = Math.cos(ang) * ringR;
          list[i].center[1] = Math.sin(ang) * ringR;
        }
      } else {
        list[0].center[0] = 0; list[0].center[1] = 0;
        const outer = list.slice(1);
        const ringR = 175;
        for (let i = 0; i < outer.length; i++) {
          const ang = (i / outer.length) * Math.PI * 2 - Math.PI / 2;
          outer[i].center[0] = Math.cos(ang) * ringR;
          outer[i].center[1] = Math.sin(ang) * ringR;
        }
      }

      // Separate sub-clusters inside the macro-zone cleanly
      for (let iter = 0; iter < 50; iter++) {
        let moved = false;
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const A = list[i], B = list[j];
            let dx = B.center[0] - A.center[0], dy = B.center[1] - A.center[1];
            let d = Math.hypot(dx, dy);
            const minD = A.radius + B.radius + 54;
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

      // Center sub-clusters around macro-zone anchor and compute enclosing circle
      const mcx = list.reduce((s, c) => s + c.center[0], 0) / list.length;
      const mcy = list.reduce((s, c) => s + c.center[1], 0) / list.length;
      let maxDist = 0;
      for (const c of list) {
        c.center[0] = c.center[0] - mcx + ax;
        c.center[1] = c.center[1] - mcy + ay;
        maxDist = Math.max(maxDist, Math.hypot(c.center[0] - ax, c.center[1] - ay) + c.radius);
      }
      const memberIds = new Set();
      for (const c of list) for (const id of c.nodes) memberIds.add(id);
      macroZones.push({
        category: cat, title: `${meta.title} · ${memberIds.size}`,
        color: meta.color, cx: ax, cy: ay, radius: maxDist + 34,
        clusters: list, multi: true, members: memberIds
      });
    }

    // 3. Separate macro-zones rigidly so no two groups ever touch or overlap
    for (let iter = 0; iter < 80; iter++) {
      let moved = false;
      for (let i = 0; i < macroZones.length; i++) {
        for (let j = i + 1; j < macroZones.length; j++) {
          const A = macroZones[i], B = macroZones[j];
          let dx = B.cx - A.cx, dy = B.cy - A.cy;
          let d = Math.hypot(dx, dy);
          const minD = A.radius + B.radius + 70;
          if (d < minD) {
            if (d < 1) { dx = 1; dy = 0; d = 1; }
            const push = (minD - d) * 0.5;
            const ux = dx / d, uy = dy / d;
            A.cx -= ux * push; A.cy -= uy * push;
            for (const c of A.clusters) { c.center[0] -= ux * push; c.center[1] -= uy * push; }
            B.cx += ux * push; B.cy += uy * push;
            for (const c of B.clusters) { c.center[0] += ux * push; c.center[1] += uy * push; }
            moved = true;
          }
        }
      }
      if (!moved) break;
    }

    // 4. Position all nodes relative to their final cluster centers
    for (const c of clusters) {
      layoutClusterNodes(c);
      for (const id of c.nodes) {
        const n = byId.get(id);
        if (!n) continue;
        n.ccx = c.center[0]; n.ccy = c.center[1]; n.cr = c.radius;
        n.vx = 0; n.vy = 0;
        n.fixed = n.degree === 0;
      }
    }
    simAlpha = 0;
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
  let hovered = null, selected = null, selectedCluster = null, selectedCategory = null, hoveredEdge = null;
  let labelsOn = true, simAlpha = 0, viewAnim = null;
  let handMode = false, spaceDown = false, spaceDragged = false;
  const isHandActive = () => handMode || spaceDown;
  let filter = 'all', query = '';
  const bounds = DATA.meta.bounds ? [...DATA.meta.bounds] : [-520, 520, -520, 520];
  function recomputeBounds() {
    if (!macroZones.length) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const z of macroZones) {
      minX = Math.min(minX, z.cx - z.radius);
      maxX = Math.max(maxX, z.cx + z.radius);
      minY = Math.min(minY, z.cy - z.radius);
      maxY = Math.max(maxY, z.cy + z.radius);
    }
    bounds[0] = minX; bounds[1] = maxX; bounds[2] = minY; bounds[3] = maxY;
  }
  layoutGraph();
  recomputeBounds();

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
  function worldW() { return (bounds[1] - bounds[0]) + 360; }
  function worldH() { return (bounds[3] - bounds[2]) + 280; }
  function fitView(animate = true) {
    zoom0 = clamp(Math.min(W / worldW(), H / worldH()), 0.25, 1.6);
    const cx = (bounds[0] + bounds[1]) / 2 - (W > 960 ? 55 : 0), cy = (bounds[2] + bounds[3]) / 2 + 10;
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
  function edgeControlPoint(x1, y1, x2, y2) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    return [mx - (y2 - y1) * 0.08, my + (x2 - x1) * 0.08];
  }
  function roundRectPath(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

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

    // макро-зоны (крупные группы, объединяющие подкластеры)
    for (const z of macroZones) {
      if (!z.multi) continue;
      const [zx, zy] = toScreen(z.cx, z.cy);
      const zr = z.radius * zoom;
      if (zx < -zr - 40 || zx > W + zr + 40 || zy < -zr - 40 || zy > H + zr + 40) continue;
      const sel = selectedCategory === z.category;
      const hasFocus = Boolean(selectedCategory || selectedCluster || hovered || selected);
      const alpha = hasFocus ? (sel ? 0.14 : 0.025) : 0.07;
      ctx.save();
      const grad = ctx.createRadialGradient(zx, zy, zr * 0.15, zx, zy, zr);
      grad.addColorStop(0, hexA(z.color, alpha * 1.1));
      grad.addColorStop(1, hexA(z.color, alpha * 0.35));
      ctx.beginPath(); ctx.arc(zx, zy, zr, 0, Math.PI * 2);
      ctx.fillStyle = grad; ctx.fill();
      ctx.lineWidth = sel ? 2.4 : 1.4;
      ctx.strokeStyle = sel ? hexA(z.color, 0.92) : hexA(z.color, 0.34);
      ctx.setLineDash(sel ? [] : [8, 6]);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }

    // фон кластеров (острова)
    for (const c of clusters) {
      const [cx, cy] = toScreen(c.center[0], c.center[1]);
      const cr = c.radius * zoom;
      if (cx < -cr - 40 || cx > W + cr + 40 || cy < -cr - 40 || cy > H + cr + 40) continue;
      const sel = selectedCluster === c || selectedCategory === c.category;
      const focus = Boolean(selectedCategory || selectedCluster || hovered || selected);
      const alpha = focus ? (sel ? 0.24 : 0.035) : 0.12;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, cr * 0.1, cx, cy, cr);
      grad.addColorStop(0, hexA(c.color, alpha * 1.35));
      grad.addColorStop(1, hexA(c.color, alpha * 0.45));
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fillStyle = grad; ctx.fill();
      ctx.lineWidth = sel ? 2.2 : 1.1;
      ctx.strokeStyle = sel ? hexA(c.color, 0.92) : hexA(c.color, 0.32);
      ctx.setLineDash(sel ? [] : [5, 5]);
      ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }

    const focusNode = hovered || selected;
    const focusSet = focusNode ? focusNode.neighbors : null;
    const clusterSelSet = selectedCluster ? selectedCluster.members : null;

    function dimOf(n) {
      if (selectedCategory) return n.category === selectedCategory ? 1 : 0.09;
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
      const inCat = selectedCategory && (e.s.category === selectedCategory || e.t.category === selectedCategory);
      const bothInCat = selectedCategory && e.s.category === selectedCategory && e.t.category === selectedCategory;
      const inCluster = clusterSelSet && clusterSelSet.has(e.s) && clusterSelSet.has(e.t);
      let alpha, lw, color;
      if (isHover) { alpha = 0.95; lw = 2.2; color = '#ffd24a'; }
      else if (selectedCategory) {
        if (bothInCat) { alpha = 0.65; lw = 1.3; color = CAT_COLORS[selectedCategory] || '#b9b9cf'; }
        else if (inCat) { alpha = 0.34; lw = 0.95; color = '#b9b9cf'; }
        else { alpha = 0.02; lw = 0.6; color = '#b9b9cf'; }
      }
      else if (selectedCluster) { if (inCluster) { alpha = 0.55; lw = 1.15; color = '#b9b9cf'; } else { alpha = 0.02; lw = 0.7; color = '#b9b9cf'; } }
      else if (focusNode) { if (active) { alpha = 0.85; lw = 1.45; color = '#b8a6ff'; } else { alpha = 0.03; lw = 0.7; color = '#b8a6ff'; } }
      else { color = '#b9b9cf'; alpha = (isUncertain(e.s) || isUncertain(e.t)) ? 0.06 : 0.13 + Math.min(0.14, (e.weight || 1) * 0.015); lw = 0.8 + Math.min(1.0, Math.log2((e.weight || 1) + 1) * 0.25); }
      ctx.strokeStyle = hexA(color, alpha);
      ctx.lineWidth = lw;
      const [cpx, cpy] = edgeControlPoint(x1, y1, x2, y2);
      ctx.beginPath();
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

    // подписи макро-зон и кластеров
    if (labelsOn) {
      const placedBoxes = [];
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      for (const z of macroZones) {
        if (!z.multi) continue;
        const [zx, zy] = toScreen(z.cx, z.cy);
        const zr = z.radius * zoom;
        if (zx < -140 || zx > W + 140 || zy - zr < -40 || zy - zr > H + 40) continue;
        const sel = selectedCategory === z.category;
        ctx.save();
        ctx.globalAlpha = (selectedCategory || selectedCluster || focusNode) ? (sel ? 1 : 0.28) : 0.98;
        ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
        const title = z.title.toUpperCase();
        const tw = ctx.measureText(title).width;
        const pw = tw + 20, ph = 24, px = zx - pw / 2, py = zy - zr - 28;
        ctx.fillStyle = sel ? hexA(z.color, 0.36) : 'rgba(15,15,22,0.94)';
        ctx.strokeStyle = sel ? hexA(z.color, 1) : hexA(z.color, 0.65);
        ctx.lineWidth = sel ? 1.8 : 1.2;
        roundRectPath(px, py, pw, ph, 12);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = sel ? '#ffffff' : hexA(z.color, 1);
        ctx.fillText(title, zx, py + ph / 2 + 0.5);
        placedBoxes.push({ x1: px - 2, y1: py - 2, x2: px + pw + 2, y2: py + ph + 2 });
        ctx.restore();
      }

      for (const c of clusters) {
        const [cx, cy] = toScreen(c.center[0], c.center[1]);
        if (cx < -100 || cx > W + 100 || cy < -40 || cy > H + 40) continue;
        const z = macroZones.find((mz) => mz.category === c.category);
        const isSub = z && z.multi;
        if (isSub && zoom < zoom0 * 0.72 && selectedCategory !== c.category && selectedCluster !== c) continue;
        const sel = selectedCluster === c || selectedCategory === c.category;
        ctx.save();
        ctx.globalAlpha = (selectedCategory || selectedCluster || focusNode) ? (sel ? 1 : 0.25) : (isSub ? 0.85 : 0.98);
        ctx.font = isSub ? '600 10.5px -apple-system, BlinkMacSystemFont, "Inter", sans-serif' : '700 11.5px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
        const py = cy - c.radius * zoom - (isSub ? 20 : 24);
        const tw = ctx.measureText(c.label).width;
        const ph = isSub ? 18 : 21, pw = tw + (isSub ? 12 : 16), px = cx - pw / 2;
        const box = { x1: px - 2, y1: py - 2, x2: px + pw + 2, y2: py + ph + 2 };
        if (!sel && placedBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2))) {
          ctx.restore();
          continue;
        }
        placedBoxes.push(box);
        ctx.fillStyle = sel ? hexA(c.color, 0.34) : 'rgba(17,17,24,0.88)';
        ctx.strokeStyle = sel ? hexA(c.color, 0.95) : hexA(c.color, 0.45);
        ctx.lineWidth = sel ? 1.5 : 1;
        roundRectPath(px, py, pw, ph, ph / 2);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = sel ? '#ffffff' : hexA(c.color, 1);
        ctx.fillText(c.label, cx, py + ph / 2 + 0.5);
        ctx.restore();
      }
      // подписи узлов (LOD + collision avoidance)
      ctx.textBaseline = 'bottom';
      const showAll = zoom >= zoom0 * 0.58;
      const prioritized = [...nodes].sort((a, b) => {
        const pa = (a === focusNode || a === selected || a === hovered) ? 4 : a.category === 'account' ? 3 : a.category === 'main' ? 2 : isUncertain(a) ? 0 : 1;
        const pb = (b === focusNode || b === selected || b === hovered) ? 4 : b.category === 'account' ? 3 : b.category === 'main' ? 2 : isUncertain(b) ? 0 : 1;
        return pb - pa || b.degree - a.degree;
      });
      for (const n of prioritized) {
        const p = sp.get(n.id);
        if (!p || p.x < -80 || p.x > W + 80 || p.y < -30 || p.y > H + 30) continue;
        const isFocus = n === focusNode || (focusSet && focusSet.has(n));
        if (!showAll && !isFocus && n !== selected && n !== hovered && n.category !== 'account' && n.category !== selectedCategory) continue;
        const account = n.category === 'account';
        const fs = account ? 12 : isUncertain(n) ? 9.8 : 10.8;
        const weight = account || n === focusNode || n === selected || isFocus ? 700 : 600;
        const label = '@' + n.handle + (n.premium ? ' ★' : '');
        ctx.font = `${weight} ${fs}px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif`;
        const tw = ctx.measureText(label).width;
        const pad = account ? 6 : 5;
        const topY = p.y - p.r - pad;
        const botY = p.y + p.r + fs + pad;
        const makeBox = (yy) => ({ x1: p.x - tw / 2 - 4, y1: yy - fs - 2, x2: p.x + tw / 2 + 4, y2: yy + 2 });
        const overlaps = (bx) => placedBoxes.some((b) => !(bx.x2 < b.x1 || bx.x1 > b.x2 || bx.y2 < b.y1 || bx.y1 > b.y2));
        const mustShow = n === focusNode || n === selected || n === hovered || isFocus || account || n.category === selectedCategory;
        let y = topY, box = makeBox(topY);
        if (overlaps(box)) {
          const botBox = makeBox(botY);
          if (!overlaps(botBox)) { y = botY; box = botBox; }
          else if (!mustShow) continue;
        }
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
    let best = null, bestD = 8;
    for (const e of edges) {
      const [x1, y1] = toScreen(e.s.wx, e.s.wy), [x2, y2] = toScreen(e.t.wx, e.t.wy);
      const [cpx, cpy] = edgeControlPoint(x1, y1, x2, y2);
      const steps = 10;
      let px = x1, py = y1;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, mt = 1 - t;
        const qx = mt * mt * x1 + 2 * mt * t * cpx + t * t * x2;
        const qy = mt * mt * y1 + 2 * mt * t * cpy + t * t * y2;
        const L2 = (qx - px) ** 2 + (qy - py) ** 2;
        const u = L2 ? clamp(((mx - px) * (qx - px) + (my - py) * (qy - py)) / L2, 0, 1) : 0;
        const d = Math.hypot(mx - (px + u * (qx - px)), my - (py + u * (qy - py)));
        if (d < bestD) { best = e; bestD = d; }
        px = qx; py = qy;
      }
    }
    return best;
  }
  function findClusterAt(mx, my) {
    const [wx, wy] = toWorld(mx, my);
    for (const c of clusters) {
      const d = Math.hypot(wx - c.center[0], wy - c.center[1]);
      if (d <= c.radius) return c;
    }
    return null;
  }
  function findMacroZoneAt(mx, my) {
    const [wx, wy] = toWorld(mx, my);
    for (const z of macroZones) {
      if (!z.multi) continue;
      if (Math.hypot(wx - z.cx, wy - z.cy) <= z.radius) return z;
    }
    return null;
  }

  // ---------- tooltip ----------
  let tooltipHover = false, tooltipHideTimer = null;
  tooltip.addEventListener('mouseenter', () => { tooltipHover = true; if (tooltipHideTimer) { clearTimeout(tooltipHideTimer); tooltipHideTimer = null; } });
  tooltip.addEventListener('mouseleave', () => { tooltipHover = false; if (!hoveredEdge) tooltip.hidden = true; });
  function showEdgeTooltip(e, mx, my) {
    if (!e || !e.evidence.length) {
      if (!tooltipHover && !tooltipHideTimer) {
        tooltipHideTimer = setTimeout(() => { tooltipHideTimer = null; if (!tooltipHover && !hoveredEdge) tooltip.hidden = true; }, 160);
      }
      return;
    }
    if (tooltipHideTimer) { clearTimeout(tooltipHideTimer); tooltipHideTimer = null; }
    const links = e.evidence.slice(0, 4).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace('https://t.me/', 't.me/'))}</a>`).join('');
    tooltip.innerHTML = `<div class="tt-title">@${esc(e.s.handle)} ↔ @${esc(e.t.handle)} — доказательства</div>${links}${e.evidence.length > 4 ? `<div class="tt-more">и ещё ${e.evidence.length - 4}…</div>` : ''}`;
    tooltip.hidden = false;
    const r = canvas.parentElement.getBoundingClientRect();
    const tw = tooltip.offsetWidth || 240, th = tooltip.offsetHeight || 110;
    tooltip.style.left = clamp(mx + 16, 6, Math.max(6, r.width - tw - 8)) + 'px';
    tooltip.style.top = clamp(my + 12, 6, Math.max(6, r.height - th - 8)) + 'px';
  }

  // ---------- взаимодействие ----------
  const pointer = { mode: null, node: null, startX: 0, startY: 0, panX0: 0, panY0: 0, offX: 0, offY: 0, moved: false };
  const activePointers = new Map();
  let pinchStartDist = 0, pinchStartZoom = 1, pinchWorld = [0, 0];
  function localXY(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  canvas.addEventListener('pointerdown', (e) => {
    const [mx, my] = localXY(e);
    activePointers.set(e.pointerId, [mx, my]);
    viewAnim = null;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      pinchStartDist = Math.max(10, Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
      pinchStartZoom = zoom;
      const midX = (pts[0][0] + pts[1][0]) / 2, midY = (pts[0][1] + pts[1][1]) / 2;
      pinchWorld = toWorld(midX, midY);
      pointer.mode = 'pinch'; pointer.node = null; pointer.moved = true;
      return;
    }
    pointer.moved = false; pointer.startX = mx; pointer.startY = my;
    if (isHandActive()) {
      if (spaceDown) spaceDragged = true;
      pointer.mode = 'pan'; pointer.panX0 = panX; pointer.panY0 = panY;
      canvas.classList.add('dragging');
      return;
    }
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
    if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, [mx, my]);
    if (pointer.mode === 'pinch' && activePointers.size >= 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      const midX = (pts[0][0] + pts[1][0]) / 2, midY = (pts[0][1] + pts[1][1]) / 2;
      const nz = clamp(pinchStartZoom * (dist / pinchStartDist), zoom0 * 0.3, zoom0 * 7);
      panX = midX - W / 2 - pinchWorld[0] * nz;
      panY = midY - H / 2 - pinchWorld[1] * nz;
      zoom = nz;
      return;
    }
    if (pointer.mode === 'node' && pointer.node) {
      const [wx, wy] = toWorld(mx, my);
      pointer.node.wx = wx + pointer.offX; pointer.node.wy = wy + pointer.offY;
      if (Math.hypot(mx - pointer.startX, my - pointer.startY) > 3) pointer.moved = true;
    } else if (pointer.mode === 'pan') {
      panX = pointer.panX0 + (mx - pointer.startX); panY = pointer.panY0 + (my - pointer.startY);
      if (Math.hypot(mx - pointer.startX, my - pointer.startY) > 3) pointer.moved = true;
    } else if (isHandActive()) {
      hovered = null; hoveredEdge = null;
      canvas.style.cursor = 'grab';
      tooltip.hidden = true;
    } else {
      hovered = findNodeAt(mx, my);
      hoveredEdge = hovered ? null : findEdgeAt(mx, my);
      canvas.style.cursor = hovered ? 'pointer' : (hoveredEdge ? 'pointer' : 'grab');
      showEdgeTooltip(hoveredEdge, mx, my);
    }
  });
  function endPointer(e) {
    activePointers.delete(e.pointerId);
    if (pointer.mode === 'pinch') {
      if (activePointers.size === 0) pointer.mode = null;
      canvas.classList.remove('dragging');
      return;
    }
    const [mx, my] = localXY(e);
    if (pointer.mode === 'node' && pointer.node) {
      const n = pointer.node;
      if (!pointer.moved) { selectNode(n); }
      else { n.fixed = true; }
    } else if (pointer.mode === 'edge') {
      if (!pointer.moved && hoveredEdge && hoveredEdge.evidence.length) window.open(hoveredEdge.evidence[0], '_blank');
    } else if (pointer.mode === 'pan' && !pointer.moved && !isHandActive()) {
      const c = findClusterAt(mx, my);
      if (c) selectCluster(c);
      else {
        const z = findMacroZoneAt(mx, my);
        if (z) selectCategory(z.category, { focus: false });
        else clearSelection();
      }
    }
    pointer.mode = null; pointer.node = null;
    canvas.classList.remove('dragging');
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', (e) => { activePointers.delete(e.pointerId); pointer.mode = null; pointer.node = null; canvas.classList.remove('dragging'); tooltip.hidden = true; });
  canvas.addEventListener('pointerleave', () => { hovered = null; hoveredEdge = null; if (!tooltipHover) showEdgeTooltip(null, 0, 0); canvas.style.cursor = 'grab'; });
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
    panX *= k; panY *= k;
    zoom = nz; viewAnim = null;
  }
  function detailsOffsetX() { return isMobile() ? 0 : -150; }
  function focusNode(n) {
    const z = Math.max(zoom, zoom0 * 1.15);
    animateView(z, detailsOffsetX() - n.wx * z, 10 - n.wy * z, 440);
  }
  function focusCluster(c) {
    const pad = c.radius * 2 + 120;
    const z = clamp(Math.min((W - (isMobile() ? 40 : 380)) / pad, H / pad), zoom0 * 0.85, zoom0 * 2.2);
    animateView(z, detailsOffsetX() - c.center[0] * z, -c.center[1] * z, 440);
  }
  function focusCategory(cat) {
    const zObj = macroZones.find((mz) => mz.category === cat);
    if (!zObj) return;
    const pad = zObj.radius * 2 + 140;
    const z = clamp(Math.min((W - (isMobile() ? 40 : 380)) / pad, H / pad), zoom0 * 0.75, zoom0 * 2.0);
    animateView(z, detailsOffsetX() - zObj.cx * z, -zObj.cy * z, 460);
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
    const rowCls = (cat) => selectedCategory ? (selectedCategory === cat ? 'lg-row active' : 'lg-row dim') : 'lg-row';
    $('#legend').innerHTML = [
      `<div class="${rowCls('account')}" data-cat="account"><span class="lg-dot" style="background:#35c46f"></span>Личные аккаунты<span class="lg-cnt">4</span></div>`,
      `<div class="lg-row" data-cat="premium"><span class="lg-diamond"></span>@i2048 — Premium (предп.)<span class="lg-cnt">1</span></div>`,
      `<div class="lg-sep"></div><div class="lg-title">Каналы (уверенные · ${counts.sure})</div>`,
      `<div class="${rowCls('main')}" data-cat="main"><span class="lg-dot" style="background:${CAT_COLORS.main}"></span>Основные<span class="lg-cnt">${cnt.main}</span></div>`,
      `<div class="${rowCls('persona')}" data-cat="persona"><span class="lg-dot" style="background:${CAT_COLORS.persona}"></span>Персоны<span class="lg-cnt">${cnt.persona}</span></div>`,
      `<div class="${rowCls('mathin-family')}" data-cat="mathin-family"><span class="lg-dot" style="background:${CAT_COLORS['mathin-family']}"></span>mathin* / Math474<span class="lg-cnt">${cnt['mathin-family']}</span></div>`,
      `<div class="${rowCls('club')}" data-cat="club"><span class="lg-dot" style="background:${CAT_COLORS.club}"></span>«Матклуб»<span class="lg-cnt">${cnt.club}</span></div>`,
      `<div class="${rowCls('alias')}" data-cat="alias"><span class="lg-dot" style="background:${CAT_COLORS.alias}"></span>Алиасы<span class="lg-cnt">${cnt.alias}</span></div>`,
      `<div class="${rowCls('isolated')}" data-cat="isolated"><span class="lg-dot" style="background:${CAT_COLORS.isolated}"></span>Изолированные<span class="lg-cnt">${cnt.isolated}</span></div>`,
      `<div class="${rowCls('uncertain')}" data-cat="uncertain"><span class="lg-hollow"></span>Спорные / с утверждениями<span class="lg-cnt">${cnt.uncertain}</span></div>`,
      `<div class="lg-sep"></div><div class="lg-title" style="color:#8a919c">клик по группе или легенде — выделить · Esc — сброс</div>`,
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
    const list = members.map((n) => `<a class="d-link" href="#" data-node-id="${esc(n.id)}"><span style="width:10px;height:10px;border-radius:50%;background:${nodeColor(n)};display:inline-block;flex:none"></span><span>@${esc(n.handle)}</span><span class="arrow">→</span></a>`).join('');
    detailsEl.innerHTML = `<div class="d-head"><div class="d-orb" style="background:${c.color}">▣</div><div class="d-title-wrap"><div class="d-handle">${esc(c.label)}</div><div class="d-title">остров из ${members.length} ${members.length === 1 ? 'узла' : 'узлов'} · клик — карточка узла</div></div><button class="d-close">✕</button></div><div class="d-body"><div class="d-links">${list}</div><div class="d-actions"><button class="d-btn ghost" id="dClusterFocus">Приблизить остров</button></div></div>`;
    detailsEl.querySelector('.d-close').onclick = () => clearSelection();
    detailsEl.querySelector('#dClusterFocus').onclick = () => focusCluster(c);
    detailsEl.querySelectorAll('[data-node-id]').forEach((el) => {
      el.onclick = (ev) => { ev.preventDefault(); const n = byId.get(el.dataset.nodeId); if (n) selectNode(n, { focus: true }); };
    });
  }
  function renderCategoryDetails(cat) {
    if (!cat) { detailsEl.hidden = true; detailsEl.innerHTML = ''; return; }
    detailsEl.hidden = false;
    const zObj = macroZones.find((mz) => mz.category === cat);
    const color = zObj ? zObj.color : (CAT_COLORS[cat] || '#a78bfa');
    const title = zObj ? zObj.title : (CAT_RU[cat] || cat);
    const members = nodes.filter((n) => n.category === cat).sort((a, b) => b.degree - a.degree || a.handle.localeCompare(b.handle));
    const list = members.map((n) => `<a class="d-link" href="#" data-node-id="${esc(n.id)}"><span style="width:10px;height:10px;border-radius:50%;background:${nodeColor(n)};display:inline-block;flex:none"></span><span>@${esc(n.handle)}${n.premium ? ' ★' : ''}</span><span class="arrow">→</span></a>`).join('');
    detailsEl.innerHTML = `<div class="d-head"><div class="d-orb" style="background:${color}">◈</div><div class="d-title-wrap"><div class="d-handle">${esc(title)}</div><div class="d-title">группа · ${members.length} ${members.length === 1 ? 'узел' : 'узлов'} · клик — карточка узла</div></div><button class="d-close">✕</button></div><div class="d-body"><div class="d-links">${list}</div><div class="d-actions"><button class="d-btn ghost" id="dCatFocus">Показать всю группу</button></div></div>`;
    detailsEl.querySelector('.d-close').onclick = () => clearSelection();
    detailsEl.querySelector('#dCatFocus').onclick = () => focusCategory(cat);
    detailsEl.querySelectorAll('[data-node-id]').forEach((el) => {
      el.onclick = (ev) => { ev.preventDefault(); const n = byId.get(el.dataset.nodeId); if (n) selectNode(n, { focus: true }); };
    });
  }

  function clearSelection() {
    selected = null; selectedCluster = null; selectedCategory = null;
    renderDetails(null); renderList(); renderLegend();
  }
  function selectNode(n, opts = {}) {
    selected = n;
    if (n) { selectedCluster = null; selectedCategory = null; }
    renderDetails(n); renderList(); renderLegend();
    if (n && opts.focus) focusNode(n);
  }
  function selectCluster(c, opts = {}) {
    selectedCluster = c;
    if (c) { selected = null; selectedCategory = null; }
    renderClusterDetails(c); renderList(); renderLegend();
    if (c && opts.focus) focusCluster(c);
  }
  function selectCategory(cat, opts = {}) {
    if (!cat || selectedCategory === cat) { clearSelection(); return; }
    selectedCategory = cat; selected = null; selectedCluster = null;
    renderCategoryDetails(cat); renderList(); renderLegend();
    if (opts.focus !== false) focusCategory(cat);
  }

  chipsEl.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; filter = b.dataset.filter; renderChips(); renderList(); });
  listEl.addEventListener('click', (e) => { const it = e.target.closest('.item'); if (!it) return; const n = byId.get(it.dataset.id); if (n) selectNode(n, { focus: true }); });
  $('#legend').addEventListener('click', (e) => {
    const row = e.target.closest('.lg-row'); if (!row) return;
    const cat = row.dataset.cat;
    if (cat === 'premium') {
      const i2048 = byId.get('i2048');
      if (i2048) selectNode(i2048, { focus: true });
      return;
    }
    selectCategory(cat, { focus: true });
  });
  $('#search').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); renderList(); });
  function updateHandUI() {
    const active = isHandActive();
    const btn = $('#btnHand');
    if (btn) btn.classList.toggle('on', active);
    canvas.classList.toggle('hand-mode', active);
    if (active) {
      hovered = null; hoveredEdge = null;
      tooltip.hidden = true;
      canvas.style.cursor = pointer.mode === 'pan' ? 'grabbing' : 'grab';
    }
  }
  $('#btnHand').onclick = (e) => { handMode = !handMode; e.currentTarget.blur(); updateHandUI(); };
  $('#btnZoomIn').onclick = () => zoomCenter(1.28);
  $('#btnZoomOut').onclick = () => zoomCenter(1 / 1.28);
  $('#btnFit').onclick = () => fitView(true);
  $('#btnLabels').onclick = (e) => { labelsOn = !labelsOn; e.currentTarget.classList.toggle('on', labelsOn); };
  $('#btnReheat').onclick = () => {
    layoutGraph();
    recomputeBounds();
    fitView(true);
  };
  function isTextInputFocused() {
    const el = document.activeElement;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !isTextInputFocused()) {
      e.preventDefault();
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
      if (!spaceDown) { spaceDown = true; spaceDragged = false; updateHandUI(); }
    } else if (e.key === 'Escape') {
      handMode = false; spaceDown = false; spaceDragged = false; updateHandUI();
      clearSelection();
    } else if ((e.key === 'f' || e.key === 'F') && !isTextInputFocused()) fitView(true);
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && spaceDown) {
      e.preventDefault();
      spaceDown = false;
      if (!spaceDragged) handMode = !handMode;
      spaceDragged = false;
      updateHandUI();
    }
  });
  window.addEventListener('blur', () => {
    if (spaceDown) { spaceDown = false; spaceDragged = false; updateHandUI(); }
  });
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
