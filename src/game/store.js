// Small persistent store. Falls back to memory when the browser blocks storage (private windows, some file:// setups).
const KEY = 'komorebi:'; const mem = new Map();
export const store = {
  get(k) { if (mem.has(k)) return mem.get(k); try { const v = localStorage.getItem(KEY + k); const p = v === null ? undefined : JSON.parse(v); mem.set(k, p); return p; } catch { return undefined; } },
  set(k, v) { mem.set(k, v); try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* memory only */ } },
};
