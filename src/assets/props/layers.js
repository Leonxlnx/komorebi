// Texture layers shared by all props. SIZE is the edge length in metres that one tile covers.
export const L = { board: 0, pole: 1, end: 2, bark: 3, granite: 4, rock: 5, moss: 6, lacquer: 7, straw: 8, shingle: 9, metal: 10, cloth: 11 };
export const SIZE = [1.6, 1.6, 0.5, 1.0, 0.8, 1.6, 0.36, 1.6, 0.6, 0.9, 1.0, 0.2];
export const LAYERS = SIZE.length;
export const STRIPS = 8; // the board layer holds eight different boards of 20 cm side by side

// What a part does in the shader (aMat.w). ENDPOST and later ones can be switched off per instance.
export const PART = { plain: 0, fire: 1, inner: 2, window: 3, cloth: 4, metal: 5, text: 6, endpost: 7, rope: 8, ropeCloth: 9, arm1: 10, arm2: 11, arm3: 12, notch: 13 };
