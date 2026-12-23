// Test track for src/world/fx.js: a ring lane through stand-in forest, the real vehicle physics and a scripted driver.
//   shots: <drive>-<camera>[-<weather>], then +<n> to go on for n frames, e.g. drift-chase,+3,+3    URL: ?w=regen&live=1
import * as THREE from 'three';
import { createLab, fail } from './lab.js';
import { createCar } from '../src/assets/car/index.js';
import { CAR } from '../src/assets/car/spec.js';
import { G } from '../src/core/globals.js';
import { Pass } from '../src/core/pass.js';
import { createMaterial } from '../src/core/material.js';
import { fbm2, rng, smoothstep } from '../src/core/rng.js';
import { SURFACES, createVehicle } from '../src/game/vehicle.js';
import { RIPPLE_GLSL, TRACK_GLSL, createFx } from '../src/world/fx.js';
import { buildCarSet } from '../src/world/parts.js';

const RING = 32, LANE = 2.9, SIZE = 256, DT = 1 / 60;
const ringDist = (x, z) => Math.abs(Math.hypot(x, z) - RING) + (fbm2(x * 0.35, z * 0.35, 2, 6) - 0.5) * 1.1;
const POND = [14, 30 + RING - 14];
const height = (x, z) => {
  const off = Math.abs(Math.hypot(x, z) - RING), hill = smoothstep(4, 22, off);
  return (fbm2(x * 0.021 + 9, z * 0.021 + 5, 4, 3) - 0.42) * 9 * hill + (fbm2(x * 0.4, z * 0.4, 2, 8) - 0.5) * 0.10 - 0.9 * Math.exp(-(((x - POND[0]) ** 2 + (z - POND[1]) ** 2) / 40)) + (fbm2(x * 0.03, z * 0.03, 2, 21) - 0.5) * 1.2;
};

function stubLayout() { // same shape as createLayout(): masks around the ring
  const size = 512, n = size * size, roadmap = new Uint8Array(n * 4), groundmap = new Uint8Array(n * 4), extra = new Uint8Array(n * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) / size * SIZE - SIZE / 2, z = (j + 0.5) / size * SIZE - SIZE / 2, d = ringDist(x, z), k = (j * size + i) * 4, core = 1 - smoothstep(LANE - 0.5, LANE + 0.4, d), pond = Math.exp(-(((x - POND[0]) ** 2 + (z - POND[1]) ** 2) / 14));
    roadmap[k] = core * 255; groundmap[k] = 255 * (core * (0.16 + 0.35 * fbm2(x * 0.6, z * 0.6, 2, 4)) + (1 - core) * (0.62 + 0.5 * fbm2(x * 0.2, z * 0.2, 2, 9)) * 0.95); groundmap[k + 3] = pond * 255; extra[k + 2] = pond > 0.5 ? 255 : 0;
  }
  return { size: SIZE, heightAt: height, masks: { size, extraSize: size, roadmap, groundmap, extra } };
}

/** The game car with its current body, posed by the vehicle state. */
async function gameCar(E) {
  const car = createCar(E, await buildCarSet()), update = car.update.bind(car);
  car.update = s => { const dark = E.sky.preset?.night > 0.5 || G.uWet.value > 0.9; car.uniforms.uLights.value = dark ? 1 : 0; car.uniforms.uBrake.value = s.braking ? 1 : 0; update(s); };
  return car;
}

function forest(E, crowns) { // stand-in trees beside the ring
  const r = rng(4), trunk = new THREE.CylinderGeometry(0.12, 0.25, 16, 10).translate(0, 8, 0), pts = [], nr = [], inst = [], c = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), nn = new THREE.Vector3(), q = new THREE.Vector3();
  for (let k = 0; k < 1500; k++) { const a = r() * 6.28, y = r(), rad = 3.6 * Math.sqrt(Math.max(0, 1 - (y * 2 - 1) ** 2)) * Math.sqrt(r()); c.set(Math.cos(a) * rad, 5 + y * 13, Math.sin(a) * rad); t.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); b.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(t).normalize(); nn.crossVectors(t, b); if (nn.y < 0) nn.negate(); for (const [x, w] of [[-1, 0], [0, -1.6], [1, 0], [-1, 0], [1, 0], [0, 1.6]]) { q.copy(c).addScaledVector(t, x * 0.15).addScaledVector(b, w * 0.15); pts.push(q.x, q.y, q.z); nr.push(nn.x, nn.y, nn.z); } }
  const leaves = new THREE.BufferGeometry(); leaves.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3));
  for (let k = 0; k < 1500; k++) { const x = r.range(-110, 110), z = r.range(-110, 110); if (Math.abs(Math.hypot(x, z) - RING) < 6.5) continue; const s = r.range(0.7, 1.3); inst.push(x, height(x, z) - 0.2, z, s, r() * 6.28, r.gauss() * 0.03, r.gauss() * 0.03, r()); crowns.push(x, z, 12 * s, 3.6 * s, 6 * s, 0.5, 0); }
  const bark = createMaterial({ name: 'devtrunk', scatter: true, surface: 'void surface(inout Surface s){ s.albedo=vec3(.09,.075,.06)*(.6+.8*vnoise(vec2(vWP.x*19.+vWP.z*19.,vWP.y*2.))); s.roughness=.9; }' }), leaf = createMaterial({ name: 'devleaf', scatter: true, side: 'double', surface: 'void surface(inout Surface s){ s.albedo=mix(vec3(.035,.06,.016),vec3(.07,.09,.018),fract(vSeed*7.+hash12(floor(vWP.xz*3.))*.6)); s.trans=s.albedo; s.roughness=.55; }' });
  E.scatter.add({ name: 'devtrees', instances: new Float32Array(inst), radius: 4, height: 18, lods: [{ parts: [{ geometry: trunk, material: bark }, { geometry: leaves, material: leaf }], dist: 110 }], shadow: { lods: [0, 0, 0] }, probe: { lod: 0, dist: 34 } });
}

function ground(E, fx, layout) {
  const n = 513, g = new THREE.PlaneGeometry(SIZE, SIZE, n - 1, n - 1).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const mask = new THREE.DataTexture(layout.masks.groundmap, layout.masks.size, layout.masks.size); mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.needsUpdate = true;
  const C = fx.leaves.baked;
  E.add(g, createMaterial({ name: 'devground', defines: { POROUS: 1, RECEIVE_CAR_AO: 1 }, uniforms: { uTrackTex: engineTrack(E), uTrackRect: E.trackRect, uMask: { value: mask }, uLeafC: { value: C.color }, uLeafN: { value: C.normal }, uRippleTex: E.rippleTex, uRain: E.rain }, uniformsGLSL: 'uniform sampler2D uTrackTex,uMask,uRippleTex; uniform vec4 uTrackRect; uniform float uRain; uniform highp sampler2DArray uLeafC,uLeafN;', surface: /* glsl */`
    ${TRACK_GLSL}${RIPPLE_GLSL}
    void surface(inout Surface s){ vec2 p=vWP.xz; vec4 m=texture(uMask,p/${SIZE}.+.5); vec2 t=trackAt(p); float far=smoothstep(26.,8.,distance(vWP,uCam));
      float n=fbm(p*7.), f=fbm(p*31.); s.albedo=vec3(.080,.061,.044)*(.65+.5*n+.35*f); vec2 slope=vec2(0.); float cover=m.r;
      float e=.031; vec2 gr=vec2(trackAt(p+vec2(e,0.)).x-trackAt(p-vec2(e,0.)).x,trackAt(p+vec2(0.,e)).x-trackAt(p-vec2(0.,e)).x); s.albedo*=mix(1.,.60,t.x*.8); s.albedo=mix(s.albedo,s.albedo*vec3(.72,.70,.68),t.y); slope+=gr*1.3; float rim=trackRim(p,t.x)*(.55+.9*vnoise(p*27.)); s.albedo=mix(s.albedo,vec3(.105,.082,.060),rim*.7); slope+=vec2(vnoise(p*61.)-.5,vnoise(p*61.+9.)-.5)*rim*1.4;
      if(far>0.) for(int k=0;k<7;k++){ float S=mix(8.,12.,float(k)/6.); float tw=float(k)*.83+.2; vec2 u=mat2(cos(tw),sin(tw),-sin(tw),cos(tw))*p*S+float(k)*vec2(3.7,9.1), c=floor(u); vec3 h=hash32(c+float(k)*13.); float a=h.x*6.283; vec2 q=(fract(u)-.5)*1.25; q=mat2(cos(a),sin(a),-sin(a),cos(a))*q+.5; vec4 l=textureGrad(uLeafC,vec3(q,floor(h.y*8.)),dFdx(p)*S,dFdy(p)*S); if(h.z<cover*(1.15-.9*t.x)&&l.a>.5&&all(lessThan(abs(q-.5),vec2(.5)))){ s.albedo=l.rgb*(.45+.6*h.x); slope=(texture(uLeafN,vec3(q,floor(h.y*8.))).rg-.5)*1.2+(h.xy-.5)*.4; } }
      s.albedo=mix(mix(vec3(.080,.061,.044),vec3(.12,.075,.042),cover)*(.7+.6*n),s.albedo,far); s.roughness=.92;
      if(m.a>.3){ s.albedo=vec3(.02,.018,.012); s.roughness=.06; slope=rippleAt(p)*.7; s.normal=vec3(0.,1.,0.); }
      s.normal=normalize(s.normal+vec3(-slope.x,0.,-slope.y)); }` }));
}
const engineTrack = E => E.trackTex;

const DRIVES = { // seconds until the picture, then the driver: k = time, s = state
  cruise: { t: 5.5, start: 11, r: RING, v: 13 },
  fast: { t: 5, start: 15, r: RING, v: 19 },
  litter: { t: 5, start: 11, r: RING + 4.1, v: 14 },
  drift: { t: 4.0, start: 11, r: RING, v: 14, kick: 3.2 },
  launch: { t: 1.15, start: 0, r: RING, v: 40 },
  lift: { t: 4.05, start: 13, r: RING, v: 24, off: 3.75 },
  pond: { t: 6, start: 0, r: RING, v: 0, at: 0.27 },
  pop: { t: 3, start: 0, r: RING, v: 0, pop: true },
  idle: { t: 3.5, start: 0, r: RING, v: 0 },
};
const CAMS = { // position and target in car space (x left, z forward), heading only
  chase: [[0.5, 1.55, -5.6], [0.1, 0.65, 1.5], 47], chaseL: [[2.9, 1.5, -5.4], [-0.2, 0.55, 0.6], 47], front: [[3.1, 1.25, 4.6], [-0.3, 0.45, -0.6], 48], side: [[5.6, 1.2, -0.6], [0, 0.45, -0.7], 48], rearlow: [[2.4, 0.55, -5.4], [0.2, 0.35, -1.4], 44], wheel: [[2.3, 0.55, -2.9], [0.75, 0.2, -1.5], 42], pipes: [[1.1, 0.62, -4.0], [0.62, 0.32, -2.3], 34], r02: [[4.9, 1.25, 2.6], [-0.1, 0.42, -0.9], 47], behind: [[2.6, 0.9, -6.4], [0.4, 0.2, -2.2], 45], back: [[0.6, 1.0, -9], [0, 0.35, -2], 40], look: [[0, 1.6, 1.5], [0, 2.6, 12], 55], up: [[2.5, 1.5, -5], [0, 4.4, 6], 62], glade: [], sun: [[0, 1.5, -5], 'sun', 55], bank: [[-1.6, 1.5, 1], [-12, 0.1, 4], 55], ground: [[1.7, 0.9, -4.6], [1.1, 0, -3.2], 45], top: [[0.01, 9, -3], [0, 0, -3], 50],
};

const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); // lets the page answer while a long drive is computed

async function main() {
  const crowns = [], lab = await createLab({ stubTrees: false, ground: false, car: false, height, crowns }), E = lab.engine, layout = stubLayout(), q = lab.q, w = q.get('w') || 'bedeckt';
  forest(E, crowns); lab.setCrowns(crowns); E.setWeather(w); if (q.get('mb') === '0') E.post.settings.motionBlur = 0;
  const fx = window.fx = createFx(E, layout); fx.setWeather(w); ground(E, fx, layout);
  const car = window.car = await gameCar(E); car.root.updateMatrixWorld(true); fx.setCar(car.root);
  const surfaceAt = (x, z) => { const d = ringDist(x, z), p = (x - POND[0]) ** 2 + (z - POND[1]) ** 2; return p < 9 ? { ...SURFACES.dirt, type: 'water' } : d < LANE - 0.2 ? SURFACES.dirt : d < LANE + 0.35 ? SURFACES.gravel : SURFACES.litter; };
  const normalAt = (x, z, o) => { const e = 0.3, a = height(x - e, z) - height(x + e, z), b = height(x, z - e) - height(x, z + e), l = Math.hypot(a, 2 * e, b); o[0] = a / l; o[1] = 2 * e / l; o[2] = b / l; return o; };
  const vehicle = createVehicle({ spec: CAR, world: { heightAt: height, normalAt, surfaceAt, collide: () => null } }), input = { throttle: 0, brake: 0, handbrake: 0, steer: 0, autoGears: true };
  // hide=puffs,leaves,clods,crumbs,rain,splash,mist,specks,flames : tells which effect a mark in the picture comes from.
  const parts = { puffs: fx.dust.mesh, leaves: fx.leaves.mesh }, hidden = (q.get('hide') || '').split(',').filter(Boolean); for (const s of [E.scene, E.late.fineScene, E.late.softScene]) s.traverse(o => { if (o.name.startsWith('fx:')) parts[o.name.slice(3)] = o; }); for (const n of hidden) parts[n]?.layers.disableAll();
  const cam = lab.camera, pos = new THREE.Vector3(), tgt = new THREE.Vector3(); let current = w, drive = DRIVES.cruise, clock = 0, rig = CAMS.chase;

  function step(render, dt = DT) {
    const s = vehicle.state, d = drive, x = s.pos[0], z = s.pos[2], rho = Math.hypot(x, z), yaw = Math.atan2(2 * (s.quat[0] * s.quat[2] + s.quat[3] * s.quat[1]), 1 - 2 * (s.quat[0] ** 2 + s.quat[1] ** 2));
    // The ring is driven with the centre on the left. Aim at a point ahead on the wanted radius.
    const a = Math.atan2(x, z) + Math.max(5, s.speed * 0.62) / d.r, want = Math.atan2(Math.sin(a) * d.r - x, Math.cos(a) * d.r - z); let err = want - yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
    const coast = d.off && clock > d.off; input.steer = Math.max(-1, Math.min(1, err * 2.6)); input.throttle = coast ? 0 : d.v ? Math.max(0, Math.min(1, (d.v - s.speed) * 0.35 + 0.25)) : 0; input.brake = 0; input.handbrake = 0;
    if (d.kick && clock > d.kick) { const k = clock - d.kick; input.handbrake = k < 0.42 ? 1 : 0; input.throttle = k < 0.35 ? 0.2 : 1; input.steer = k < 0.5 ? 1 : Math.max(-1, Math.min(1, err * 2.2 + (rho > RING + 1 ? 0.2 : 0))); }
    if (d === DRIVES.launch) { input.throttle = 1; vehicle.aids.traction = 0; } else vehicle.aids.traction = 1;
    vehicle.step(dt, input); clock += dt; car.update(s); place(s); fx.update(dt, cam, s);
    if (render) E.render(cam, dt); else { E.time += dt; }
  }
  function place(s) {
    if (rig === CAMS.glade) { const u = G.uSunDir.value, l = Math.hypot(u.x, u.z), x = u.x / l * 109, z = u.z / l * 109; cam.position.set(x, height(x, z) + 1.5, z); tgt.set(x + (u.x * 0.8 + u.z * 0.6) / l, cam.position.y + 0.02, z + (u.z * 0.8 - u.x * 0.6) / l); cam.fov = 50; cam.lookAt(tgt); cam.updateMatrixWorld(); return; }
    const sideways = Math.atan2(s.vel[0], s.vel[2]), yaw = Math.atan2(2 * (s.quat[0] * s.quat[2] + s.quat[3] * s.quat[1]), 1 - 2 * (s.quat[0] ** 2 + s.quat[1] ** 2)), mix = Math.abs(s.speed) > 3 ? 0.35 : 0; let turn = sideways - yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); const h = yaw + turn * mix, c = Math.cos(h), n = Math.sin(h), [p, t, f] = rig, y0 = s.pos[1], sun = G.uSunDir.value;
    pos.set(s.pos[0] + p[0] * c + p[2] * n, 0, s.pos[2] - p[0] * n + p[2] * c); pos.y = Math.max(y0 + p[1], height(pos.x, pos.z) + 0.25); tgt.set(s.pos[0] + t[0] * c + t[2] * n, y0 + t[1], s.pos[2] - t[0] * n + t[2] * c); if (t === 'sun') tgt.copy(pos).add(new THREE.Vector3(sun.x, 0.12, sun.z)); cam.position.copy(pos); cam.fov = f; cam.lookAt(tgt); cam.updateMatrixWorld();
  }
  // Contact sheet of the baked textures: leaves (colour, normal), puffs (light, body).
  const sheet = new Pass('sheet', `uniform sampler2DArray tA,tB,tC,tD; void main(){ vec2 p=vec2(uv.x,1.-uv.y)*vec2(8.,6.); vec2 c=floor(p); vec3 q=vec3(fract(p.x),1.-fract(p.y),c.x); vec3 bg=vec3(.18); if(c.y<1.){ vec4 t=texture(tA,q); o=vec4(mix(bg,t.rgb,t.a),1.); } else if(c.y<2.) o=vec4(texture(tB,q).rgb,1.); else if(c.x>5.) o=vec4(bg,1.); else if(c.y<3.) o=vec4(texture(tC,q).rgb,1.); else if(c.y<4.) o=vec4(texture(tD,q).rgb,1.); else { vec4 a=texture(tC,q),b=texture(tD,q); vec3 e=c.y<5.?vec3(a.z*.8+a.w*.2+b.x*.3):vec3(1.,.8,.5)*(a.x*1.1)+vec3(.3,.4,.6)*(a.z*.6+b.x*.3); o=vec4(mix(vec3(.05),e*.6,b.z),1.); } o.rgb=pow(o.rgb,vec3(1./2.2)); }`, { tA: { value: fx.leaves.baked.color }, tB: { value: fx.leaves.baked.normal }, tC: { value: fx.dust.mesh.material.uniforms.uPuffLight.value }, tD: { value: fx.dust.mesh.material.uniforms.uPuffBody.value } });
  window.__shot = async name => {
    if (name === 'sheet') { sheet.render(E.renderer, null); return; }
    if (name.startsWith('+')) { for (let i = 0; i < +name.slice(1).split('_')[0]; i++) step(true); return; }
    const [a, b, now = w] = name.split('-'); if (now !== current) { current = now; E.setWeather(now); fx.setWeather(now); } drive = DRIVES[a]; rig = CAMS[b]; clock = 0; vehicle.reset(0, drive.r, Math.PI / 2);
    if (drive.at) vehicle.reset(Math.sin(drive.at) * drive.r, Math.cos(drive.at) * drive.r, Math.PI / 2 + drive.at); if (drive.start) launchAt(drive.start);
    car.update(vehicle.state); place(vehicle.state); fx.reset(); E.post.reset = true; const total = Math.round(drive.t / DT), shown = 26; for (let i = 0; i < total; i++) { if (i === total - shown) E.post.reset = true; if (drive.pop && i === total - 4) { const r = () => 0.62; fx.exhaust.pop(E.time, 0, 1, r); fx.exhaust.pop(E.time, 1, 0.6, r); } step(i >= total - shown); if (i % 12 === 11) await breathe(); }
    if (q.get('peek')) console.log(name, JSON.stringify(window.info()));
  };
  // The physics starts at rest: roll up to speed on a private clock before the effects begin.
  function launchAt(v) { const keep = drive; for (let i = 0; i < 1500 && vehicle.state.speed < v; i++) { const s = vehicle.state, a = Math.atan2(s.pos[0], s.pos[2]) + 7 / keep.r, yaw = Math.atan2(2 * (s.quat[0] * s.quat[2] + s.quat[3] * s.quat[1]), 1 - 2 * (s.quat[0] ** 2 + s.quat[1] ** 2)); let e = Math.atan2(Math.sin(a) * keep.r - s.pos[0], Math.cos(a) * keep.r - s.pos[2]) - yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); input.steer = Math.max(-1, Math.min(1, e * 2.5)); input.throttle = 0.8; input.handbrake = 0; vehicle.step(DT, input); } }
  window.info = () => ({ sim: peek(), speed: vehicle.state.speed, drift: vehicle.state.driftAngle, slide: vehicle.state.wheels.map(o => +o.slideSpeed.toFixed(2)), slip: vehicle.state.wheels.map(o => +o.slipping.toFixed(2)), surface: vehicle.state.wheels.map(o => o.surface), rpm: vehicle.state.rpm, load: vehicle.state.engineLoad, fx: fx.stats(), programs: E.renderer.info.programs.length, timers: Object.fromEntries(Object.entries(E.timers).map(([k, x]) => [k, +x.toFixed(2)])) });
  // Numbers from the leaf simulation: how many are in the air, how high and how fast.
  function peek() { const n = Math.sqrt(fx.leaves.mesh.geometry.instanceCount), a = new Float32Array(n * n * 4), b = new Float32Array(n * n * 4), t = fx.leaves.sim.states[fx.leaves.sim.at]; E.renderer.readRenderTargetPixels(t, 0, 0, n, n, a, undefined, 0); E.renderer.readRenderTargetPixels(t, 0, 0, n, n, b, undefined, 1);
    let air = 0, seen = 0, fall = 0, bad = 0, high = 0, fast = 0, near = 0; const s = vehicle.state; for (let i = 0; i < n * n; i++) { const k = i * 4, h = a[k + 1] - height(a[k], a[k + 2]); if (!Number.isFinite(a[k] + b[k])) bad++; if (b[k + 3] > 0.5) { seen++; if (a[k + 3] < 0) { if (i < 288) fall++; else air++; high = Math.max(high, h); fast = Math.max(fast, Math.hypot(b[k], b[k + 1], b[k + 2])); } if (Math.hypot(a[k] - s.pos[0], a[k + 2] - s.pos[2]) < 4) near++; } } return { air, fall, seen, near, bad, high, fast }; }
  window.__ready = true;
  if (q.get('live')) { drive = { ...DRIVES.fast, kick: 1e9 }; vehicle.reset(0, RING, Math.PI / 2); const loop = () => { step(true); requestAnimationFrame(loop); }; loop(); }
}
main().catch(fail);
