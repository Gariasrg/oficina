import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const cache = new Map();

export function mat(color, opts = {}) {
  const sideKey = opts.side === THREE.DoubleSide ? "double" : "front";
  const key = opts.unique
    ? null
    : [color, opts.metalness, opts.roughness, opts.flat, opts.emissive, opts.emissiveIntensity, opts.opacity, opts.transparent, opts.depthWrite, sideKey].join("|");
  if (key && cache.has(key)) return cache.get(key);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    metalness: opts.metalness ?? 0.12,
    roughness: opts.roughness ?? 0.58,
    flatShading: opts.flat === true,
    emissive: new THREE.Color(opts.emissive || "#000000"),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: Boolean(opts.transparent) || (opts.opacity ?? 1) < 1,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite !== false,
    side: opts.side || THREE.FrontSide,
    envMapIntensity: opts.envMapIntensity ?? 0.65,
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

export function glow(color, intensity = 2.2) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity: intensity,
    roughness: 0.35,
    metalness: 0.04,
    envMapIntensity: 0.2,
  });
}

export function glassMaterial(opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(opts.color || "#d7e7f2"),
    metalness: 0.02,
    roughness: opts.roughness ?? 0.04,
    transmission: opts.transmission ?? 0.86,
    thickness: opts.thickness ?? 0.18,
    ior: 1.45,
    transparent: true,
    opacity: opts.opacity ?? 1,
    envMapIntensity: 1,
    side: opts.side || THREE.DoubleSide,
    depthWrite: false,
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

const surfaces = new Map();

function buildSurface(key, width, height, draw) {
  if (surfaces.has(key)) return surfaces.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const heightField = new Float32Array(width * height);
  draw(ctx, width, height, heightField);
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext("2d");
  const roughImage = roughCtx.createImageData(width, height);
  const normalCanvas = document.createElement("canvas");
  normalCanvas.width = width;
  normalCanvas.height = height;
  const normalCtx = normalCanvas.getContext("2d");
  const normalImage = normalCtx.createImageData(width, height);
  const sample = (x, y) => heightField[((y + height) % height) * width + ((x + width) % width)];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const h = sample(x, y);
      const i = (y * width + x) * 4;
      const rough = Math.max(0, Math.min(255, 210 - h * 80));
      roughImage.data[i] = rough;
      roughImage.data[i + 1] = rough;
      roughImage.data[i + 2] = rough;
      roughImage.data[i + 3] = 255;
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 2.4;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 2.4;
      normalImage.data[i] = (dx * 0.5 + 0.5) * 255;
      normalImage.data[i + 1] = (dy * 0.5 + 0.5) * 255;
      normalImage.data[i + 2] = 255;
      normalImage.data[i + 3] = 255;
    }
  }
  roughCtx.putImageData(roughImage, 0, 0);
  normalCtx.putImageData(normalImage, 0, 0);
  const pack = {
    color: canvasTexture(canvas, THREE.SRGBColorSpace),
    rough: canvasTexture(roughCanvas, THREE.NoColorSpace),
    normal: canvasTexture(normalCanvas, THREE.NoColorSpace),
  };
  surfaces.set(key, pack);
  return pack;
}

function canvasTexture(canvas, colorSpace) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function applyMaps(material, maps, repeatX = 1, repeatY = 1, normalStrength = 0.4) {
  const color = maps.color.clone();
  const rough = maps.rough.clone();
  const normal = maps.normal.clone();
  for (const tex of [color, rough, normal]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
  }
  material.map = color;
  material.roughnessMap = rough;
  material.normalMap = normal;
  material.normalScale = new THREE.Vector2(normalStrength, normalStrength);
  material.needsUpdate = true;
  return material;
}

export function woodMaps(base, grain, planks = 8) {
  return buildSurface(`wood:${base}:${grain}:${planks}`, 256, 512, (ctx, w, h, field) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const plankH = h / planks;
    for (let i = 0; i < planks; i += 1) {
      const shift = (i * 37) % 28;
      ctx.fillStyle = i % 2 === 0 ? grain : base;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(0, i * plankH, w, plankH - 3);
      for (let n = 0; n < 5; n += 1) {
        ctx.globalAlpha = 0.16;
        ctx.strokeStyle = grain;
        ctx.beginPath();
        const y = i * plankH + 8 + n * (plankH / 6);
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(50 + shift, y + 4, 120, y - 5, w, y + 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (let x = 0; x < w; x += 1) {
        for (let y = Math.floor(i * plankH); y < Math.floor((i + 1) * plankH); y += 1) {
          const along = Math.sin(x * 0.08 + i) * 0.15 + ((x * 13 + y * 7) % 11) / 40;
          const seam = y > (i + 1) * plankH - 3 ? 0.05 : 0.45;
          field[y * w + x] = Math.max(0, Math.min(1, seam + along));
        }
      }
    }
    ctx.globalAlpha = 1;
  });
}

export function plasterMaps() {
  return buildSurface("plaster", 256, 256, (ctx, w, h, field) => {
    ctx.fillStyle = "#f3eee6";
    ctx.fillRect(0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const n = ((x * 17 + y * 29) % 13) / 13;
        const speckle = ((x * 53) ^ (y * 97)) % 9;
        const i = (y * w + x) * 4;
        image.data[i] = Math.min(255, image.data[i] - speckle);
        image.data[i + 1] = Math.min(255, image.data[i + 1] - speckle + 1);
        image.data[i + 2] = Math.min(255, image.data[i + 2] - speckle + 3);
        field[y * w + x] = n * 0.35 + (speckle > 6 ? 0.7 : 0.2);
      }
    }
    ctx.putImageData(image, 0, 0);
  });
}

export function carpetMaps(base, fleck) {
  return buildSurface(`carpet:${base}:${fleck}`, 256, 256, (ctx, w, h, field) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fleck;
    for (let n = 0; n < 1800; n += 1) {
      const x = (n * 47) % w;
      const y = (n * 83) % h;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(x, y, 2, 3);
      field[y * w + x] = 0.3 + (n % 5) * 0.1;
    }
    ctx.globalAlpha = 1;
  });
}

export function fabricMaps(hex) {
  return buildSurface(`fabric:${hex}`, 128, 128, (ctx, w, h, field) => {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const weave = (x % 4 < 2) !== (y % 4 < 2) ? 14 : -8;
        const i = (y * w + x) * 4;
        image.data[i] = Math.max(0, Math.min(255, image.data[i] + weave));
        image.data[i + 1] = Math.max(0, Math.min(255, image.data[i + 1] + weave));
        image.data[i + 2] = Math.max(0, Math.min(255, image.data[i + 2] + weave));
        field[y * w + x] = weave > 0 ? 0.72 : 0.4;
      }
    }
    ctx.putImageData(image, 0, 0);
  });
}

export function metalMaps() {
  return buildSurface("metal", 128, 64, (ctx, w, h, field) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#f2f4f6");
    grad.addColorStop(0.5, "#c5ccd3");
    grad.addColorStop(1, "#eceff2");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(80,90,100,0.18)";
    for (let y = 0; y < h; y += 2) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      for (let x = 0; x < w; x += 1) field[y * w + x] = 0.55 + (y % 4) * 0.05;
    }
  });
}

const clothCache = new Map();
const metalCache = new Map();

export function fabric(hex) {
  if (clothCache.has(hex)) return clothCache.get(hex);
  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: 0.25,
  });
  applyMaps(material, fabricMaps(hex), 2, 2, 0.28);
  clothCache.set(hex, material);
  return material;
}

export function brushedMetal(hex = "#c5ccd4") {
  if (metalCache.has(hex)) return metalCache.get(hex);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    metalness: 0.86,
    roughness: 0.34,
    envMapIntensity: 0.9,
  });
  applyMaps(material, metalMaps(), 1, 2, 0.18);
  metalCache.set(hex, material);
  return material;
}

export function rbox(w, h, d, radius = 0.02, segments = 2) {
  const limit = Math.min(w, h, d) / 2 - 0.001;
  return new RoundedBoxGeometry(w, h, d, segments, Math.max(0.001, Math.min(radius, limit)));
}

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const sph = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
export const cyl = (rt, rb, h, s = 16) => new THREE.CylinderGeometry(rt, rb, h, s);
export const cone = (r, h, s = 12) => new THREE.ConeGeometry(r, h, s);
