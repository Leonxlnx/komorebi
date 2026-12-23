// Neutral car viewer so that every car variant is judged under identical light and cameras.
//   ?v=a|b|c|final   which build to load      ?mode=paint|zebra|clay|wire
// Shots: front34 (R01), side (R02), rear34r (R03), rear34l (R05), front, rear, top, cockpit, nose, tail, sidefar, wheel
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const q = new URLSearchParams(location.search), mode = q.get('mode') || 'paint';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();

// Forest-like surroundings: bright opening above, dark trunks all around, brown ground.
const env = new THREE.Mesh(new THREE.SphereGeometry(50, 64, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec3 d;
  float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fb(vec2 p){ return n(p)*.5+n(p*2.1)*.25+n(p*4.3)*.125+n(p*8.7)*.0625; }
  void main(){ vec3 v=normalize(d); float a=atan(v.x,v.z); 
    vec2 k=v.xz/(abs(v.y)+.25); float canopy=smoothstep(.36,.56,fb(k*3.2)+.33*smoothstep(1.1,.0,length(k*vec2(1.6,.5))));
    vec3 sky=vec3(1.5,1.65,1.8)*canopy+vec3(.03,.045,.02)*(1.-canopy);
    float tr=smoothstep(.62,.7,n(vec2(a*14.,1.)))*smoothstep(.5,.0,v.y);
    vec3 wall=mix(vec3(.012,.02,.009),vec3(.06,.09,.03),fb(vec2(a*9.,v.y*9.))*smoothstep(-.1,.7,v.y))+tr*vec3(.05,.045,.035);
    vec3 up=mix(wall,sky,smoothstep(.22,.62,v.y)); vec3 gr=vec3(.10,.08,.06)*(.7+.6*fb(v.xz/(abs(v.y)+.1)*4.));
    gl_FragColor=vec4(mix(gr,up,smoothstep(-.02,.02,v.y)),1.); }` }));
const envScene = new THREE.Scene(); envScene.add(env);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(envScene, 0, 0.1, 100).texture;
scene.background = new THREE.Color(0x2a2c28);
const key = new THREE.DirectionalLight(0xfff4e6, 0.8); key.position.set(2, 7, 1.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6;
Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 14 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.01; scene.add(key);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x4a4138, roughness: 0.95 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const P = (o, phys = false) => new (phys ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ side: THREE.DoubleSide, ...o });
const MATS = {
  paint: P({ color: 0x0b1012, metalness: 0.75, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03 }, true),
  carbon: P({ color: 0x0a0a0b, metalness: 0.2, roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.2 }, true),
  blackPlastic: P({ color: 0x050505, roughness: 0.6 }), dark: P({ color: 0x010101, roughness: 0.95 }), gap: P({ color: 0x000000, roughness: 1 }),
  chrome: P({ color: 0xd8d8d8, metalness: 1, roughness: 0.12 }), steel: P({ color: 0x7a7a7c, metalness: 1, roughness: 0.35 }), rim: P({ color: 0x4a4b4e, metalness: 1, roughness: 0.28 }),
  glass: P({ color: 0x080808, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.35 }), lens: P({ color: 0x101214, roughness: 0.03, transparent: true, opacity: 0.45 }),
  lightWhite: P({ color: 0x222222, emissive: 0xffffff, emissiveIntensity: 2.5 }), lightRed: P({ color: 0x300000, emissive: 0xff1808, emissiveIntensity: 1.2 }), lightRedOff: P({ color: 0x330202, roughness: 0.15 }),
  leatherRed: P({ color: 0x8c542c, roughness: 0.5 }), hoopLeather: P({ color: 0x774626, roughness: 0.55 }), thread: P({ color: 0xaa7c55, roughness: 0.8 }), enamel: P({ color: 0x1a2350, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03 }, true), rimFace: P({ color: 0x9c7246, metalness: 0.75, roughness: 0.32 }), rimDark: P({ color: 0x050505, roughness: 0.6 }), leatherBlack: P({ color: 0x0d0d0d, roughness: 0.6 }), alcantara: P({ color: 0x111112, roughness: 0.95 }),
  rubber: P({ color: 0x0c0c0c, roughness: 0.9 }), caliper: P({ color: 0x6b5038, metalness: 0.6, roughness: 0.35 }), disc: P({ color: 0x55565a, metalness: 0.9, roughness: 0.4 }),
  skin: P({ color: 0xa87458, roughness: 0.6 }), cloth: P({ color: 0x2c2f35, roughness: 0.95 }), hair: P({ color: 0x0a0807, roughness: 0.9 }), plate: P({ color: 0xc9c4ad, roughness: 0.5 }), emblem: P({ color: 0xc8c8c8, metalness: 1, roughness: 0.2 }), screen: P({ color: 0x050608, emissive: 0x223344, emissiveIntensity: 0.6, roughness: 0.1 }),
};
const zebra = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying vec3 n,p; void main(){ n=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); p=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: 'varying vec3 n,p; void main(){ vec3 N=normalize(n); vec3 v=normalize(p-cameraPosition); if(dot(N,v)>0.)N=-N; vec3 r=reflect(v,N); float a=atan(length(r.xz),r.y)*14.; float s=smoothstep(-.15,.15,sin(a)); gl_FragColor=vec4(vec3(s*.9+.05),1.); }' });
const clay = new THREE.MeshStandardMaterial({ color: 0x9a9a98, roughness: 0.55, side: THREE.DoubleSide });

export function partsToGroup(car) {
  const g = new THREE.Group(); let tris = 0; const missing = new Set();
  const add = (parent, p) => {
    const geo = p.geometry; if (!geo.attributes.normal) geo.computeVertexNormals();
    tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    if (!MATS[p.material]) missing.add(p.material);
    const m = new THREE.Mesh(geo, mode === 'zebra' ? zebra : mode === 'clay' ? clay : mode === 'wire' ? new THREE.MeshBasicMaterial({ wireframe: true, color: 0xffffff }) : MATS[p.material] || clay);
    m.castShadow = m.receiveShadow = !['glass', 'lens'].includes(p.material); m.name = p.name; parent.add(m);
  };
  for (const p of car.parts || []) add(g, p);
  for (const w of car.wheels || []) { const wg = new THREE.Group(); wg.position.set(...w.position); wg.rotation.y = w.steer || 0; for (const p of w.parts) add(wg, p); g.add(wg); }
  if (missing.size) console.log('unknown materials:', [...missing].join(','));
  g.userData.tris = tris; return g;
}

const cam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 200);
const V = { front34: [[2.9, 1.35, 4.7], [0.0, 0.52, 0.35], 44], side: [[5.6, 1.15, 1.6], [0, 0.5, 0.15], 44], rear34r: [[-2.35, 1.75, -5.3], [-0.05, 0.55, -0.3], 44], rear34l: [[3.7, 1.6, -4.6], [0.05, 0.55, -0.25], 44],
  front: [[0, 0.95, 6.6], [0, 0.5, 0], 34], rear: [[0, 1.15, -6.6], [0, 0.55, 0], 34], top: [[0.001, 9.5, 0], [0, 0, 0], 32], cockpit: [[1.7, 2.1, -0.2], [0, 0.75, 0.0], 50], nose: [[1.3, 0.9, 3.9], [0.35, 0.45, 1.9], 40], tail: [[1.2, 0.85, -3.8], [0.2, 0.5, -2.0], 42], sidefar: [[14, 0.75, 0], [0, 0.55, 0], 21], wheel: [[2.6, 0.55, 2.0], [0.85, 0.36, 1.36], 30], orbit1: [[4.2, 2.6, 3.4], [0, 0.45, 0], 42], orbit2: [[-3.6, 2.8, -3.8], [0, 0.45, 0], 42] };
window.__shot = async name => { const [p, t, f] = V[name]; cam.position.set(...p); cam.up.set(0, name === 'top' ? 0 : 1, name === 'top' ? 1 : 0); cam.lookAt(...t); cam.fov = f; cam.updateProjectionMatrix(); renderer.render(scene, cam); renderer.render(scene, cam); };
try {
  const LOAD = { a: () => import('../src/assets/car/a/build.js'), b: () => import('../src/assets/car/b/build.js'), c: () => import('../src/assets/car/c/build.js'), fit: () => import('../src/assets/car/fittings/build.js'), final: () => import('../src/assets/car/build.js') };
  const t0 = performance.now(), mod = await LOAD[q.get('v') || 'final'](); const car = await mod.buildCar(); const ms = performance.now() - t0;
  const g = partsToGroup(car); scene.add(g);
  console.log(`car built in ${ms.toFixed(0)} ms, ${Math.round(g.userData.tris)} tris, ${(car.parts || []).length} parts`);
  await window.__shot('front34'); window.car = car; window.__ready = true;
} catch (e) { console.error(e.stack || e); window.__error = String(e.stack || e); }
