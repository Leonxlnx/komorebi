// node dev/layout-test.mjs  checks every design rule of the world and prints the measured values.
import { createLayout } from '../src/world/layout.js';
import { fingerprint, prepare, runChecks } from './layout-checks.js';

const cpu = process.cpuUsage(), L = createLayout(7), used = process.cpuUsage(cpu).user / 1000;
const results = runChecks(prepare(L));
const a = fingerprint(L), b = fingerprint(createLayout(7));
results.push({ name: 'same seed gives the same world', ok: a === b, value: a });
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}: ${r.value}`);
console.log(`build ${L.timings.total} ms wall, ${used.toFixed(0)} ms cpu`, JSON.stringify(L.timings));
process.exitCode = results.every(r => r.ok) ? 0 : 1;
