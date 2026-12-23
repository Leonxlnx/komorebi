// Compact storage for the baked body: 16 bit positions, 16 bit octahedral normals (fine enough for mirror-like paint), delta coded indices.
const STEP = 1 / 13000; // metres per unit, +-2.52 m fits into 16 bit and x = 0 stays exactly 0

export function encode(parts) {
  const head = [], data = []; let at = 0; const push = a => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); data.push(b); at += b.length; };
  for (const { name, material, mirror, pos, nor, idx } of parts) {
    const n = pos.length / 3, P = [0, 1, 2].map(k => Int16Array.from({ length: n }, (_, i) => Math.round(pos[i * 3 + k] / STEP))), N = [new Int16Array(n), new Int16Array(n)], I = [];
    for (let i = 0; i < n; i++) {
      const x = nor[i * 3], y = nor[i * 3 + 1], z = nor[i * 3 + 2], s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let a = x / s, b = y / s;
      if (z < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)]; N[0][i] = Math.round(a * 32767); N[1][i] = Math.round(b * 32767);
    }
    let last = 0; for (const i of idx) { const d = i - last; let z = d < 0 ? -d * 2 - 1 : d * 2; last = i; while (z > 127) { I.push(z & 127 | 128); z >>= 7; } I.push(z); }
    head.push({ name, material, mirror, n, tri: idx.length, bytes: I.length }); [...P, ...N].forEach(push); push(Uint8Array.from(I)); if (at & 1) push(new Uint8Array(1));
  }
  const h = new TextEncoder().encode(JSON.stringify(head)), out = new Uint8Array(4 + h.length + at); new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4);
  let o = 4 + h.length; for (const b of data) { out.set(b, o); o += b.length; } return out;
}

export function decode(bin) {
  const len = new DataView(bin.buffer, bin.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(bin.subarray(4, 4 + len))), body = bin.slice(4 + len).buffer; let at = 0;
  return head.map(({ name, material, mirror, n, tri, bytes }) => {
    const read = () => { const a = new Int16Array(body, at, n); at += n * 2; return a; }, P = [read(), read(), read()], A = read(), B = read(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx = new Uint32Array(tri);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = P[k][i] * STEP;
      let x = A[i] / 32767, y = B[i] / 32767; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
      const l = Math.hypot(x, y, z); nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l;
    }
    const I = new Uint8Array(body, at, bytes); at += bytes + (bytes & 1); let o = 0, last = 0;
    for (let i = 0; i < tri; i++) { let z = 0, s = 0, b; do { b = I[o++]; z |= (b & 127) << s; s += 7; } while (b > 127); last += z & 1 ? -(z + 1) / 2 : z / 2; idx[i] = last; }
    return { name, material, mirror, pos, nor, idx };
  });
}
