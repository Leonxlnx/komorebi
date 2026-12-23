// Uniforms shared by reference between all materials and passes. Change .value here and every shader sees it.
import * as THREE from 'three';
const v = value => ({ value });
export const MAX_CASCADES = 3;
export const G = {
  uTime: v(0), uPrevTime: v(0), uFrame: v(0),
  uCam: v(new THREE.Vector3()),
  uViewProj: v(new THREE.Matrix4()),      // without jitter, for motion vectors
  uPrevViewProj: v(new THREE.Matrix4()),
  uRes: v(new THREE.Vector4(1, 1, 1, 1)), // internal render size, 1/size
  uNoise: v(null),                        // 128x128 RGBA blue-ish noise
  // sun and sky
  uSunDir: v(new THREE.Vector3(0.3, 0.9, 0.2)), uSunCol: v(new THREE.Vector3(1, 1, 1)),
  uSkySH: v(Array.from({ length: 9 }, () => new THREE.Vector3())), // radiance SH, cosine kernel not applied
  uEnv: v(null), uEnvMips: v(7),
  uGroundBounce: v(new THREE.Vector3(0.09, 0.07, 0.05)), uLeafBounce: v(new THREE.Vector3(0.125, 0.145, 0.088)),
  // sky visibility volume (L1 SH of open sky) and sun transmittance through the canopy
  uVisTex: v(null), uSunVisTex: v(null), uVisRect: v(new THREE.Vector4(-512, -512, 1024, 1024)), uVisH: v(36),
  uLaneTex: v(null),                      // metres to the nearest lane edge, see Engine.setLanes
  uGroundTex: v(null), uGroundRect: v(new THREE.Vector4(-512, -512, 1024, 1024)),
  // shadows
  uShadowTex: v(null), uShadowMat: v(Array.from({ length: MAX_CASCADES }, () => new THREE.Matrix4())),
  uShadowPx: v(new THREE.Vector4(3072, 2048, 2048, 1024)), // texels: atlas, side of the fine map, side of the coarse maps
  uShadowInfo: v(Array.from({ length: MAX_CASCADES }, () => new THREE.Vector4())), // xy atlas offset, z texel world size, w depth range
  uSunSoft: v(0.05),                      // penumbra radius in metres
  uMip: v(0),                             // textures are read this many mip levels sharper when the picture is put together from several frames
  uTaps: v(6),                            // shadow samples per pixel
  uAO: v(null), uAOStrength: v(1),
  // the car darkens the ground below it (soft box occluder)
  uCarInv: v(new THREE.Matrix4()), uCarOn: v(0), uSight: v(new THREE.Vector4()),
  // weather
  uWet: v(0), uWind: v(new THREE.Vector4(0.8, 0.6, 0.5, 0.7)), // dir xz, strength, gust speed
  uFogDensity: v(0.002), uFogHeight: v(40), uFogCol: v(new THREE.Vector3(0.5, 0.55, 0.6)), uFogBase: v(0),
  uHeadPos: v([new THREE.Vector3(), new THREE.Vector3()]), uHeadDir: v(new THREE.Vector3(0, 0, 1)), uHeadCol: v(new THREE.Vector3(0, 0, 0)),
  uBrakePos: v(new THREE.Vector3()), uBrakeCol: v(new THREE.Vector3(0, 0, 0)),
};
