import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export function qualityTier() {
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  if (coarse || shortSide < 720) return "medium";
  return "high";
}

export function pixelCap() {
  const dpr = window.devicePixelRatio || 1;
  return Math.min(dpr, qualityTier() === "high" ? 2 : 1.5);
}

export function createStage(scene, camera, renderer) {
  const tier = qualityTier();
  scene.background = new THREE.Color("#c5d3df");
  scene.fog = new THREE.Fog(0xc5d3df, 34, 72);
  scene.environmentIntensity = 0.72;

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xfff6ea, 0x6e5b4c, 0.42);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1e2, 2.35);
  sun.position.set(14, 22, 11);
  sun.castShadow = true;
  const shadowSize = tier === "high" ? 2048 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.035;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 2, far: 48 });
  sun.target.position.set(11, 0, 7.5);
  scene.add(sun, sun.target);

  const windowLight = new THREE.DirectionalLight(0xd5e6ff, 1.25);
  windowLight.position.set(6.2, 7.5, -2.5);
  windowLight.target.position.set(11, 0.4, 8);
  if (tier === "high") {
    windowLight.castShadow = true;
    windowLight.shadow.mapSize.set(1024, 1024);
    windowLight.shadow.bias = -0.0003;
    windowLight.shadow.normalBias = 0.04;
    Object.assign(windowLight.shadow.camera, { left: -12, right: 12, top: 10, bottom: -10, near: 1, far: 36 });
  }
  scene.add(windowLight, windowLight.target);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  let ssao = null;
  if (tier === "high") {
    ssao = new SSAOPass(scene, camera, 512, 512);
    ssao.kernelRadius = 8;
    ssao.minDistance = 0.0015;
    ssao.maxDistance = 0.09;
    composer.addPass(ssao);
  }
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(256, 256),
    tier === "high" ? 0.32 : 0.18,
    0.42,
    0.9,
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  return {
    tier,
    composer,
    resize(width, height) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(width, height);
    },
    render() {
      composer.render();
    },
  };
}
