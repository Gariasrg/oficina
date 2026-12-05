import * as THREE from "three";
import { basic, box, cone, cyl, glow, mat, paintTexture, sph } from "./materials.js";

/**
 * Adornos originales de baja poligonía. Nada de logotipos, fotogramas
 * ni letreros con nombres de obras: solo formas, color y luz propia.
 */
export function addDecor(scene, obstacles, dynamics) {
  const movers = [];
  addStarCorner(scene, obstacles, movers);
  addGreenCorner(scene, obstacles, movers);
  addNeonCorner(scene, movers);
  dynamics.push((dt, elapsed) => {
    for (const mover of movers) mover(dt, elapsed);
  });
}

function addStarCorner(scene, obstacles, movers) {
  const rack = new THREE.Group();
  rack.position.set(1.55, 1.28, 0.52);
  rack.add(mesh(box(0.62, 0.08, 0.06), mat("#2C3138", { metalness: 0.45, roughness: 0.4 }), false));
  const blade = cyl(0.034, 0.034, 0.78, 12);
  [
    ["#3EC5FF", -0.18],
    ["#5DDC7A", 0],
    ["#FF4D5A", 0.18],
  ].forEach(([color, x], index) => {
    const bladeMat = glow(color, 2.6);
    bladeMat.transparent = true;
    bladeMat.opacity = 0.94;
    const sword = mesh(blade, bladeMat, false);
    sword.position.set(x, 0.46, 0.04);
    const hilt = mesh(cyl(0.03, 0.03, 0.1, 6), mat("#C6A15B", { metalness: 0.7, roughness: 0.3, flat: false }), false);
    hilt.position.set(x, 0.02, 0.02);
    rack.add(sword, hilt);
    movers.push((_dt, elapsed) => {
      bladeMat.opacity = 0.78 + 0.2 * Math.sin(elapsed * 2.2 + index);
    });
  });
  scene.add(rack);

  const port = new THREE.Group();
  port.position.set(3.35, 1.55, 0.53);
  port.scale.setScalar(1.15);
  port.add(mesh(new THREE.TorusGeometry(0.34, 0.045, 8, 18), mat("#8E99A4", { metalness: 0.6, roughness: 0.35, flat: false }), false));
  const stars = paintTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#07111f";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#d7e4ff";
    for (let n = 0; n < 40; n += 1) {
      ctx.globalAlpha = 0.4 + ((n * 17) % 10) / 16;
      ctx.fillRect((n * 37) % 120, (n * 53) % 120, n % 4 === 0 ? 2 : 1, n % 4 === 0 ? 2 : 1);
    }
  });
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.3, 18), new THREE.MeshBasicMaterial({ map: stars, side: THREE.DoubleSide }));
  glass.position.z = 0.01;
  port.add(glass);
  scene.add(port);

  const shelf = new THREE.Group();
  shelf.position.set(2.35, 0.98, 0.62);
  shelf.add(mesh(box(0.7, 0.06, 0.28), mat("#6B4A32", { roughness: 0.75 }), false));
  shelf.add(starfighter());
  scene.add(shelf);

  const droid = astromech();
  droid.position.set(1.15, 0, 7.7);
  droid.scale.setScalar(1.25);
  scene.add(droid);
  obstacles.push({ x: 1.15, z: 7.7, hw: 0.32, hd: 0.32, pad: 0.06 });
  const dome = droid.userData.dome;
  const lamp = droid.userData.lamp;
  movers.push((_dt, elapsed) => {
    droid.position.y = Math.sin(elapsed * 1.6) * 0.015;
    droid.rotation.y = Math.sin(elapsed * 0.35) * 0.5;
    dome.rotation.y = elapsed * 0.7;
    lamp.material.opacity = 0.45 + 0.55 * (Math.sin(elapsed * 6) > 0.2 ? 1 : 0.25);
  });
}

function starfighter() {
  const craft = new THREE.Group();
  craft.position.set(0, 0.055, 0);
  craft.scale.setScalar(0.72);
  const hullMat = mat("#D5D8DE", { metalness: 0.45, roughness: 0.4, flat: false });
  const hull = mesh(box(0.16, 0.06, 0.42), hullMat, false);
  const nose = mesh(cone(0.05, 0.14, 6), hullMat, false);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 0.26;
  craft.add(hull, nose);
  const wingMat = mat("#8E99A4", { metalness: 0.35, roughness: 0.45 });
  for (const sign of [-1, 1]) {
    for (const lift of [-1, 1]) {
      const wing = mesh(box(0.28, 0.015, 0.12), wingMat, false);
      wing.position.set(sign * 0.16, lift * 0.05, -0.02);
      wing.rotation.z = sign * lift * -0.5;
      craft.add(wing);
    }
  }
  const engine = mesh(cyl(0.03, 0.035, 0.08, 6), mat("#3C4248", { metalness: 0.5, roughness: 0.4 }), false);
  engine.rotation.x = Math.PI / 2;
  engine.position.z = -0.22;
  const glow = mesh(new THREE.CircleGeometry(0.025, 8), basic("#7EC8FF", { side: THREE.DoubleSide }), false);
  glow.position.z = -0.26;
  craft.add(engine, glow);
  return craft;
}

function astromech() {
  const droid = new THREE.Group();
  const body = mesh(cyl(0.16, 0.17, 0.28, 10), mat("#E7E4DC", { roughness: 0.55, metalness: 0.25, flat: false }), true);
  body.position.y = 0.28;
  const stripe = mesh(cyl(0.172, 0.172, 0.05, 10), mat("#C47A4A", { metalness: 0.3, roughness: 0.5 }), false);
  stripe.position.y = 0.3;
  const dome = mesh(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat("#C5CED6", { metalness: 0.55, roughness: 0.35, flat: false }), true);
  dome.position.y = 0.42;
  const eye = mesh(sph(0.035, 8, 6), basic("#E8F6FF"), false);
  eye.position.set(0.08, 0.08, 0.1);
  dome.add(eye);
  const lamp = mesh(box(0.05, 0.04, 0.02), basic("#3EC5FF", { transparent: true, opacity: 1 }), false);
  lamp.position.set(0, 0.08, 0.175);
  for (const x of [-0.1, 0.1]) {
    const leg = mesh(box(0.04, 0.12, 0.05), mat("#3C4248", { roughness: 0.6 }), false);
    leg.position.set(x, 0.06, 0.02);
    droid.add(leg);
  }
  droid.add(body, stripe, dome, lamp);
  droid.userData.dome = dome;
  droid.userData.lamp = lamp;
  return droid;
}

function addGreenCorner(scene, obstacles, movers) {
  const door = new THREE.Group();
  door.position.set(0.52, 0.72, 12.35);
  door.rotation.y = Math.PI / 2;
  const frameDisk = mesh(cyl(0.48, 0.48, 0.06, 20), mat("#6B4A32", { roughness: 0.8 }), false);
  const leaf = mesh(cyl(0.4, 0.4, 0.08, 20), mat("#2F6B3A", { roughness: 0.72 }), true);
  frameDisk.rotation.x = Math.PI / 2;
  leaf.rotation.x = Math.PI / 2;
  door.add(frameDisk, leaf);
  const knob = mesh(sph(0.045, 8, 6), mat("#D4AF37", { metalness: 0.75, roughness: 0.25, flat: false }), false);
  knob.position.set(0.12, 0, 0.07);
  door.add(knob);
  scene.add(door);

  const frame = new THREE.Group();
  frame.position.set(0.51, 1.55, 10.55);
  frame.rotation.y = Math.PI / 2;
  frame.add(mesh(box(0.7, 0.5, 0.04), mat("#5C3A22", { roughness: 0.75 }), false));
  const map = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), new THREE.MeshBasicMaterial({ map: fantasyMap(), side: THREE.DoubleSide }));
  map.position.z = 0.03;
  frame.add(map);
  scene.add(frame);

  const shelf = new THREE.Group();
  shelf.position.set(2.15, 0, 15.05);
  const wood = mat("#8C5A34", { roughness: 0.78 });
  shelf.add(mesh(box(0.7, 0.9, 0.22), wood, true));
  const colors = ["#7A2E24", "#1F4D3A", "#17325C", "#C47A4A", "#3C4248"];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      const book = mesh(box(0.08, 0.16 + (col % 3) * 0.03, 0.05), mat(colors[(row + col) % colors.length], { roughness: 0.7 }), false);
      book.position.set(-0.26 + col * 0.12, -0.22 + row * 0.28, 0.1);
      shelf.add(book);
    }
  }
  scene.add(shelf);
  obstacles.push({ x: 2.15, z: 15.05, hw: 0.38, hd: 0.16, pad: 0.04 });

  const pedestal = new THREE.Group();
  pedestal.position.set(2.2, 0, 13.45);
  pedestal.add(mesh(cyl(0.16, 0.2, 0.55, 8), mat("#6B5344", { roughness: 0.8 }), true));
  const ringPivot = new THREE.Group();
  ringPivot.position.y = 0.62;
  const ring = mesh(new THREE.TorusGeometry(0.13, 0.022, 12, 28), glow("#F6D36B", 2.8), false);
  ring.rotation.x = Math.PI / 2;
  ringPivot.add(ring);
  pedestal.add(ringPivot);
  scene.add(pedestal);
  obstacles.push({ x: 2.2, z: 13.45, hw: 0.26, hd: 0.26, pad: 0.05 });
  movers.push((_dt, elapsed) => {
    ringPivot.position.y = 0.62 + Math.sin(elapsed * 1.3) * 0.035;
    ringPivot.rotation.y = elapsed * 0.6;
  });
}

function addNeonCorner(scene, movers) {
  const left = neonSign(0.62, 0.28, "#FF4FA3", 0);
  left.position.set(10.1, 1.78, 0.52);
  const right = neonSign(0.5, 0.34, "#39E1FF", 1.7);
  right.position.set(13.15, 1.72, 0.52);
  scene.add(left, right);
  movers.push((_dt, elapsed) => {
    left.userData.ink.opacity = 0.55 + 0.45 * (Math.sin(elapsed * 7.5) > 0.85 ? 0.35 : 1);
    right.userData.ink.opacity = 0.6 + 0.4 * Math.abs(Math.sin(elapsed * 3.1));
  });

  const window = rainyWindow();
  window.position.set(17.4, 1.28, 0.52);
  scene.add(window);
  movers.push((_dt, elapsed) => {
    window.userData.rain.offset.y = (elapsed * 0.55) % 1;
  });

  const stand = new THREE.Group();
  stand.position.set(17.9, 0, 7.45);
  const foot = mesh(cyl(0.22, 0.26, 0.06, 16), mat("#3a342c", { roughness: 0.7 }), true);
  foot.position.y = 0.03;
  const pole = mesh(cyl(0.028, 0.032, 1.35, 10), mat("#2c3138", { metalness: 0.55, roughness: 0.35 }), true);
  pole.position.y = 0.72;
  const cradle = mesh(box(0.62, 0.03, 0.28), mat("#2c3138", { metalness: 0.5, roughness: 0.4 }), true);
  cradle.position.y = 1.4;
  stand.add(foot, pole, cradle);
  const car = flyer();
  car.position.y = 1.48;
  car.scale.setScalar(1.35);
  stand.add(car);
  scene.add(stand);
  movers.push((_dt, elapsed) => {
    car.position.y = 1.48 + Math.sin(elapsed * 1.4) * 0.012;
    car.rotation.y = -0.35 + Math.sin(elapsed * 0.4) * 0.04;
  });

  const hazeMat = basic("#FF4FA3", { transparent: true, opacity: 0.09, depthWrite: false });
  const haze = mesh(box(1.6, 1.3, 0.5), hazeMat, false);
  haze.position.set(20.1, 1.2, 1.2);
  const haze2 = mesh(box(0.55, 1.5, 1.3), basic("#39E1FF", { transparent: true, opacity: 0.07, depthWrite: false }), false);
  haze2.position.set(20.6, 1.25, 1.7);
  const haze3 = mesh(box(2.2, 0.7, 1.6), basic("#9fb4c8", { transparent: true, opacity: 0.08, depthWrite: false }), false);
  haze3.position.set(18.6, 0.7, 2.2);
  scene.add(haze, haze2, haze3);
}

function neonSign(width, height, color, phase) {
  const group = new THREE.Group();
  group.add(mesh(box(width + 0.08, height + 0.08, 0.04), mat("#1A1218", { roughness: 0.6 }), false));
  const plate = glyphPlate(color, phase);
  const ink = new THREE.MeshStandardMaterial({
    map: plate,
    emissiveMap: plate,
    emissive: new THREE.Color("#ffffff"),
    emissiveIntensity: 1.8,
    transparent: true,
    alphaTest: 0.15,
    roughness: 0.45,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), ink);
  face.position.z = 0.03;
  group.add(face);
  group.userData.ink = ink;
  return group;
}

function glyphPlate(color, phase) {
  return paintTexture(160, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let n = 0; n < 4; n += 1) {
      const x = 22 + n * 36;
      ctx.beginPath();
      ctx.moveTo(x, 16);
      ctx.lineTo(x + 8 * Math.sin(phase + n), 46);
      ctx.lineTo(x - 6, 80);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 10, 38);
      ctx.lineTo(x + 14, 32 + n * 3);
      ctx.stroke();
      if (n % 2 === 0) {
        ctx.fillRect(x - 4, 20, 5, 5);
      }
    }
  });
}

function rainyWindow() {
  const group = new THREE.Group();
  group.add(mesh(box(2.5, 1.15, 0.06), mat("#2A241C", { roughness: 0.55, metalness: 0.25 }), false));
  const city = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.95), new THREE.MeshBasicMaterial({ map: skyline(), side: THREE.DoubleSide }));
  city.position.z = 0.04;
  const rainMap = rainTexture();
  const rain = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 0.95),
    new THREE.MeshBasicMaterial({ map: rainMap, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
  );
  rain.position.z = 0.05;
  group.add(city, rain);
  group.userData.rain = rainMap;
  return group;
}

function skyline() {
  return paintTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#101820";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1c3148";
    ctx.fillRect(0, 70, w, 58);
    const heights = [70, 48, 88, 36, 76, 54, 92, 40, 64];
    heights.forEach((height, index) => {
      const x = 8 + index * 28;
      ctx.fillStyle = index % 2 === 0 ? "#24384a" : "#1a2838";
      ctx.fillRect(x, h - height, 22, height);
      ctx.fillStyle = index % 3 === 0 ? "#ffd2e8" : "#b7fff6";
      for (let row = 8; row < height - 8; row += 10) {
        for (let col = 3; col < 18; col += 6) {
          if ((row + col + index) % 5 !== 0) ctx.fillRect(x + col, h - height + row, 2, 3);
        }
      }
    });
  });
}

function rainTexture() {
  const texture = paintTexture(64, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(210,230,255,0.85)";
    ctx.lineWidth = 1;
    for (let n = 0; n < 28; n += 1) {
      const x = (n * 17) % w;
      const y = (n * 29) % h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 2, y + 14);
      ctx.stroke();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 2);
  return texture;
}

function flyer() {
  const car = new THREE.Group();
  const body = mesh(box(0.55, 0.1, 0.28), mat("#C5CED6", { metalness: 0.55, roughness: 0.35, flat: false }), false);
  const cabin = mesh(box(0.22, 0.08, 0.16), mat("#1A2430", { roughness: 0.3, metalness: 0.4, flat: false }), false);
  cabin.position.set(-0.02, 0.08, 0);
  const under = mesh(box(0.4, 0.02, 0.16), basic("#39E1FF"), false);
  under.position.y = -0.06;
  for (const x of [-0.22, 0.22]) {
    const pod = mesh(cyl(0.05, 0.05, 0.16, 8), mat("#8E99A4", { metalness: 0.5, roughness: 0.4 }), false);
    pod.rotation.z = Math.PI / 2;
    pod.position.set(x, -0.02, 0);
    car.add(pod);
  }
  car.add(body, cabin, under);
  return car;
}

function fantasyMap() {
  return paintTexture(192, 128, (ctx, w, h) => {
    ctx.fillStyle = "#e6d3a1";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#8c5a34";
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#7ea36a";
    ctx.beginPath();
    ctx.ellipse(70, 64, 36, 22, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(130, 48, 22, 16, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3d6f8c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(20, 90);
    ctx.bezierCurveTo(60, 70, 90, 100, 170, 60);
    ctx.stroke();
    ctx.fillStyle = "#6b5344";
    ctx.beginPath();
    ctx.moveTo(48, 40);
    ctx.lineTo(58, 18);
    ctx.lineTo(70, 42);
    ctx.fill();
  });
}

function mesh(geometry, material, cast) {
  const object = new THREE.Mesh(geometry, material);
  object.castShadow = cast;
  object.receiveShadow = false;
  return object;
}
