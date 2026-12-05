/** Plano de la oficina, en metros. El origen está en la esquina noroeste. */

export const BOUNDS = { x0: 0.55, z0: 0.7, x1: 21.35, z1: 15.25 };

export const ROOMS = {
  despacho: { x0: 0.45, z0: 0.45, x1: 7.15, z1: 6.45 },
  open: { x0: 7.15, z0: 0.45, x1: 21.55, z1: 8.45 },
  break: { x0: 0.45, z0: 8.45, x1: 21.55, z1: 15.55 },
};

/** Hueco de la puerta del despacho, en la pared este. */
export const DOOR = { x: 7.15, z0: 3.15, z1: 4.55, hingeZ: 3.15 };

/** Mesas de juego. `seats` es el máximo de jugadores sentados. */
export const TABLES = [
  { id: "chess-1", game: "ajedrez", seats: 2, x: 3.55, z: 11.05 },
  { id: "chess-2", game: "ajedrez", seats: 2, x: 7.25, z: 11.05 },
  { id: "chess-3", game: "ajedrez", seats: 2, x: 10.95, z: 11.05 },
  { id: "cards-1", game: "cartas", seats: 4, x: 16.55, z: 11.2 },
  { id: "domino-1", game: "domino", seats: 4, x: 16.55, z: 14.15 },
];

/** Taburetes para mirar una partida si no hay sitio o pareja. */
export const WATCH_SPOTS = [
  { id: "watch-1", x: 2.05, z: 12.45, focus: "chess-1" },
  { id: "watch-2", x: 5.4, z: 12.55, focus: "chess-2" },
  { id: "watch-3", x: 9.15, z: 12.55, focus: "chess-3" },
  { id: "watch-4", x: 13.15, z: 12.15, focus: "chess-3" },
  { id: "watch-5", x: 19.35, z: 11.2, focus: "cards-1" },
];

/** El sofá es el descanso si no hay ninguna partida en marcha. */
export const SOFA_SPOTS = [
  { id: "sofa-1", x: 3.35, z: 14.4 },
  { id: "sofa-2", x: 4.55, z: 14.4 },
  { id: "sofa-3", x: 5.75, z: 14.4 },
];

/**
 * Huecos libres por si un bot nuevo no trae coordenadas.
 * El primero que quede libre, en este orden, recibe la mesa.
 */
export const AUTO_SLOTS = [
  { area: "open", x: 9.2, z: 2.05, facing: "northwest", size: "normal" },
  { area: "open", x: 12.5, z: 2.05, facing: "northwest", size: "normal" },
  { area: "open", x: 15.9, z: 2.05, facing: "northwest", size: "normal" },
  { area: "open", x: 19.2, z: 2.05, facing: "northwest", size: "normal" },
  { area: "open", x: 8.85, z: 5.65, facing: "northwest", size: "normal" },
  { area: "open", x: 12.4, z: 5.65, facing: "northwest", size: "normal" },
  { area: "open", x: 15.5, z: 5.65, facing: "northwest", size: "normal" },
  { area: "open", x: 18.9, z: 5.65, facing: "northwest", size: "normal" },
  { area: "open", x: 11.0, z: 7.35, facing: "northwest", size: "normal" },
  { area: "open", x: 14.4, z: 7.35, facing: "northwest", size: "normal" },
  { area: "open", x: 17.8, z: 7.35, facing: "northwest", size: "normal" },
];

export function facingYaw(name) {
  switch (name) {
    case "north":
      return Math.PI;
    case "south":
      return 0;
    case "east":
      return Math.PI / 2;
    case "west":
      return -Math.PI / 2;
    case "northwest":
      return Math.atan2(-1, -1);
    case "southeast":
      return Math.atan2(1, 1);
    default: {
      console.warn(`Orientación desconocida (${name}); uso noroeste.`);
      return Math.atan2(-1, -1);
    }
  }
}

/** Local +Z del robot apunta en esta dirección. */
export function facingVector(name) {
  const yaw = facingYaw(name);
  return { yaw, x: Math.sin(yaw), z: Math.cos(yaw) };
}

export function seatOffset(index) {
  const spots = [
    { x: -0.8, z: -0.8 },
    { x: 0.8, z: 0.8 },
    { x: 0.8, z: -0.8 },
    { x: -0.8, z: 0.8 },
  ];
  return spots[index] || spots[0];
}

export function tableById(id) {
  return TABLES.find((table) => table.id === id) || null;
}
