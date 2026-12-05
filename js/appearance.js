/** Catálogo que el render sabe dibujar. Añadir un valor aquí implica un caso en el render. */

export const BODY_SHAPES = [
  "slender",
  "safe",
  "sturdy",
  "athletic",
  "rounded",
  "aerodynamic",
  "boxy",
  "barrel",
];

export const HEAD_SHAPES = [
  "oval-screen",
  "round",
  "square-screen",
  "camera",
  "helmet",
  "cloud",
  "pilot-helmet",
  "glass-dome",
];

export const EYE_STYLES = [
  "led-oval",
  "led-round",
  "visor",
  "single-lens",
  "oval-no-pupil",
  "uneven-lenses",
];

export const ACCESSORY_TYPES = [
  "glasses",
  "tie",
  "headset",
  "earphones",
  "beret",
  "hardhat",
  "headband",
  "megaphone",
  "clapperboard",
  "tablet",
  "folder",
  "notebook",
  "pencil",
  "smartwatch",
  "toolbelt",
  "wrench",
  "drone",
  "labcoat",
  "stethoscope",
];

export const EMBLEM_TYPES = [
  "envelope-check",
  "piggy-heart",
  "film-play",
  "w-ring",
  "circuit-bulb",
  "leaf",
  "propeller-shield",
  "code-gear",
  "cross-gear",
];

export const GAMES = ["ajedrez", "cartas", "domino"];

export const FACINGS = ["north", "south", "east", "west", "northwest", "southeast"];

export function assertNever(value, label) {
  throw new Error(`${label} no soportado: ${String(value)}`);
}
