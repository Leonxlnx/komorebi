// Spatial grid of round obstacles (trunks, posts, rocks). Its collide() is a drop-in for world.collide().
//   items: [{ x, z, r, top?, kind? }]   top = world height of the upper end, for low rocks a car can fly over
// collide(x, z, r, out) returns out or null. out: { nx, nz unit vector from the obstacle towards the query, depth, top, kind }

export function createObstacles(items, cell = 8) {
  const n = items.length;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, widest = 0;
  for (const o of items) { x0 = Math.min(x0, o.x); z0 = Math.min(z0, o.z); x1 = Math.max(x1, o.x); z1 = Math.max(z1, o.z); widest = Math.max(widest, o.r); }
  if (!n) { x0 = z0 = x1 = z1 = 0; }
  const cols = Math.floor((x1 - x0) / cell) + 1, rows = Math.floor((z1 - z0) / cell) + 1;

  // Counting sort into cells: start[c] .. start[c + 1] are the obstacles of cell c.
  const start = new Uint32Array(cols * rows + 1), order = new Uint32Array(n);
  const cellOf = o => Math.floor((o.z - z0) / cell) * cols + Math.floor((o.x - x0) / cell);
  for (const o of items) start[cellOf(o) + 1]++;
  for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c];
  const fill = start.slice();
  items.forEach((o, i) => { order[fill[cellOf(o)]++] = i; });
  const X = new Float64Array(n), Z = new Float64Array(n), R = new Float64Array(n);
  order.forEach((i, k) => { X[k] = items[i].x; Z[k] = items[i].z; R[k] = items[i].r; });

  function collide(x, z, r, out) {
    const reach = r + widest;
    const cx0 = Math.max(0, Math.floor((x - reach - x0) / cell)), cx1 = Math.min(cols - 1, Math.floor((x + reach - x0) / cell));
    const cz0 = Math.max(0, Math.floor((z - reach - z0) / cell)), cz1 = Math.min(rows - 1, Math.floor((z + reach - z0) / cell));
    let best = -1, depth = 0;
    for (let cz = cz0; cz <= cz1; cz++) for (let c = cz * cols + cx0; c <= cz * cols + cx1; c++) {
      for (let k = start[c]; k < start[c + 1]; k++) {
        const dx = x - X[k], dz = z - Z[k], sum = r + R[k], d2 = dx * dx + dz * dz;
        if (d2 >= sum * sum) continue;
        const d = sum - Math.sqrt(d2);
        if (d > depth) { depth = d; best = k; }
      }
    }
    if (best < 0) return null;
    const dx = x - X[best], dz = z - Z[best], len = Math.hypot(dx, dz), item = items[order[best]];
    out.nx = len > 1e-6 ? dx / len : 1; out.nz = len > 1e-6 ? dz / len : 0;
    out.depth = depth; out.top = item.top ?? Infinity; out.kind = item.kind ?? 'tree';
    return out;
  }
  return { collide, items };
}
