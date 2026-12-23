import { createLab, fail } from './lab.js';
try { const lab = await createLab({}); await lab.ready('road'); } catch (e) { fail(e); }
