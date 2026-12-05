/**
 * Rejilla de navegación. Los obstáculos se inflan para que el robot
 * no roce mesas ni paredes; las sillas se tallan después para que
 * el destino siempre sea transitable.
 */

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

export function createNav(obstacles, bounds, cell = 0.42) {
  const cols = Math.max(1, Math.ceil((bounds.x1 - bounds.x0) / cell));
  const rows = Math.max(1, Math.ceil((bounds.z1 - bounds.z0) / cell));
  const blocked = new Uint8Array(cols * rows);

  function idx(c, r) {
    return r * cols + c;
  }

  function inGrid(c, r) {
    return c >= 0 && r >= 0 && c < cols && r < rows;
  }

  function worldToCell(x, z) {
    const c = Math.floor((x - bounds.x0) / cell);
    const r = Math.floor((z - bounds.z0) / cell);
    return {
      c: Math.max(0, Math.min(cols - 1, c)),
      r: Math.max(0, Math.min(rows - 1, r)),
    };
  }

  function cellCenter(c, r) {
    return {
      x: bounds.x0 + (c + 0.5) * cell,
      z: bounds.z0 + (r + 0.5) * cell,
    };
  }

  function markBlocked(c, r) {
    if (inGrid(c, r)) blocked[idx(c, r)] = 1;
  }

  function markOpen(c, r) {
    if (inGrid(c, r)) blocked[idx(c, r)] = 0;
  }

  function isBlocked(c, r) {
    if (!inGrid(c, r)) return true;
    return blocked[idx(c, r)] === 1;
  }

  for (const ob of obstacles) {
    const pad = ob.pad ?? 0.2;
    const x0 = ob.x - ob.hw - pad;
    const x1 = ob.x + ob.hw + pad;
    const z0 = ob.z - ob.hd - pad;
    const z1 = ob.z + ob.hd + pad;
    const c0 = Math.floor((x0 - bounds.x0) / cell);
    const c1 = Math.floor((x1 - bounds.x0) / cell);
    const r0 = Math.floor((z0 - bounds.z0) / cell);
    const r1 = Math.floor((z1 - bounds.z0) / cell);
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) markBlocked(c, r);
    }
  }

  function carve(x, z, radius = 0.38) {
    const reach = Math.ceil(radius / cell);
    const center = worldToCell(x, z);
    for (let dr = -reach; dr <= reach; dr += 1) {
      for (let dc = -reach; dc <= reach; dc += 1) {
        const point = cellCenter(center.c + dc, center.r + dr);
        if (Math.hypot(point.x - x, point.z - z) <= radius) {
          markOpen(center.c + dc, center.r + dr);
        }
      }
    }
  }

  function nearestOpen(x, z) {
    const start = worldToCell(x, z);
    if (!isBlocked(start.c, start.r)) return { x, z, c: start.c, r: start.r };
    for (let radius = 1; radius < Math.max(cols, rows); radius += 1) {
      for (let dr = -radius; dr <= radius; dr += 1) {
        for (let dc = -radius; dc <= radius; dc += 1) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== radius) continue;
          const c = start.c + dc;
          const r = start.r + dr;
          if (!isBlocked(c, r)) {
            const point = cellCenter(c, r);
            return { x: point.x, z: point.z, c, r };
          }
        }
      }
    }
    return { x, z, c: start.c, r: start.r };
  }

  function lineClear(a, b) {
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(dist / (cell * 0.45)));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const cellPos = worldToCell(x, z);
      if (isBlocked(cellPos.c, cellPos.r)) return false;
    }
    return true;
  }

  function findPath(x0, z0, x1, z1) {
    const start = nearestOpen(x0, z0);
    const goal = nearestOpen(x1, z1);
    if (start.c === goal.c && start.r === goal.r) {
      return [{ x: x1, z: z1 }];
    }

    const startKey = start.r * cols + start.c;
    const goalKey = goal.r * cols + goal.c;
    const open = [startKey];
    const gScore = new Float64Array(cols * rows);
    const fScore = new Float64Array(cols * rows);
    const parent = new Int32Array(cols * rows);
    gScore.fill(Infinity);
    fScore.fill(Infinity);
    parent.fill(-1);
    gScore[startKey] = 0;
    fScore[startKey] = heuristic(start.c, start.r, goal.c, goal.r);
    const closed = new Uint8Array(cols * rows);

    while (open.length) {
      let best = 0;
      for (let i = 1; i < open.length; i += 1) {
        if (fScore[open[i]] < fScore[open[best]]) best = i;
      }
      const current = open[best];
      open.splice(best, 1);
      if (current === goalKey) break;
      if (closed[current]) continue;
      closed[current] = 1;
      const c = current % cols;
      const r = (current - c) / cols;
      for (const [dc, dr, cost] of DIRS) {
        const nc = c + dc;
        const nr = r + dr;
        if (isBlocked(nc, nr)) continue;
        if (dc !== 0 && dr !== 0 && (isBlocked(c + dc, r) || isBlocked(c, r + dr))) continue;
        const next = nr * cols + nc;
        const tentative = gScore[current] + cost;
        if (tentative < gScore[next]) {
          parent[next] = current;
          gScore[next] = tentative;
          fScore[next] = tentative + heuristic(nc, nr, goal.c, goal.r);
          if (!open.includes(next)) open.push(next);
        }
      }
    }

    if (parent[goalKey] === -1 && startKey !== goalKey) {
      return [{ x: goal.x, z: goal.z }];
    }

    const cells = [];
    let cursor = goalKey;
    cells.push(cursor);
    let guard = 0;
    while (cursor !== startKey && parent[cursor] !== -1 && guard < cols * rows) {
      cursor = parent[cursor];
      cells.push(cursor);
      guard += 1;
    }
    cells.reverse();

    const raw = cells.map((key) => {
      const c = key % cols;
      const r = (key - c) / cols;
      return cellCenter(c, r);
    });
    raw[0] = { x: x0, z: z0 };
    raw[raw.length - 1] = { x: x1, z: z1 };

    const smooth = [raw[0]];
    let anchor = 0;
    for (let i = 1; i < raw.length; i += 1) {
      if (!lineClear(raw[anchor], raw[i])) {
        smooth.push(raw[i - 1]);
        anchor = i - 1;
      }
    }
    smooth.push(raw[raw.length - 1]);
    if (smooth.length > 1) smooth.shift();
    return smooth;
  }

  return { findPath, carve, nearestOpen, isBlocked, worldToCell, cols, rows, cell };
}

function heuristic(c, r, gc, gr) {
  const dc = Math.abs(c - gc);
  const dr = Math.abs(r - gr);
  const diag = Math.min(dc, dr);
  const straight = Math.max(dc, dr) - diag;
  return diag * Math.SQRT2 + straight;
}
