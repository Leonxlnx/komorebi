// The landscape is grown by createLayout(). That takes a while, so its slow parts are grown once and shipped as data.
//   pack(object) -> Uint8Array, unpack(bytes) -> object. Plain objects, numbers, strings, arrays and typed arrays.
const TYPES = { f4: Float32Array, u1: Uint8Array, u2: Uint16Array, i2: Int16Array, u4: Uint32Array, i4: Int32Array };
const nameOf = a => Object.keys(TYPES).find(k => a instanceof TYPES[k]);

export function pack(root) {
  const blobs = []; let at = 0;
  const walk = v => {
    if (ArrayBuffer.isView(v)) { const t = nameOf(v), pad = (4 - (at & 3)) & 3; if (pad) { blobs.push(new Uint8Array(pad)); at += pad; } const o = { $: t, o: at, n: v.length }; blobs.push(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); at += v.byteLength; return o; }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x !== 'function').map(([k, x]) => [k, walk(x)]));
    return v;
  };
  const tree = walk(root); let head = JSON.stringify(tree); while (new TextEncoder().encode(head).length % 4) head += ' ';
  const h = new TextEncoder().encode(head), out = new Uint8Array(4 + h.length + at); new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4); let p = 4 + h.length; for (const b of blobs) { out.set(b, p); p += b.length; } return out;
}
export function unpack(bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), n = new DataView(buf).getUint32(0, true), base = 4 + n;
  const walk = v => { if (Array.isArray(v)) return v.map(walk); if (v && typeof v === 'object') { if (v.$) { const T = TYPES[v.$]; return new T(buf, base + v.o, v.n); } const o = {}; for (const k in v) o[k] = walk(v[k]); return o; } return v; };
  return walk(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))));
}
/** Heights as differences along the rows in millimetres, that packs four times smaller. */
export function squeezeHeights(h, n) { const o = new Int32Array(h.length); for (let j = 0; j < n; j++) { let a = 0, b = 0; for (let i = 0; i < n; i++) { const v = Math.round(h[j * n + i] * 1000), d = v - a; o[j * n + i] = d - b; a = v; b = d; } } const s = new Int16Array(o.length); for (let i = 0; i < o.length; i++) { if (i % n > 1 && Math.abs(o[i]) > 32767) return null; s[i] = o[i]; } const first = new Int32Array(n * 2); for (let j = 0; j < n; j++) { first[j * 2] = o[j * n]; first[j * 2 + 1] = o[j * n + 1]; } return { d: s, first, n }; }
export function growHeights({ d, first, n }) { const h = new Float32Array(n * n); for (let j = 0; j < n; j++) { let a = 0, b = 0; for (let i = 0; i < n; i++) { const dd = (i < 2 ? first[j * 2 + i] : d[j * n + i]); b += dd; a += b; h[j * n + i] = a / 1000; } } return h; }

export async function loadBaked() {
  try {
    const el = typeof document !== 'undefined' && document.getElementById('world-data');
    if (el) { const s = atob(el.textContent.trim()), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); el.remove(); const o = unpack(new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())); o.terrain.height = growHeights(o.terrain.squeezed); return o; }
    if (location.protocol === 'file:') return null;
    const r = await fetch('/world.bin'); if (!r.ok) return null; return unpack(new Uint8Array(await r.arrayBuffer()));
  } catch (e) { console.warn('baked world unavailable', e.message); return null; }
}
