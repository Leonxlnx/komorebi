# KOMOREBI: units, render core and interfaces

three.js 0.188 is only the WebGL 2 base, everything on top is made here.

## Conventions
- Units are metres, seconds, kilograms, radians. Y is up. World is right-handed.
- Car local space: +Z forward, +X = LEFT side of the car, +Y up. Origin on the ground plane, midway between the axles in Z, centred in X.
- Car dimensions (all modules use `src/assets/car/spec.js`): length 4.66, width 1.98, height about 1.16 (hump tops), wheelbase 2.72, front track 1.68, rear track 1.66 (centre to centre), wheel radius front 0.352, rear 0.360, tyre width 0.275 front, 0.330 rear, rim radius 0.275 front, 0.280 rear.
- Colours in code are linear unless the name ends in `SRGB`. Albedo must be physically plausible (dark soil 0.03 to 0.08, leaves 0.04 to 0.12, dry leaves 0.12 to 0.3).
- ES modules, no TypeScript, no extra npm packages, no external files, no network. Only three.js.
- Deterministic: use the seeded RNG in `src/core/rng.js`, never Math.random for assets.
- Clean, readable code. Short comments that explain why. No dead code.
- WebGL2 on this GPU (ANGLE D3D11) has only 16 fragment texture units in total. The core uses 8. A material may use at most 7 own samplers. Use texture arrays.

## Tools
- `node tools/shot.mjs --page dev/<x>.html --shots a,b --out stills/<dir> --w 1536 --h 1125 [--q "k=v"] [--eval "js expr"]` renders with the real GPU in a shared headless Chrome. The page must set `window.__ready = true`, and may define `async window.__shot(name)`.
- Page skeleton: `<!doctype html><link rel="icon" href="data:,"><body style="margin:0"><script type="module" src="/dev/<x>.js"></script>`. The server bundles .js files below /src and /dev on the fly.

## Render core (src/core)
Own pipeline in WebGL2: shadow cascades, live reflection cube at the car, one geometry pass that writes what a surface is made of, GTAO, one light pass for the whole picture, car lacquer and glass lit while they are drawn, air, temporal upsampling, motion blur, bloom, grade.
Light comes from a sky visibility volume (2 m grid): bright lane, dark forest interior. Materials never contain light code, they describe surfaces.

`createMaterial({...})` in src/core/material.js (read the comment there) returns a set { main, pre, shadow, probe, withLod }. Attach with `applyMaterial(mesh, set, { shadow, probe })` + `engine.addMesh(mesh)`, or `engine.add(geometry, set)`.
- `surface`: `void surface(inout Surface s)` sets s.albedo, s.normal (world), s.roughness, s.metallic, s.f0 (0.04), s.ao, s.trans (light through leaves, about as bright as albedo), s.sheen, s.emissive, s.clearcoat (needs define CLEARCOAT). Reads vWP (world pos), vN, vTan, vUV, vCol, vSeed (0..1 per instance), vRelH (height above ground), uCam, uTime, uWet.
- `alpha`: `float alphaAt()` turns on alpha testing (temporal dithering is built in). Sample coverage with BAKE_GLSL `mipAlpha(a, uv, texSize)` so foliage does not thin out in the distance.
- `vertex`: optional `void vertexObject(inout Vertex v)` (object space) and `vec3 vertexWorld(vec3 wp, Vertex v, float t)` (animation, must be a pure function of t, motion vectors come from it). `windOffset(wp, bend, flutter, phase, t)` is available in the vertex stage, `groundHeight(xz)` too.
- `vertexDecl`: vertex-only declarations such as own instanced attributes. For free instances use an identity modelMatrix and write world positions in vertexObject.
- `attrs: ['uv','color','tangent']` if the geometry has them (color is vec4). `scatter: true` for scatter instances. `side: 'double'` for leaves. defines: POROUS (gets wet), RECEIVE_CAR_AO (ground and anything low next to the car).
- GLSL helpers: hash11 hash12 hash22 hash32 hash13 vnoise vnoise3 fbm octEnc octDec srgb luma saturate sq.
- Max 7 own samplers per material. Prefer sampler2DArray.

`engine.scatter.add({ name, instances, radius, height, lods, fade, shadow: { lods: [1,2,2] }, probe: { lod, dist }, cap })` draws many instances with LOD cross fades. instances = Float32Array with 8 numbers each: x, y, z, scale, yaw, leanX, leanZ, seed. lods = [{ parts: [{ geometry, material: set }], dist }]. Shadow lists use the LOD per cascade (near 9 m, mid 30 m, far 90 m). All lists of one pass share one instance buffer (`src/core/pool.js`) that is uploaded once, because hundreds of small uploads between the draw calls stall the graphics card. `grove: true` marks extra undergrowth that only ultra and max draw.

`src/core/bake.js`: bakeMaterial, prepareForBake, bakeArray, bakeCamera, BAKE_GLSL. Model real geometry (leaves, twigs, bark, needles), photograph it into texture arrays (albedo + coverage, normal + height + ao). This is how all textures are made: no flat painted noise where real shapes are visible in the reference.

`dev/lab.js` createLab() gives you a lane through stand-in forest with the right light, weather (`w=bedeckt|golden|nebel|regen|nacht`), shots road, low, side, far, down plus your own, and window.bench() for triangle counts and GPU ms per pass.

Quality levels live in `QUALITY` in `src/core/engine.js`: low, medium, high, ultra, max. Budgets for the main view: 1.6 M triangles at "high", 5 M at "max". Shadows stay below 1.0 M per frame on average.

## World layout data (src/world/layout.js)
createLayout(seed) -> heights 1025x1025 (1 m), heightAt, roads, masks roadmap and groundmap 2048x2048 RGBA8 covering the 1024 m world (roadmap: lane core, lane edge and gravel shoulder, wheel ruts, encoded distance to the lane; groundmap: litter, moss and grass, rock, wetness), placements, props, colliders. The GPU ground texture has 0.5 m spacing (2049x2049) and is what `groundHeight()` reads.
