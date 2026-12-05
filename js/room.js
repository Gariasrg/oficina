import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { AUTO_SLOTS, DOOR, ROOMS, SOFA_SPOTS, TABLES, WATCH_SPOTS, facingVector } from "./layout.js";
import { addDecor } from "./decor.js";
import { applyMaps, basic, box, brushedMetal, carpetMaps, cyl, fabric, glassMaterial, mat, paintTexture, plasterMaps, rbox, sph, woodMaps } from "./materials.js";
import { qualityTier } from "./stage.js";

let photo = null;

export function usePhotoSurfaces(set) {
  photo = set;
}

export function resolveDesks(bots) {
  const placed = [];
  const resolved = [];
  for (const bot of bots) {
    const desk = { area: "open", facing: "northwest", size: bot.parent ? "small" : "normal", props: [], ...(bot.desk || {}) };
    const missing = typeof desk.x !== "number" || typeof desk.z !== "number";
    if (missing && bot.parent) {
      const parent = resolved.find((item) => item.bot.id === bot.parent);
      if (parent) {
        desk.x = parent.desk.x + (parent.desk.size === "small" ? 1.45 : 1.75);
        desk.z = parent.desk.z;
        desk.facing = parent.desk.facing;
        desk.area = parent.desk.area;
        desk.size = "small";
      }
    }
    if (typeof desk.x !== "number" || typeof desk.z !== "number") {
      const slot = AUTO_SLOTS.find((candidate) => placed.every((point) => Math.hypot(point.x - candidate.x, point.z - candidate.z) > 1.15));
      if (!slot) throw new Error(`No queda hueco para la mesa de ${bot.name}`);
      Object.assign(desk, slot);
    }
    placed.push(desk);
    resolved.push({ bot, desk });
  }
  return resolved;
}

export function seatForDesk(desk) {
  const face = facingVector(desk.facing || "northwest");
  const dist = desk.size === "small" ? 0.84 : 1.0;
  return {
    x: desk.x - face.x * dist,
    z: desk.z - face.z * dist,
    yaw: face.yaw,
  };
}

export function createRoom(scene, bots) {
  const obstacles = [];
  const anchors = [];
  const desks = new Map();
  const dynamics = [];

  const oak = woodMaps("#c4a06a", "#8a623c", 7);
  const walnut = woodMaps("#7a4b2a", "#4c2e18", 6);
  const carpet = carpetMaps("#cbb89a", "#a89070");

  const plinth = new THREE.Mesh(box(23.2, 0.38, 16.6), mat("#5c3d28", { roughness: 0.86 }));
  plinth.position.set(11, -0.2, 8);
  plinth.receiveShadow = true;
  scene.add(plinth);

  addFloor(scene, ROOMS.despacho, walnut, 3, 3);
  addFloor(scene, ROOMS.open, oak, 5, 4);
  addFloor(scene, ROOMS.break, carpet, 4, 3);
  addFloor(scene, { x0: 0.45, z0: 6.45, x1: 7.15, z1: 8.45 }, carpet, 2, 2);

  const cutaways = [];
  addWalls(scene, obstacles, cutaways);
  const door = addDoor(scene);
  addSigns(scene);
  addRug(scene, 7.2, 11.7, 9.2, 4.2, "#1F4D3A");
  addRug(scene, 16.5, 12.6, 5.4, 4.6, "#7A2E24");

  for (const { bot, desk } of resolveDesks(bots)) {
    const built = addDesk(scene, bot, desk);
    desks.set(bot.id, built);
    obstacles.push({
      x: desk.x,
      z: desk.z,
      hw: desk.size === "small" ? 0.4 : 0.52,
      hd: desk.size === "small" ? 0.38 : 0.46,
      pad: 0.1,
    });
    anchors.push(built.seat);
  }

  const games = TABLES.map((table) => addGameTable(scene, table, dynamics));
  for (const table of TABLES) {
    obstacles.push({ x: table.x, z: table.z, hw: 0.58, hd: 0.58, pad: 0.08 });
    anchors.push(...seatPoints(table));
  }

  addSofa(scene, obstacles);
  addCoffee(scene, obstacles, dynamics);
  addPlant(scene, 1.15, 14.85, 1);
  addPlant(scene, 20.7, 10.15, 0.9);
  addPlant(scene, 5.7, 1.15, 0.85);
  obstacles.push({ x: 1.15, z: 14.85, hw: 0.2, hd: 0.2, pad: 0.05 });
  addLamp(scene, 7.2, 12.9);
  addLamp(scene, 16.5, 12.7);
  addWatchStools(scene);
  addWhiteboard(scene);
  addGlassPartition(scene);
  addPictures(scene);
  addSkyline(scene);
  addDecor(scene, obstacles, dynamics);

  anchors.push({ x: DOOR.x + 0.55, z: (DOOR.z0 + DOOR.z1) / 2 });
  anchors.push({ x: DOOR.x - 0.7, z: (DOOR.z0 + DOOR.z1) / 2 });
  anchors.push({ x: 4.3, z: 3.7 }, { x: 10.5, z: 3.85 }, { x: 16.5, z: 3.85 });
  anchors.push({ x: 13.6, z: 7.35 }, { x: 13.6, z: 9.55 }, { x: 6.2, z: 12.4 });
  anchors.push(...SOFA_SPOTS, ...WATCH_SPOTS);

  return {
    desks,
    obstacles,
    anchors,
    games,
    update(dt, elapsed, activeTableIds) {
      const open = door.userData.wantOpen ? 1 : 0;
      door.userData.open += (open - door.userData.open) * Math.min(1, dt * 3);
      door.rotation.y = -1.15 * door.userData.open;
      for (const item of dynamics) item(dt, elapsed);
      for (const game of games) game.update(elapsed, activeTableIds.has(game.id));
    },
    setWorking(ids) {
      for (const [id, desk] of desks) {
        const on = ids.has(id);
        desk.screen.material.emissiveIntensity = on ? 0.85 : 0.18;
        desk.glow.visible = on;
      }
    },
    setDoorOpen(open) {
      door.userData.wantOpen = open;
    },
    updateCutaway(cameraPos, dt) {
      const blend = 1 - Math.exp(-Math.max(0.001, dt) * 8);
      for (const item of cutaways) {
        const target = item.outside(cameraPos) ? 0.04 : item.open;
        item.material.opacity += (target - item.material.opacity) * blend;
        item.material.depthWrite = item.material.opacity > 0.55;
      }
    },
  };
}

function addFloor(scene, rect, maps, repeatX, repeatY) {
  const w = rect.x1 - rect.x0;
  const d = rect.z1 - rect.z0;
  const material = photo?.wood
    ? photoMaterial(photo.wood, repeatX, repeatY, { roughness: 0.78, metalness: 0.03, normal: 0.85, envMapIntensity: 0.35 })
    : new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, metalness: 0.02, envMapIntensity: 0.3 });
  if (!photo?.wood) applyMaps(material, maps, repeatX, repeatY, 0.55);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(rect.x0 + w / 2, 0.005, rect.z0 + d / 2);
  floor.receiveShadow = true;
  scene.add(floor);
}

function addWalls(scene, obstacles, cutaways) {
  const plaster = "#F3EEE4";
  const trim = "#6B5344";
  block(scene, obstacles, 11, 1.15, 0.32, 22.2, 2.3, 0.32, plaster, true, cutaways, (pos) => pos.z < 1.15);
  block(scene, obstacles, 0.32, 1.15, 8, 0.32, 2.3, 15.4, plaster, true, cutaways, (pos) => pos.x < 1.15);
  block(scene, obstacles, 7.2, 0.32, 1.75, 0.16, 0.64, 2.5, trim, true);
  block(scene, obstacles, 7.2, 0.32, 5.55, 0.16, 0.64, 1.7, trim, true);
  block(scene, obstacles, 3.7, 0.28, 6.5, 6.4, 0.56, 0.16, trim, true);
  block(scene, obstacles, 9.3, 0.28, 8.5, 3.6, 0.5, 0.18, "#D7CBB8", true);
  block(scene, obstacles, 19.15, 0.28, 8.5, 4.5, 0.5, 0.18, "#D7CBB8", true);

  const frameMat = mat("#6E4A32", { roughness: 0.7 });
  const frameL = new THREE.Mesh(box(0.18, 2.15, 0.14), frameMat);
  frameL.position.set(DOOR.x, 1.05, DOOR.z0 - 0.06);
  const frameR = frameL.clone();
  frameR.position.z = DOOR.z1 + 0.06;
  const frameT = new THREE.Mesh(box(0.18, 0.14, DOOR.z1 - DOOR.z0 + 0.26), frameMat);
  frameT.position.set(DOOR.x, 2.1, (DOOR.z0 + DOOR.z1) / 2);
  scene.add(frameL, frameR, frameT);

  addWindow(scene);
}

function addDoor(scene) {
  const hinge = new THREE.Group();
  hinge.position.set(DOOR.x, 0, DOOR.hingeZ);
  const doorMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.62, metalness: 0.05 });
  applyMaps(doorMat, woodMaps("#8a5a34", "#5c3a20", 4), 1, 2, 0.35);
  const door = new THREE.Mesh(rbox(0.07, 1.9, 1.28, 0.015, 2), doorMat);
  door.position.set(-0.02, 0.98, 0.66);
  door.castShadow = true;
  const lite = new THREE.Mesh(box(0.02, 0.72, 0.36), glassMaterial({ transmission: 0.88 }));
  lite.position.set(-0.045, 1.28, 0.95);
  const handle = new THREE.Mesh(sph(0.035, 12, 8), brushedMetal("#d4af37"));
  handle.position.set(-0.07, 0.95, 1.1);
  hinge.add(door, lite, handle);
  hinge.userData.open = 0.25;
  hinge.userData.wantOpen = false;
  hinge.rotation.y = -1.15 * 0.25;
  scene.add(hinge);
  return hinge;
}

function addSigns(scene) {
  scene.add(cssLabel("Despacho", "roomsign", 3.6, 1.7, 0.7));
  scene.add(cssLabel("Zona de trabajo", "roomsign", 14.4, 1.55, 0.7));
  scene.add(cssLabel("Sala de descanso", "roomsign", 11.2, 1.35, 8.7));
  scene.add(cssLabel("Daniel Olivau — Chief of Staff", "doorplate", DOOR.x + 0.35, 1.7, 2.45));
}

function addDesk(scene, bot, desk) {
  const face = facingVector(desk.facing || "northwest");
  const group = new THREE.Group();
  group.position.set(desk.x, 0, desk.z);
  group.rotation.y = face.yaw;
  const s = desk.size === "small" ? 0.74 : 1;
  const topMat = photo?.wood
    ? photoMaterial(photo.wood, 1.4, 0.9, { roughness: 0.48, metalness: 0.08, normal: 0.55, envMapIntensity: 0.4 })
    : new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.55, metalness: 0.04 });
  if (!photo?.wood) applyMaps(topMat, woodMaps("#c4a06a", "#8d6844", 3), 1, 1, 0.45);
  const top = new THREE.Mesh(rbox(1.32 * s, 0.05, 0.68 * s, 0.012, 2), topMat);
  top.position.y = 0.74;
  top.castShadow = true;
  top.receiveShadow = true;
  const legMat = brushedMetal("#8d939b");
  const legGeo = cyl(0.02, 0.02, 0.72, 10);
  for (const [x, z] of [[-0.56, -0.26], [0.56, -0.26], [-0.56, 0.26], [0.56, 0.26]]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(x * s, 0.36, z * s);
    leg.castShadow = true;
    group.add(leg);
  }
  group.add(top);

  const accent = bot.appearance?.body?.accent || "#7EB6FF";
  const screenTex = monitorTexture(accent);
  const screenMat = new THREE.MeshStandardMaterial({
    color: "#d7e2ee",
    map: screenTex,
    emissive: new THREE.Color("#d7e2ee"),
    emissiveMap: screenTex,
    emissiveIntensity: 0.22,
    roughness: 0.28,
    metalness: 0.04,
  });
  const screen = new THREE.Mesh(box(0.46 * s, 0.28 * s, 0.012), screenMat);
  screen.position.set(0, 1.08, -0.04 * s);
  const bezel = new THREE.Mesh(rbox(0.52 * s, 0.34 * s, 0.028, 0.008, 1), mat("#1c2128", { roughness: 0.4, metalness: 0.55 }));
  bezel.position.set(0, 1.08, -0.02 * s);
  const neck = new THREE.Mesh(cyl(0.018, 0.018, 0.16, 8), brushedMetal("#9aa3ad"));
  neck.position.set(0, 0.9, -0.02 * s);
  const foot = new THREE.Mesh(cyl(0.09, 0.09, 0.012, 12), brushedMetal("#9aa3ad"));
  foot.position.set(0, 0.78, 0.02 * s);
  group.add(bezel, screen, neck, foot);

  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.42 * s, 0.24 * s), basic(accent, { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
  glow.position.set(0, 1.08, -0.055 * s);
  glow.visible = false;
  group.add(glow);

  const keys = new THREE.Mesh(rbox(0.34 * s, 0.018, 0.12 * s, 0.004, 1), new THREE.MeshStandardMaterial({ map: keyboardTexture(), roughness: 0.72, metalness: 0.05 }));
  keys.position.set(-0.02 * s, 0.775, -0.22 * s);
  const mouse = new THREE.Mesh(rbox(0.05, 0.02, 0.08, 0.008, 1), mat("#d7dbe0", { roughness: 0.45, metalness: 0.15 }));
  mouse.position.set(0.26 * s, 0.775, -0.2 * s);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.1 * s, 0.92, -0.02 * s),
    new THREE.Vector3(0.18 * s, 0.78, -0.1 * s),
    new THREE.Vector3(0.12 * s, 0.77, -0.2 * s),
  ]);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.007, 5, false), mat("#1a1d22", { roughness: 0.55 }));
  const mug = new THREE.Group();
  mug.position.set(-0.42 * s, 0.8, -0.08 * s);
  mug.add(new THREE.Mesh(cyl(0.035, 0.032, 0.07, 12), mat("#f4f1ea", { roughness: 0.4, metalness: 0.05 })));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 10), mat("#f4f1ea", { roughness: 0.4 }));
  handle.position.x = 0.04;
  mug.add(handle);
  group.add(keys, mouse, cable, mug);
  addDeskLamp(group, s);

  const plaque = new THREE.Mesh(box(0.4 * s, 0.055 * s, 0.012), mat("#F3E6C8", { roughness: 0.6 }));
  plaque.position.set(0, 1.08 + 0.2 * s, -0.02 * s);
  plaque.rotation.y = Math.PI;
  group.add(plaque);
  const label = cssLabel("", "plate", 0, 1.08 + 0.2 * s, -0.02 * s);
  label.element.dataset.bot = bot.id;
  label.element.querySelector("strong").textContent = bot.name;
  label.element.querySelector("em").textContent = bot.role;
  group.add(label);

  const chair = officeChair();
  const dist = desk.size === "small" ? 0.84 : 1.0;
  chair.position.set(0, 0, -dist);
  group.add(chair);

  if ((desk.props || []).includes("planta")) addPlant(group, 0.42 * s, 0, 0.45, 0.78);

  scene.add(group);
  contactShadow(scene, desk.x, desk.z, 0.78, 0.5);
  return { id: bot.id, seat: seatForDesk(desk), area: desk.area, screen, glow, group };
}

function addGameTable(scene, table, dynamics) {
  const group = new THREE.Group();
  group.position.set(table.x, 0, table.z);
  const wood = mat("#A56B3C", { roughness: 0.68, flat: false });
  const top = new THREE.Mesh(cyl(0.62, 0.62, 0.07, 16), wood);
  top.position.y = 0.7;
  top.castShadow = true;
  top.receiveShadow = true;
  const pedestal = new THREE.Mesh(cyl(0.08, 0.1, 0.7, 8), mat("#5C3B24", { roughness: 0.75 }));
  pedestal.position.y = 0.35;
  group.add(top, pedestal);
  for (const index of [0, 1, 2, 3].slice(0, table.seats)) {
    const spot = seatPoints(table)[index];
    const chair = new THREE.Mesh(cyl(0.16, 0.16, 0.06, 10), mat("#44515C", { roughness: 0.7 }));
    chair.position.set(spot.x - table.x, 0.4, spot.z - table.z);
    group.add(chair);
  }

  const state = { id: table.id, group, update() {} };
  if (table.game === "ajedrez") state.update = addChess(group, dynamics);
  if (table.game === "cartas") state.update = addCards(group, dynamics);
  if (table.game === "domino") state.update = addDomino(group, dynamics);
  scene.add(group);
  contactShadow(scene, table.x, table.z, 0.85, 0.85);
  return state;
}

function addChess(group) {
  const board = new THREE.Mesh(box(0.72, 0.02, 0.72), new THREE.MeshStandardMaterial({ map: chessTexture(), roughness: 0.55 }));
  board.position.y = 0.75;
  group.add(board);
  const pieces = [];
  const light = mat("#F6F1E4", { roughness: 0.55, flat: false });
  const dark = mat("#1F3D32", { roughness: 0.55, flat: false });
  const files = [-3, -2, -1, 0, 1, 2, 3];
  for (const file of files) {
    pieces.push(piece(group, pawn(light), file, -2.2));
    pieces.push(piece(group, pawn(dark), file, 2.2));
  }
  pieces.push(piece(group, rook(light), -3, -3));
  pieces.push(piece(group, rook(dark), 3, 3));
  pieces.push(piece(group, knight(light), -2, -3));
  pieces.push(piece(group, queen(dark), 0, 3));
  return (elapsed, active) => {
    for (const item of pieces) {
      item.mesh.position.x = item.x;
      item.mesh.position.z = item.z;
      item.mesh.position.y = 0.78;
    }
    if (!active) return;
    const mover = pieces[Math.floor(elapsed / 2.4) % pieces.length];
    const hop = Math.sin(((elapsed % 2.4) / 2.4) * Math.PI);
    mover.mesh.position.x = mover.x + hop * 0.1;
    mover.mesh.position.z = mover.z + hop * 0.06;
    mover.mesh.position.y = 0.78 + hop * 0.1;
  };
}

function addCards(group) {
  const felt = new THREE.Mesh(cyl(0.5, 0.5, 0.02, 20), mat("#1E6B45", { roughness: 0.85, flat: false }));
  felt.position.y = 0.75;
  group.add(felt);
  const cards = [];
  for (let i = 0; i < 10; i += 1) {
    const card = new THREE.Mesh(box(0.07, 0.008, 0.1), new THREE.MeshStandardMaterial({ map: cardTexture(i), roughness: 0.6 }));
    card.position.set(0, 0.78 + i * 0.004, 0);
    card.userData.home = card.position.clone();
    group.add(card);
    cards.push(card);
  }
  return (elapsed, active) => {
    cards.forEach((card, index) => {
      const deal = active ? (elapsed * 0.35 + index * 0.18) % 4 : 0;
      const fan = Math.min(1, deal);
      const angle = (index - 4.5) * 0.18;
      card.position.x = Math.sin(angle) * 0.28 * fan;
      card.position.z = Math.cos(index) * 0.05 * fan;
      card.position.y = 0.78 + index * 0.004 + fan * 0.02;
      card.rotation.y = angle * fan;
      card.rotation.z = Math.sin(elapsed * 2 + index) * 0.04 * fan;
    });
  };
}

function addDomino(group) {
  const tiles = [];
  for (let i = 0; i < 8; i += 1) {
    const tile = new THREE.Mesh(box(0.045, 0.012, 0.09), new THREE.MeshStandardMaterial({ map: dominoTexture((i * 3) % 7, (i + 2) % 7), roughness: 0.55 }));
    tile.position.set(-0.24 + i * 0.07, 0.76, (i % 2) * 0.08 - 0.04);
    tile.rotation.y = i % 2 === 0 ? 0.1 : -0.4;
    group.add(tile);
    tiles.push(tile);
  }
  return (elapsed, active) => {
    if (!active) return;
    const i = Math.floor(elapsed / 1.6) % tiles.length;
    const tile = tiles[i];
    const f = (elapsed % 1.6) / 1.6;
    tile.position.y = 0.76 + Math.sin(f * Math.PI) * 0.06;
    tile.position.x = -0.24 + i * 0.07 + Math.sin(f * Math.PI) * 0.05;
  };
}

function addSofa(scene, obstacles) {
  const g = new THREE.Group();
  g.position.set(4.55, 0, 14.55);
  const cloth = photo?.leather
    ? photoMaterial(photo.leather, 2, 1.2, { color: "#7a3a34", roughness: 0.7, metalness: 0.04, normal: 0.6 })
    : fabric("#8c3d3d");
  const base = new THREE.Mesh(rbox(2.4, 0.28, 0.7, 0.04, 2), cloth);
  base.position.y = 0.32;
  const back = new THREE.Mesh(rbox(2.4, 0.5, 0.16, 0.03, 2), cloth);
  back.position.set(0, 0.68, 0.26);
  const armMat = fabric("#6e2e2e");
  for (const x of [-1.18, 1.18]) {
    const arm = new THREE.Mesh(rbox(0.18, 0.36, 0.7, 0.03, 2), armMat);
    arm.position.set(x, 0.48, 0);
    g.add(arm);
  }
  for (const x of [-0.75, 0, 0.75]) {
    const cushion = new THREE.Mesh(rbox(0.68, 0.1, 0.48, 0.03, 2), fabric("#c46a5a"));
    cushion.position.set(x, 0.5, -0.04);
    g.add(cushion);
  }
  g.add(base, back);
  g.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  scene.add(g);
  contactShadow(scene, 4.55, 14.55, 1.35, 0.55);
  obstacles.push({ x: 4.55, z: 14.7, hw: 1.3, hd: 0.28, pad: 0.05 });
}

function addCoffee(scene, obstacles, dynamics) {
  const g = new THREE.Group();
  g.position.set(20.35, 0, 14.15);
  const body = new THREE.Mesh(box(0.46, 0.7, 0.38), mat("#2B3038", { metalness: 0.35, roughness: 0.45, flat: false }));
  body.position.y = 0.55;
  const door = new THREE.Mesh(box(0.28, 0.32, 0.02), mat("#111418", { roughness: 0.3, metalness: 0.4 }), false);
  door.position.set(0, 0.42, 0.2);
  const cup = new THREE.Mesh(cyl(0.05, 0.04, 0.07, 10), mat("#F4F1EA", { roughness: 0.5 }), false);
  cup.position.set(0.22, 0.95, 0.05);
  const pot = new THREE.Mesh(cyl(0.07, 0.07, 0.16, 10), mat("#C0C6CE", { metalness: 0.7, roughness: 0.25, flat: false }), false);
  pot.position.set(-0.1, 0.98, 0);
  g.add(body, door, cup, pot);
  const steams = [0, 1, 2].map((i) => {
    const puff = new THREE.Mesh(sph(0.03, 6, 6), mat("#FFFFFF", { transparent: true, opacity: 0.35, depthWrite: false, flat: false }));
    puff.position.set(-0.1, 1.1, 0);
    puff.userData.seed = i;
    g.add(puff);
    return puff;
  });
  scene.add(g);
  obstacles.push({ x: 20.35, z: 14.15, hw: 0.28, hd: 0.24, pad: 0.08 });
  dynamics.push((_dt, elapsed) => {
    for (const puff of steams) {
      const t = (elapsed * 0.35 + puff.userData.seed * 0.33) % 1;
      puff.position.y = 1.08 + t * 0.35;
      puff.position.x = -0.1 + Math.sin(t * 6 + puff.userData.seed) * 0.03;
      puff.scale.setScalar(0.4 + t);
      puff.material.opacity = 0.35 * (1 - t);
    }
  });
}

function addPlant(parent, x, z, scale, y = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  const pot = new THREE.Mesh(cyl(0.09, 0.07, 0.12, 12), mat("#C4784A", { roughness: 0.72 }));
  pot.position.y = 0.06;
  const soil = new THREE.Mesh(cyl(0.075, 0.075, 0.02, 10), mat("#3A2A1C", { roughness: 0.9 }));
  soil.position.y = 0.12;
  g.add(pot, soil);
  const leafMat = mat("#2F8F4E", { roughness: 0.55, side: THREE.DoubleSide });
  const dark = mat("#1f6b38", { roughness: 0.6, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i += 1) {
    const stem = new THREE.Mesh(cyl(0.008, 0.01, 0.16, 5), mat("#3d6a32", { roughness: 0.7 }));
    const angle = (i / 9) * Math.PI * 2;
    stem.position.set(Math.cos(angle) * 0.03, 0.2, Math.sin(angle) * 0.03);
    stem.rotation.z = Math.cos(angle) * 0.5;
    stem.rotation.x = Math.sin(angle) * 0.45;
    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.055, 7), i % 2 ? leafMat : dark);
    leaf.scale.set(0.55, 1.7, 1);
    leaf.position.y = 0.1;
    stem.add(leaf);
    g.add(stem);
  }
  parent.add(g);
  return g;
}

function addLamp(scene, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const pole = new THREE.Mesh(cyl(0.025, 0.03, 1.5, 12), brushedMetal("#2c3138"));
  pole.position.y = 0.75;
  const shade = new THREE.Mesh(cyl(0.16, 0.1, 0.12, 16), mat("#f3e2b8", { emissive: "#f3e2b8", emissiveIntensity: 0.55, roughness: 0.45 }));
  shade.position.y = 1.52;
  g.add(pole, shade);
  scene.add(g);
}

function addWatchStools(scene) {
  for (const spot of WATCH_SPOTS) {
    const stool = new THREE.Mesh(cyl(0.14, 0.14, 0.06, 10), mat("#44515C", { roughness: 0.7 }));
    stool.position.set(spot.x, 0.4, spot.z);
    stool.castShadow = true;
    const leg = new THREE.Mesh(cyl(0.03, 0.03, 0.38, 6), mat("#222", { metalness: 0.4 }), false);
    leg.position.set(spot.x, 0.19, spot.z);
    scene.add(stool, leg);
  }
}

function addRug(scene, x, z, w, d, color) {
  const material = new THREE.MeshStandardMaterial({
    map: rugTexture(color),
    roughness: 0.96,
    metalness: 0,
  });
  material.map.repeat.set(w > 6 ? 2 : 1, d > 4 ? 2 : 1);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(x, 0.016, z);
  rug.receiveShadow = true;
  scene.add(rug);
}

function block(scene, obstacles, x, y, z, w, h, d, color, solid, cutaways, outside) {
  const wallMat = plasterMaterial(Boolean(outside), outside ? "#f4efe8" : color);
  const wall = new THREE.Mesh(box(w, h, d), wallMat);
  wall.position.set(x, y, z);
  wall.castShadow = h > 1;
  wall.receiveShadow = true;
  scene.add(wall);
  if (solid) obstacles.push({ x, z, hw: w / 2, hd: d / 2, pad: 0.02 });
  const boardMat = trimMaterial(Boolean(outside));
  const board = new THREE.Mesh(box(w + 0.06, 0.16, d + 0.08), boardMat);
  board.position.set(x, 0.08, z);
  board.castShadow = false;
  board.receiveShadow = true;
  scene.add(board);
  if (outside) {
    cutaways.push({ material: wallMat, outside, open: 1 }, { material: boardMat, outside, open: 1 });
  }
}

function addWindow(scene) {
  const group = new THREE.Group();
  group.position.set(6.15, 1.52, 0.6);
  const frame = mat("#f4efe6", { roughness: 0.46, metalness: 0.08 });
  const bar = (w, h, d, x, y) => {
    const piece = new THREE.Mesh(box(w, h, d), frame);
    piece.position.set(x, y, 0);
    piece.castShadow = true;
    group.add(piece);
  };
  bar(4.6, 0.11, 0.12, 0, 0.64);
  bar(4.6, 0.11, 0.12, 0, -0.64);
  bar(0.11, 1.4, 0.12, -2.24, 0);
  bar(0.11, 1.4, 0.12, 2.24, 0);
  bar(0.055, 1.16, 0.08, -0.75, 0);
  bar(0.055, 1.16, 0.08, 0.75, 0);
  bar(4.4, 0.055, 0.08, 0, 0);
  const glass = new THREE.Mesh(box(4.35, 1.16, 0.025), glassMaterial({ transmission: 0.92 }));
  group.add(glass);
  scene.add(group);
}

function addDeskLamp(group, s) {
  const lamp = new THREE.Group();
  lamp.position.set(0.42 * s, 0.775, 0.18 * s);
  const metal = brushedMetal("#3c434c");
  const base = new THREE.Mesh(cyl(0.055, 0.06, 0.016, 16), metal);
  const stem = new THREE.Mesh(cyl(0.007, 0.007, 0.28, 8), metal);
  stem.position.y = 0.15;
  const arm = new THREE.Mesh(cyl(0.006, 0.006, 0.14, 8), metal);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-0.05, 0.28, 0);
  const shade = new THREE.Mesh(
    cyl(0.075, 0.042, 0.055, 16),
    mat("#f4e2c0", { emissive: "#ffd7a2", emissiveIntensity: 0.9, roughness: 0.42 }),
  );
  shade.position.set(-0.1, 0.26, 0);
  lamp.add(base, stem, arm, shade);
  if (qualityTier() === "high") {
    const bulb = new THREE.PointLight(0xffd2a4, 0.38, 2.4, 2);
    bulb.position.set(-0.1, 0.22, 0);
    lamp.add(bulb);
  }
  group.add(lamp);
}

function addSkyline(scene) {
  const city = new THREE.Mesh(
    new THREE.PlaneGeometry(42, 16),
    new THREE.MeshBasicMaterial({ map: cityBackdrop(), side: THREE.DoubleSide }),
  );
  city.position.set(11, 7.2, -2.4);
  scene.add(city);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(48, 8),
    mat("#6d7378", { roughness: 0.9, metalness: 0.05 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(11, -0.02, -3.2);
  scene.add(ground);
}

function addPictures(scene) {
  addPicture(scene, 0.51, 1.55, 2.35, Math.PI / 2, "#c4784a");
  addPicture(scene, 0.51, 1.4, 11.15, Math.PI / 2, "#3d6e8a");
  addPicture(scene, 15.05, 1.5, 0.51, 0, "#8a5a34");
  addPicture(scene, 19.45, 1.38, 0.51, 0, "#2f6f4e");
}

function addPicture(scene, x, y, z, rotY, color) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  const frame = new THREE.Mesh(rbox(0.58, 0.42, 0.035, 0.012, 1), mat("#6b442c", { roughness: 0.55 }));
  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.28),
    new THREE.MeshStandardMaterial({ map: pictureTexture(color), roughness: 0.62, side: THREE.DoubleSide }),
  );
  art.position.z = 0.022;
  g.add(frame, art);
  scene.add(g);
}

function pictureTexture(accent) {
  return paintTexture(160, 100, (ctx, w, h) => {
    ctx.fillStyle = "#efe6d4";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, h * 0.55, w, h * 0.45);
    ctx.fillStyle = "#d7e4ee";
    ctx.fillRect(0, 0, w, h * 0.55);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(18, h * 0.62);
    ctx.lineTo(55, 22);
    ctx.lineTo(92, h * 0.6);
    ctx.fill();
    ctx.fillStyle = "#f4f1ea";
    ctx.beginPath();
    ctx.arc(120, 24, 10, 0, Math.PI * 2);
    ctx.fill();
  });
}

function rugTexture(color) {
  const texture = paintTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(246, 236, 210, 0.85)";
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, w - 44, h - 44);
    ctx.globalAlpha = 0.18;
    for (let i = 0; i < 18; i += 1) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 18 + i * 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#000";
    for (let n = 0; n < 400; n += 1) ctx.fillRect((n * 47) % w, (n * 83) % h, 2, 2);
    ctx.globalAlpha = 1;
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

let contactMaterial = null;

function contactShadow(scene, x, z, rx, rz) {
  if (!contactMaterial) {
    const map = paintTexture(128, 128, (ctx, w, h) => {
      const fade = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2);
      fade.addColorStop(0, "rgba(22, 14, 10, 0.62)");
      fade.addColorStop(0.55, "rgba(22, 14, 10, 0.28)");
      fade.addColorStop(1, "rgba(22, 14, 10, 0)");
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, w, h);
    });
    contactMaterial = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), contactMaterial);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(x, 0.021, z);
  shadow.renderOrder = 1;
  scene.add(shadow);
}

function photoMaterial(set, repeatX, repeatY, opts = {}) {
  const material = new THREE.MeshStandardMaterial({
    color: opts.color || "#ffffff",
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0.04,
    envMapIntensity: opts.envMapIntensity ?? 0.4,
    side: opts.side || THREE.FrontSide,
    transparent: Boolean(opts.transparent),
    opacity: opts.opacity ?? 1,
  });
  const diff = set.diff.clone();
  const nor = set.nor.clone();
  const rough = set.rough.clone();
  for (const tex of [diff, nor, rough]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
  }
  material.map = diff;
  material.normalMap = nor;
  material.roughnessMap = rough;
  material.normalScale = new THREE.Vector2(opts.normal ?? 0.6, opts.normal ?? 0.6);
  return material;
}

let monitorMap = null;

function monitorTexture(accent) {
  if (monitorMap) return monitorMap;
  monitorMap = paintTexture(256, 160, (ctx, w, h) => {
    ctx.fillStyle = "#101820";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(16, 18, 150, 78);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#e7eef6";
    ctx.fillRect(18, 108, 90, 8);
    ctx.fillRect(18, 124, 140, 6);
    ctx.fillStyle = "#8fb4d4";
    ctx.fillRect(176, 22, 62, 36);
    ctx.fillRect(176, 66, 62, 18);
  });
  return monitorMap;
}

function cityBackdrop() {
  return paintTexture(768, 320, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#8eaccc");
    sky.addColorStop(0.55, "#c5d3e0");
    sky.addColorStop(1, "#9aa3aa");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 28; i += 1) {
      const bw = 18 + (i % 5) * 10;
      const bh = 40 + ((i * 37) % 140);
      const x = (i * 27) % (w - bw);
      ctx.fillStyle = i % 3 === 0 ? "#2c343c" : "#3d4650";
      ctx.fillRect(x, h - bh - 20, bw, bh);
      ctx.fillStyle = "rgba(255, 214, 150, 0.35)";
      for (let y = h - bh; y < h - 28; y += 8) {
        for (let wx = x + 3; wx < x + bw - 3; wx += 6) ctx.fillRect(wx, y, 2, 3);
      }
    }
  });
}

function cssLabel(text, className, x, y, z) {
  const element = document.createElement("div");
  element.className = className;
  if (className === "plate") element.innerHTML = "<strong></strong><em></em>";
  else element.textContent = text;
  const object = new CSS2DObject(element);
  object.position.set(x, y, z);
  return object;
}

export function seatPoints(table) {
  return [0, 1, 2, 3].slice(0, table.seats).map((index) => {
    const local = [
      { x: -1.05, z: -1.05 },
      { x: 1.05, z: 1.05 },
      { x: 1.12, z: -0.92 },
      { x: -1.12, z: 0.92 },
    ][index];
    const x = table.x + local.x;
    const z = table.z + local.z;
    return { x, z, yaw: Math.atan2(table.x - x, table.z - z), tableId: table.id, seatIndex: index };
  });
}

function chessTexture() {
  return paintTexture(256, 256, (ctx) => {
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? "#F3E6C8" : "#2F6A4A";
        ctx.fillRect(col * 32, row * 32, 32, 32);
      }
    }
  });
}

function cardTexture(index) {
  return paintTexture(80, 112, (ctx, w, h) => {
    ctx.fillStyle = index % 2 === 0 ? "#F7F4EF" : "#F4F7FB";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#1C1915";
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = index % 3 === 0 ? "#B4232C" : "#1C1915";
    ctx.font = "700 36px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(["A", "K", "Q", "J", "10", "9"][index % 6], w / 2, h / 2);
  });
}

function dominoTexture(a, b) {
  return paintTexture(64, 128, (ctx, w, h) => {
    ctx.fillStyle = "#F7F4EF";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#1C1915";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.beginPath();
    ctx.moveTo(6, h / 2);
    ctx.lineTo(w - 6, h / 2);
    ctx.stroke();
    pips(ctx, a, h * 0.25);
    pips(ctx, b, h * 0.75);
  });
}

function pips(ctx, n, y) {
  ctx.fillStyle = "#1C1915";
  const spots = [
    [],
    [[0, 0]],
    [[-1, -1], [1, 1]],
    [[-1, -1], [0, 0], [1, 1]],
    [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  ][n] || [];
  for (const [x, dy] of spots) {
    ctx.beginPath();
    ctx.arc(32 + x * 12, y + dy * 12, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function piece(group, object, file, rank) {
  object.position.set(file * 0.08, 0.78, rank * 0.08);
  group.add(object);
  return { mesh: object, x: object.position.x, z: object.position.z };
}

function pawn(material) {
  return turned(material, [[0.032, 0], [0.034, 0.012], [0.02, 0.02], [0.014, 0.045], [0.02, 0.058], [0.012, 0.072], [0.018, 0.086]]);
}

function rook(material) {
  return turned(material, [[0.036, 0], [0.038, 0.012], [0.026, 0.02], [0.024, 0.07], [0.034, 0.082], [0.03, 0.096]]);
}

function knight(material) {
  const g = new THREE.Group();
  g.add(turned(material, [[0.034, 0], [0.036, 0.01], [0.022, 0.018], [0.02, 0.04]]));
  const neck = sized(cyl(0.016, 0.02, 0.04, 10), material, 0.05);
  neck.rotation.x = -0.5;
  const head = sized(sph(0.022, 12, 8), material, 0.07);
  head.scale.set(0.8, 1.1, 1.3);
  head.position.z = 0.02;
  g.add(neck, head);
  return g;
}

function queen(material) {
  return turned(material, [[0.036, 0], [0.038, 0.012], [0.016, 0.03], [0.022, 0.08], [0.012, 0.1], [0.02, 0.112], [0.008, 0.126]]);
}

function turned(material, points) {
  const mesh = new THREE.Mesh(
    new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 14),
    material,
  );
  mesh.castShadow = true;
  return mesh;
}

const plasterByTint = new Map();
let sharedTrim = null;

function plasterMaterial(fade, tint) {
  if (photo?.plaster) {
    return photoMaterial(photo.plaster, fade ? 5 : 2.2, fade ? 1.4 : 1.3, {
      color: "#f3efe8",
      roughness: 0.94,
      metalness: 0.01,
      normal: 0.7,
      envMapIntensity: 0.2,
      transparent: fade,
      side: fade ? THREE.DoubleSide : THREE.FrontSide,
    });
  }
  if (!fade && plasterByTint.has(tint)) return plasterByTint.get(tint);
  const material = new THREE.MeshStandardMaterial({
    color: tint,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.25,
    transparent: fade,
    opacity: 1,
    side: fade ? THREE.DoubleSide : THREE.FrontSide,
  });
  applyMaps(material, plasterMaps(), fade ? 4 : 1.5, fade ? 1 : 1, 0.22);
  if (!fade) plasterByTint.set(tint, material);
  return material;
}

function trimMaterial(fade) {
  if (!fade && sharedTrim) return sharedTrim;
  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.72,
    metalness: 0.06,
    transparent: fade,
    opacity: 1,
    side: fade ? THREE.DoubleSide : THREE.FrontSide,
  });
  applyMaps(material, woodMaps("#6d4b34", "#4a3122", 3), 3, 1, 0.3);
  if (!fade) sharedTrim = material;
  return material;
}

function officeChair() {
  const chair = new THREE.Group();
  const cloth = photo?.leather
    ? photoMaterial(photo.leather, 1.6, 1.6, { color: "#2c3642", roughness: 0.68, metalness: 0.06, normal: 0.75, envMapIntensity: 0.35 })
    : fabric("#3d4c59");
  const metal = brushedMetal("#8e969e");
  const seat = new THREE.Mesh(rbox(0.4, 0.07, 0.4, 0.02, 2), cloth);
  seat.position.y = 0.46;
  seat.castShadow = true;
  const back = new THREE.Mesh(rbox(0.38, 0.4, 0.055, 0.018, 2), cloth);
  back.position.set(0, 0.74, 0.16);
  back.rotation.x = -0.06;
  back.castShadow = true;
  const post = new THREE.Mesh(cyl(0.025, 0.028, 0.28, 10), metal);
  post.position.y = 0.28;
  for (let i = 0; i < 5; i += 1) {
    const spoke = new THREE.Group();
    spoke.rotation.y = (i / 5) * Math.PI * 2;
    const bar = new THREE.Mesh(box(0.15, 0.015, 0.025), metal);
    bar.position.set(0.07, 0.1, 0);
    const wheel = new THREE.Mesh(cyl(0.022, 0.022, 0.016, 8), mat("#22262c", { roughness: 0.6 }));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0.15, 0.055, 0);
    spoke.add(bar, wheel);
    chair.add(spoke);
  }
  for (const x of [-0.2, 0.2]) {
    const rest = new THREE.Mesh(rbox(0.04, 0.04, 0.18, 0.01, 1), mat("#2c343c", { roughness: 0.55, metalness: 0.2 }));
    rest.position.set(x, 0.56, 0.02);
    chair.add(rest);
  }
  chair.add(seat, back, post);
  return chair;
}

let keyboardMap = null;

function keyboardTexture() {
  if (keyboardMap) return keyboardMap;
  keyboardMap = paintTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = "#2a3038";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#d5dbe3";
    for (let row = 0; row < 4; row += 1) {
      const count = row === 3 ? 8 : 12;
      for (let col = 0; col < count; col += 1) {
        ctx.fillRect(10 + col * 20 + (row === 3 ? 16 : 0), 10 + row * 20, 14, 12);
      }
    }
  });
  return keyboardMap;
}

function addWhiteboard(scene) {
  const board = new THREE.Group();
  board.position.set(16.4, 1.32, 0.51);
  const frame = new THREE.Mesh(rbox(1.7, 0.95, 0.04, 0.01, 1), brushedMetal("#d5d8dc"));
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.52, 0.78),
    new THREE.MeshStandardMaterial({ map: boardTexture(), roughness: 0.4, metalness: 0.02, side: THREE.DoubleSide }),
  );
  face.position.z = 0.024;
  const tray = new THREE.Mesh(box(1.5, 0.03, 0.06), mat("#e8e4dc", { roughness: 0.7 }));
  tray.position.set(0, -0.46, 0.04);
  board.add(frame, face, tray);
  scene.add(board);
}

function boardTexture() {
  return paintTexture(320, 180, (ctx, w, h) => {
    ctx.fillStyle = "#f7f8f6";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#2f6f9f";
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 36, 90, 50);
    ctx.beginPath();
    ctx.moveTo(150, 120);
    ctx.lineTo(210, 50);
    ctx.lineTo(270, 90);
    ctx.strokeStyle = "#c4554a";
    ctx.stroke();
    ctx.fillStyle = "#1f8a4c";
    ctx.fillRect(40, 110, 70, 8);
  });
}

function addGlassPartition(scene) {
  const pane = new THREE.Mesh(box(0.03, 1.35, 1.45), glassMaterial({ transmission: 0.9, thickness: 0.12 }));
  pane.position.set(7.16, 1.4, 5.45);
  const metal = brushedMetal("#cfd4da");
  const top = new THREE.Mesh(box(0.05, 0.04, 1.55), metal);
  top.position.set(7.16, 2.08, 5.45);
  const mid = new THREE.Mesh(box(0.04, 1.35, 0.03), metal);
  mid.position.set(7.16, 1.4, 5.45);
  scene.add(pane, top, mid);
}

function sized(geometry, material, y) {
  const object = new THREE.Mesh(geometry, material);
  object.position.y = y;
  object.castShadow = true;
  return object;
}
