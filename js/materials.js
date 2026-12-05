import * as THREE from "three";

const cache = new Map();

export function mat(color, opts = {}) {
  const key = opts.unique
    ? null
    : [color, opts.metalness, opts.roughness, opts.flat, opts.emissive, opts.emissiveIntensity, opts.opacity, opts.transparent, opts.depthWrite].join("|");
  if (key && cache.has(key)) return cache.get(key);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    metalness: opts.metalness ?? 0.16,
    roughness: opts.roughness ?? 0.62,
    flatShading: opts.flat !== false,
    emissive: new THREE.Color(opts.emissive || "#000000"),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: Boolean(opts.transparent) || (opts.opacity ?? 1) < 1,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite !== false,
    side: opts.side || THREE.FrontSide,
  });
  if (key) cache.set(key, material);
  return material;
}

export function basic(color, opts = {}) {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    transparent: Boolean(opts.transparent) || (opts.opacity ?? 1) < 1,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite !== false,
    side: opts.side || THREE.FrontSide,
  });
}

export function paintTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function woodTexture(base, grain, planks = 10) {
  return paintTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const plankH = h / planks;
    for (let i = 0; i < planks; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? grain : base;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(0, i * plankH, w, plankH - 2);
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, (i + 1) * plankH - 2, w, 2);
      ctx.globalAlpha = 0.12;
      for (let n = 0; n < 4; n += 1) {
        ctx.strokeStyle = grain;
        ctx.beginPath();
        const y = i * plankH + 6 + n * 8;
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(40, y + 3, 90, y - 4, w, y + 1);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  });
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const sph = (r, w = 12, h = 8) => new THREE.SphereGeometry(r, w, h);
export const cyl = (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);
export const cone = (r, h, s = 8) => new THREE.ConeGeometry(r, h, s);
