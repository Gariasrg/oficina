import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { qualityTier } from "./stage.js";

const FILES = {
  wood: ["textures/wood_diff.webp", "textures/wood_nor.webp", "textures/wood_rough.webp"],
  plaster: ["textures/plaster_diff.webp", "textures/plaster_nor.webp", "textures/plaster_rough.webp"],
  leather: ["textures/leather_diff.webp", "textures/leather_nor.webp", "textures/leather_rough.webp"],
};

export async function loadOfficeLook(renderer) {
  const max = qualityTier() === "high" ? 1024 : 512;
  const [wood, plaster, leather, hdr] = await Promise.all([
    loadSet(FILES.wood, max),
    loadSet(FILES.plaster, max),
    loadSet(FILES.leather, max),
    new RGBELoader().loadAsync("textures/studio_small_09_1k.hdr").catch(() => null),
  ]);
  let environment = null;
  if (hdr) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    environment = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pmrem.dispose();
  }
  return { wood, plaster, leather, environment };
}

async function loadSet(urls, max) {
  const [diff, nor, rough] = await Promise.all([
    loadMap(urls[0], true, max),
    loadMap(urls[1], false, max),
    loadMap(urls[2], false, max),
  ]);
  return { diff, nor, rough };
}

function loadMap(url, srgb, max) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = max;
      canvas.height = max;
      canvas.getContext("2d").drawImage(image, 0, 0, max, max);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = max > 512 ? 8 : 4;
      texture.needsUpdate = true;
      resolve(texture);
    };
    image.onerror = () => reject(new Error(url));
    image.src = url;
  });
}
