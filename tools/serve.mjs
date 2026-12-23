import { startServer } from './server.mjs';
const i = process.argv.indexOf('--port');
const { port } = await startServer(i > 0 ? +process.argv[i + 1] : 5175);
console.log(`http://127.0.0.1:${port}/`);
