// Autumn colours of the Japanese maple, shared by the crowns (materials.js) and the fallen leaves below them (world/terrain/surface.js).
import { CODE } from '../../../world/layout/mapleway.js';

/** Linear albedo of a leaf. h: 0 gold, 1/3 orange, 2/3 red, 1 wine red. */
export const FALL_GLSL = /* glsl */`
vec3 fallColour(float h){ vec3 c=mix(vec3(.37,.200,.030),vec3(.34,.098,.018),saturate(h*3.)); c=mix(c,vec3(.27,.026,.014),saturate(h*3.-1.)); return mix(c,vec3(.115,.012,.015),saturate(h*3.-2.)); }`;

/** Trees whose seed carries the code of layout/mapleway.js stand in full colour. The outer leaves of a crown are a little ahead of the shaded ones. */
export const FALL_CROWN = /* glsl */`${FALL_GLSL}
bool inFullColour(float seed){ return uAutumn.x>.001&&fract(seed*${CODE.full.toFixed(1)})>${CODE.above}; }
vec3 fallCrown(vec3 c,float tint,float seed){ return mix(c,fallColour(saturate(fract(seed*${CODE.hue.toFixed(1)})+(.5-tint)*.26))*(luma(c)*8.6),.95); }
// Light that has gone through a red or golden leaf is deeper and stronger than light through a green one.
vec3 leafGlow(vec3 glow,float seed){ return inFullColour(seed)?vec3(1.62,1.18,.6):glow; }`;
