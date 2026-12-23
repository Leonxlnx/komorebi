// Framing of the reference pictures. car: x, z, heading in degrees. cam.az: where the camera stands, measured from the nose towards the left side of the car.
export const SHOTS = {
  S01: { car: [6.4, 65.4, 194], speed: 13, drift: 10, cam: { az: 36, el: 9, dist: 5.7, fov: 46, dx: -4, dy: 5 } },
  S02: { car: [0.2, 46.2, 190], speed: 15, drift: 6, cam: { az: 62, el: 7, dist: 5.9, fov: 46, dx: -4, dy: 4 } },
  S03: { car: [-2.5, 9, 152], speed: 11, drift: -10, cam: { az: 208, el: 13, dist: 5.2, fov: 47, dx: 1, dy: 5 } },
  S05: { car: [-5, 3.5, 236], speed: 11, drift: 12, cam: { az: 130, el: 12, dist: 5.7, fov: 47, dx: 2, dy: 5 } },
  S07: { car: [10, -13, 292], speed: 13, drift: -8, cam: { az: 203, el: 13, dist: 5.4, fov: 47, dx: 1, dy: 5 } },
  S08: { car: [1.5, 37, 190], speed: 12, drift: 9, cam: { az: 155, el: 13, dist: 5.4, fov: 47, dx: 6, dy: 5 } },
};
window.__SHOTS = SHOTS;
