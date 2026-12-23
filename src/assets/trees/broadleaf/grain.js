// Leaf grain for crowns seen from a distance. Baked leaves shrink below a few pixels after some metres, the mips average them and a card turns into one flat sheet.
// The grain is a small tile of overlapping leaves that is laid over the card at the scale at which one leaf covers about three pixels, whatever the distance.
import * as THREE from 'three';
import { rng } from '../../../core/rng.js';

const SIZE = 256, ACROSS = 16; // texels, leaves side by side
let tile = null;

/** Repeating tile. r, b: two random values per leaf, g: how high the leaf lies in the pile, equalised: a share t of the area is below t, so that a threshold cuts exactly that share away. */
export function grainTile() {
  if (tile) return tile;
  const r = rng('leaf-grain'), count = ACROSS * ACROSS * 6, top = new Uint16Array(SIZE * SIZE), area = new Uint32Array(count + 1), value = new Uint8Array((count + 1) * 2), unit = SIZE / ACROSS;
  for (let i = 1; i <= count; i++) {
    const x = r() * SIZE, y = r() * SIZE, a = r() * 6.2831853, c = Math.cos(a), s = Math.sin(a), long = unit * r.range(0.6, 0.95), wide = long * r.range(0.42, 0.62), R = Math.ceil(long); value[i * 2] = r() * 255; value[i * 2 + 1] = r() * 255;
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const l = (u * c + v * s) / long, w = Math.abs(v * c - u * s) / wide; if (w < 1 - l * l) top[((y + v + SIZE) & (SIZE - 1)) * SIZE + ((x + u + SIZE) & (SIZE - 1))] = i; }
  }
  for (const i of top) area[i]++;
  const rank = new Float32Array(count + 1); let sum = 0; for (let i = 0; i <= count; i++) { rank[i] = (sum + area[i] * 0.5) / top.length; sum += area[i]; }
  const data = new Uint8Array(SIZE * SIZE * 4); top.forEach((i, k) => { data[k * 4] = value[i * 2]; data[k * 4 + 1] = rank[i] * 255; data[k * 4 + 2] = value[i * 2 + 1]; data[k * 4 + 3] = 255; });
  tile = new THREE.DataTexture(data, SIZE, SIZE); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.magFilter = THREE.LinearFilter; tile.generateMipmaps = true; tile.needsUpdate = true;
  return tile;
}

/** leafGrain(p, shift): p = place on the card in leaves, it sticks to the card and does not swim. Fills gGrain (r, g, b of the tile) and gFar: 0 where the real leaves are big enough to be seen, 1 where they are not.
 *  Sprigs of about five leaves lie on top at their real size: they break up the card where motion blur wipes the single leaves away. */
export const GRAIN = /* glsl */`
vec3 gGrain=vec3(.5,1.,.5); float gFar=0.;
void leafGrain(vec2 p,vec2 shift){
  vec2 x=dFdx(p),y=dFdy(p); float px=log2(max(sqrt(.5*(dot(x,x)+dot(y,y))),1e-4)),L=-px-1.585; gFar=smoothstep(2.,-.5,L); L=min(L,0.); // L: octaves between a real leaf and one of three pixels
  float k=floor(L),f=L-k,s=exp2(k)/${ACROSS}.,lod=px+k+${Math.log2(SIZE / ACROSS).toFixed(1)}; vec2 u=p*s; // two neighbouring octaves blend into each other
  vec3 leaf=mix(textureLod(uGrain,u+shift,lod).rgb,textureLod(uGrain,u.yx*2.+shift.yx+.37,lod+1.).rgb,f),sprig=textureLod(uGrain,p/${ACROSS * 5}.+shift.yx,max(px+1.7,0.)+1.5).rgb-.5;
  gGrain=saturate((leaf-.5)*1.4/sqrt(f*f+(1.-f)*(1.-f))+sprig*1.5+.5); }`;
