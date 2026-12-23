// The forest floor: height mesh with continuous LOD, layered ground material, loose 3D debris around the camera.
import * as THREE from 'three';
import { G } from '../core/globals.js';
import { applyMaterial } from '../core/material.js';
import { LAYER } from '../core/layers.js';
import { Debris } from './terrain/debris.js';
import { bakeLeaves } from './terrain/leaves.js';
import { buildGround, extraTexture, groundSampler, macroTexture, maskSampler, maskTexture } from './terrain/masks.js';
import { probeDisc, TerrainTree } from './terrain/mesh.js';
import { createGroundMaterial } from './terrain/surface.js';
import { tileSteps } from './terrain/tiles.js';

/** Tyre tracks: other modules put a texture (r = pressed or bare soil, g = fresh skid) and its world rectangle here. */
export function ensureTrackHook(engine) {
  if (!engine.trackTex) { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; engine.trackTex = { value: t }; }
  engine.trackRect ??= { value: new THREE.Vector4(0, 0, 1, 1) };
}

/** The baked look of the ground, step by step. Loading screens can use prepareTerrain, createTerrain does it in one go otherwise. */
function* bakeSteps(engine) {
  const r = engine.renderer, leaves = bakeLeaves(r); yield 0.1;
  const tiles = yield* tileSteps(r, leaves, engine.quality.name === 'low' ? 512 : 1024); return { leaves, tiles };
}
/** Optional: bakes in small steps, calls progress(0..1) and lets the page breathe in between. Hand the result to createTerrain. */
export async function prepareTerrain(engine, progress = () => {}) {
  for (const steps = bakeSteps(engine); ;) { const { value, done } = steps.next(); if (done) return value; progress(value); await new Promise(f => { const c = new MessageChannel(); c.port1.onmessage = f; c.port2.postMessage(0); }); }
}
function bakeAll(engine) { for (const steps = bakeSteps(engine); ;) { const { value, done } = steps.next(); if (done) return value; } }

/**
 * createTerrain(engine, layout, baked?) -> { update(camera), dispose(), ground, heightAt, leaves, tiles, stats }
 * layout: see docs/CONTRACT.md; needs size, terrainAt or heightAt, masks. Stands on the 0.5 m grid given to engine.setGround, or makes one.
 */
export function createTerrain(engine, layout, baked = bakeAll(engine)) {
  const half = layout.size / 2, q = engine.quality, ground = buildGround(layout, G.uGroundTex.value), heightAt = groundSampler(ground);
  if (!ground.shared) engine.setGround(ground); ensureTrackHook(engine);
  const { leaves, tiles } = baked, own = { masks: maskTexture(layout.masks), extra: extraTexture(layout), macro: macroTexture() };
  const uniforms = { uGC: { value: tiles.color }, uGD: { value: tiles.detail }, uMaskTex: { value: own.masks }, uExtraTex: { value: own.extra }, uMacro: { value: own.macro }, uTrackTex: engine.trackTex, uTrackRect: engine.trackRect, uWorld: { value: new THREE.Vector4(-half, -half, 1 / layout.size, 0) }, uProbePos: { value: engine.probe.pos } };

  const tree = new TerrainTree(ground), uRelief = { value: new THREE.Vector2() }; // reach in metres, steps
  const mat = createGroundMaterial({ ...uniforms, uMorph: tree.uMorph, uEnv: engine.probe.uEnv, uRelief });
  const mesh = applyMaterial(new THREE.Mesh(tree.geometry), mat, { shadow: false, probe: false }); mesh.frustumCulled = false; mesh.name = 'terrain'; mesh.renderOrder = 20; /* the most expensive surface comes last, so that nothing is computed below leaves and trunks */ engine.addMesh(mesh);
  // The reflection cube looks in all directions, so it gets its own coarse disc instead of the culled patches.
  const disc = applyMaterial(new THREE.Mesh(probeDisc()), createGroundMaterial(uniforms, { disc: true }), { shadow: false }); disc.frustumCulled = false; disc.name = 'terrainProbe'; engine.addMesh(disc); disc.layers.set(LAYER.PROBE);

  const { extra, extraSize: en } = layout.masks, waterAt = (x, z) => extra[(Math.min(en - 1, Math.max(0, Math.floor((z + half) / layout.size * en))) * en + Math.min(en - 1, Math.max(0, Math.floor((x + half) / layout.size * en)))) * 4 + 2] / 255;
  const debris = new Debris(engine, { heightAt, half, leaves, waterAt, maskAt: maskSampler(layout.masks, half), masks: { uMaskTex: uniforms.uMaskTex, uExtraTex: uniforms.uExtraTex, uWorld: uniforms.uWorld } });

  return {
    ground, heightAt, leaves, tiles, uniforms, tree, debris, stats: { terrain: tree.stats, debris: debris.stats },
    update(camera) { const n = engine.quality.relief; uRelief.value.set(n ? 9 : 0.01, Math.max(n, 1)); camera.updateMatrixWorld(); camera.updateProjectionMatrix(); tree.update(camera, engine.quality.lod); debris.update(camera); },
    dispose() {
      debris.dispose();
      for (const m of [mesh, disc]) { engine.scene.remove(m); engine.meshes.splice(engine.meshes.indexOf(m), 1); m.geometry.dispose(); for (const k of ['main', 'pre', 'probe']) m.userData.mats[k]?.dispose(); }
      for (const t of [...Object.values(own), leaves.color, leaves.normal, tiles]) t.dispose();
    },
  };
}
