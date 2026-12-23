// Audio graph around the sound program. Works with a live AudioContext and with an OfflineAudioContext (used for the measurements).
//   core (6 channels) -> dry + forest convolver + hall convolver -> master limiter -> output
import { Host, Master, coreSource } from './dsp/core.js';
import { forestImpulse, hallImpulse } from './impulse.js';

const BLOCK = 128, REVERB = { forest: 1.0, hall: 0.9 };

// Runs inside the AudioWorklet. A timeline of [time, message] pairs can be given for exact offline renders.
const workletSource = () => `const { Host, Master } = ${coreSource()};
registerProcessor('komorebi-core', class extends AudioWorkletProcessor {
  constructor(o) { super(); this.host = new Host(sampleRate); this.line = o.processorOptions?.timeline || []; this.at = 0; this.port.onmessage = e => this.host.message(e.data); }
  process(_, [out]) { while (this.at < this.line.length && this.line[this.at][0] <= currentTime) this.host.message(this.line[this.at++][1]); const n = out[0].length; if (n <= ${BLOCK}) this.host.process(out, n); else for (let i = 0; i < n; i += ${BLOCK}) this.host.process(out.map(c => c.subarray(i, i + ${BLOCK})), ${BLOCK}); return true; }
});
registerProcessor('komorebi-master', class extends AudioWorkletProcessor {
  constructor() { super(); this.master = new Master(sampleRate); this.port.onmessage = e => { this.master.volume = e.data; }; }
  process([inp], [out]) { if (inp.length) this.master.process(inp[0], inp[1] || inp[0], out[0], out[1], out[0].length); return true; }
});`;

let impulses = null;
/** Computes the impulse responses ahead of time (about 100 ms), for example behind the loading screen. */
export const prepareImpulses = fs => (impulses && impulses.fs === fs ? impulses : (impulses = { fs, forest: forestImpulse(fs), hall: hallImpulse(fs) }));

async function loadWorklet(ctx) {
  if (!ctx.audioWorklet) throw new Error('no AudioWorklet');
  const code = workletSource(), url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try { await ctx.audioWorklet.addModule(url); } catch { await ctx.audioWorklet.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(code)); } finally { URL.revokeObjectURL(url); }
}

/** Resolves to { post(message), setVolume(gain), kind, output }. */
export async function buildGraph(ctx, { timeline = [], forceFallback = false } = {}) {
  const ir = prepareImpulses(ctx.sampleRate); let core, post, master, output, setVolume, kind;
  try {
    if (forceFallback) throw new Error('fallback requested');
    await loadWorklet(ctx); kind = 'worklet';
    core = new AudioWorkletNode(ctx, 'komorebi-core', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [6], processorOptions: { timeline } });
    master = new AudioWorkletNode(ctx, 'komorebi-master', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
    output = master; post = m => core.port.postMessage(m); setVolume = v => master.port.postMessage(v);
  } catch (e) { // same program on the main thread, with a bigger buffer and the browser's own compressor as limiter
    kind = 'script'; const host = new Host(ctx.sampleRate), size = 2048; let at = 0; core = ctx.createScriptProcessor(size, 1, 6);
    core.onaudioprocess = ev => { const b = ev.outputBuffer, ch = [0, 1, 2, 3, 4, 5].map(c => b.getChannelData(c)); for (let i = 0; i < size; i += BLOCK) { while (at < timeline.length && timeline[at][0] <= ev.playbackTime + i / ctx.sampleRate) host.message(timeline[at++][1]); host.process(ch.map(c => c.subarray(i, i + BLOCK)), BLOCK); } };
    master = ctx.createDynamicsCompressor(); for (const [k, v] of Object.entries({ threshold: -7, knee: 4, ratio: 20, attack: 0.002, release: 0.16 })) master[k].value = v;
    const volume = ctx.createGain(); volume.gain.value = 0.72; master.connect(volume); output = volume; post = m => host.message(m); setVolume = v => volume.gain.setTargetAtTime(v * 0.72, ctx.currentTime, 0.03);
  }
  const split = ctx.createChannelSplitter(6), pair = (a, b) => { const m = ctx.createChannelMerger(2); split.connect(m, a, 0); split.connect(m, b, 1); return m; };
  const wet = (from, data, gain) => { const c = ctx.createConvolver(), g = ctx.createGain(), buf = ctx.createBuffer(2, data[0].length, ctx.sampleRate); buf.copyToChannel(data[0], 0); buf.copyToChannel(data[1], 1); c.normalize = false; c.buffer = buf; g.gain.value = gain; from.connect(c); c.connect(g); g.connect(master); };
  core.channelInterpretation = 'discrete'; core.connect(split); pair(0, 1).connect(master); wet(pair(2, 3), ir.forest, REVERB.forest); wet(pair(4, 5), ir.hall, REVERB.hall);
  output.connect(ctx.destination);
  return { post, setVolume, kind, output, nodes: [core, master] }; // the nodes stay referenced, otherwise a script processor may be collected
}
