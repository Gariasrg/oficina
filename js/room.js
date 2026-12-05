import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { AUTO_SLOTS, DOOR, ROOMS, SOFA_SPOTS, TABLES, WATCH_SPOTS, facingVector } from "./layout.js";
import { addDecor } from "./decor.js";
import { basic, box, cyl, mat, paintTexture, sph, woodTexture } from "./materials.js";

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

  const oak = woodTexture("#E7D3B0", "#C4A574", 9);
  oak.wrapS = THREE.RepeatWrapping;
  oak.wrapT = THREE.RepeatWrapping;
  oak.repeat.set(3, 4);
  const walnut = woodTexture("#8C5A34", "#5C3A22", 8);
  walnut.wrapS = THREE.RepeatWrapping;
  walnut.wrapT = THREE.RepeatWrapping;
  walnut.repeat.set(2, 2);
  const tile = woodTexture("#E6D2B8", "#CDB292", 6);
  tile.wrapS = THREE.RepeatWrapping;
  tile.wrapT = THREE.RepeatWrapping;
  tile.repeat.set(3, 3);

  const plinth = new THREE.Mesh(box(23.2, 0.38, 16.6), mat("#6A4630", { roughness: 0.8, flat: false }));
  plinth.position.set(11, -0.2, 8);
  plinth.receiveShadow = true;
  scene.add(plinth);

  addFloor(scene, ROOMS.despacho, walnut);
  addFloor(scene, ROOMS.open, oak);
  addFloor(scene, ROOMS.break, tile);
  addFloor(scene, { x0: 0.45, z0: 6.45, x1: 7.15, z1: 8.45 }, tile);

  addWalls(scene, obstacles);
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
        desk.screen.material.emissiveIntensity = on ? 0.95 : 0.05;
        desk.glow.visible = on;
      }
    },
    setDoorOpen(open) {
      door.userData.wantOpen = open;
    },
  };
}

function addFloor(scene, rect, texture) {
  const w = rect.x1 - rect.x0;
  const d = rect.z1 - rect.z0;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, metalness: 0.02 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(rect.x0 + w / 2, 0.005, rect.z0 + d / 2);
  floor.receiveShadow = true;
  scene.add(floor);
}

function addWalls(scene, obstacles) {
  const plaster = "#F3EEE4";
  const trim = "#6B5344";
  block(scene, obstacles, 11, 1.15, 0.32, 22.2, 2.3, 0.32, plaster, true);
  block(scene, obstacles, 0.32, 1.15, 8, 0.32, 2.3, 15.4, plaster, true);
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

  const glass = new THREE.Mesh(box(4.2, 1.05, 0.06), mat("#C5DCEA", { transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.1, flat: false, depthWrite: false }));
  glass.position.set(6.2, 1.55, 0.55);
  scene.add(glass);
  const mullion = new THREE.Mesh(box(4.3, 0.08, 0.08), mat("#F7F4EF", { roughness: 0.5 }));
  mullion.position.set(6.2, 1.05, 0.55);
  const mullion2 = mullion.clone();
  mullion2.position.y = 2.05;
  scene.add(mullion, mullion2);
}

function addDoor(scene) {
  const hinge = new THREE.Group();
  hinge.position.set(DOOR.x, 0, DOOR.hingeZ);
  const door = new THREE.Mesh(box(0.08, 1.9, 1.32), mat("#7A5134", { roughness: 0.68, flat: false }));
  door.position.set(-0.02, 0.98, 0.66);
  door.castShadow = true;
  const handle = new THREE.Mesh(sph(0.035, 8, 6), mat("#D4AF37", { metalness: 0.8, roughness: 0.25, flat: false }));
  handle.position.set(-0.08, 0.95, 1.1);
  hinge.add(door, handle);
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
  const top = new THREE.Mesh(box(1.28 * s, 0.06, 0.66 * s), mat("#A67C52", { roughness: 0.7, flat: false }));
  top.position.y = 0.74;
  top.castShadow = true;
  top.receiveShadow = true;
  const legGeo = box(0.06, 0.74, 0.06);
  const legMat = mat("#6B4A32", { roughness: 0.75 });
  for (const [x, z] of [[-0.55, -0.24], [0.55, -0.24], [-0.55, 0.24], [0.55, 0.24]]) {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(x * s, 0.37, z * s);
    leg.castShadow = true;
    group.add(leg);
  }
  group.add(top);

  const accent = bot.appearance?.body?.accent || "#7EB6FF";
  const screenMat = new THREE.MeshStandardMaterial({
    color: "#9BB8D0",
    emissive: new THREE.Color(accent),
    emissiveIntensity: 0.05,
    roughness: 0.22,
    metalness: 0.05,
  });
  const screen = new THREE.Mesh(box(0.46 * s, 0.3 * s, 0.025), screenMat);
  screen.position.set(0, 1.02, -0.12 * s);
  screen.rotation.y = Math.PI;
  const bezel = new THREE.Mesh(box(0.52 * s, 0.36 * s, 0.02), mat("#20242C", { roughness: 0.45, metalness: 0.3, flat: false }));
  bezel.position.set(0, 1.02, -0.1 * s);
  const stand = new THREE.Mesh(box(0.06, 0.16, 0.06), mat("#20242C", { metalness: 0.3 }), false);
  stand.position.set(0, 0.84, -0.08 * s);
  group.add(bezel, screen, stand);

  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.42 * s, 0.26 * s), basic(accent, { transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  glow.position.set(0, 1.02, -0.15 * s);
  glow.rotation.y = Math.PI;
  glow.visible = false;
  group.add(glow);

  const keys = new THREE.Mesh(box(0.32 * s, 0.02, 0.12 * s), mat("#2C3138", { roughness: 0.6 }));
  keys.position.set(0, 0.78, -0.22 * s);
  group.add(keys);

  const plaque = new THREE.Mesh(box(0.72 * s, 0.22 * s, 0.03), mat("#F3E6C8", { roughness: 0.6, flat: false }));
  plaque.position.set(0, 1.28, -0.2 * s);
  plaque.rotation.y = Math.PI;
  group.add(plaque);
  const label = cssLabel("", "plate", 0, 1.22, -0.22 * s);
  label.element.querySelector("strong").textContent = bot.name;
  label.element.querySelector("em").textContent = bot.role;
  group.add(label);

  const chair = new THREE.Group();
  const dist = desk.size === "small" ? 0.84 : 1.0;
  chair.position.set(0, 0, -dist);
  const seat = new THREE.Mesh(box(0.36, 0.06, 0.36), mat("#3E4C59", { roughness: 0.7 }));
  seat.position.y = 0.42;
  const back = new THREE.Mesh(box(0.36, 0.32, 0.05), mat("#3E4C59", { roughness: 0.7 }));
  back.position.set(0, 0.64, 0.16);
  const post = new THREE.Mesh(cyl(0.035, 0.035, 0.4, 8), mat("#222", { metalness: 0.4 }), false);
  post.position.y = 0.2;
  chair.add(seat, back, post);
  group.add(chair);

  if ((desk.props || []).includes("planta")) addPlant(group, 0.42 * s, 0, 0.45, 0.78);

  scene.add(group);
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
  const cloth = mat("#8C3D3D", { roughness: 0.8 });
  const base = new THREE.Mesh(box(2.5, 0.32, 0.72), cloth);
  base.position.y = 0.32;
  const back = new THREE.Mesh(box(2.5, 0.55, 0.16), cloth);
  back.position.set(0, 0.7, 0.28);
  const armMat = mat("#6E2E2E", { roughness: 0.8 });
  for (const x of [-1.2, 1.2]) {
    const arm = new THREE.Mesh(box(0.16, 0.42, 0.72), armMat);
    arm.position.set(x, 0.48, 0);
    g.add(arm);
  }
  for (const x of [-0.8, 0, 0.8]) {
    const cushion = new THREE.Mesh(box(0.7, 0.1, 0.5), mat("#C46A5A", { roughness: 0.85 }));
    cushion.position.set(x, 0.52, -0.04);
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
  const pot = new THREE.Mesh(cyl(0.09, 0.07, 0.1, 8), mat("#C4784A", { roughness: 0.75 }));
  pot.position.y = 0.05;
  const soil = new THREE.Mesh(cyl(0.08, 0.08, 0.02, 8), mat("#3A2A1C", { roughness: 0.9 }));
  soil.position.y = 0.1;
  g.add(pot, soil);
  const leafMat = mat("#2F8F4E", { roughness: 0.7 });
  for (const [lx, ly, lz, ry] of [[0, 0.22, 0, 0], [0.06, 0.2, 0.03, 0.6], [-0.05, 0.18, 0.02, -0.5]]) {
    const leaf = new THREE.Mesh(sph(0.07, 8, 6), leafMat);
    leaf.scale.set(0.7, 1.3, 0.45);
    leaf.position.set(lx, ly, lz);
    leaf.rotation.z = ry;
    g.add(leaf);
  }
  parent.add(g);
  return g;
}

function addLamp(scene, x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const pole = new THREE.Mesh(cyl(0.025, 0.03, 1.5, 8), mat("#2C3138", { metalness: 0.5, roughness: 0.4 }), false);
  pole.position.y = 0.75;
  const shade = new THREE.Mesh(cyl(0.16, 0.1, 0.12, 10), mat("#F3E2B8", { emissive: "#F3E2B8", emissiveIntensity: 0.35, roughness: 0.5, flat: false }), false);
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
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color, { roughness: 0.95, flat: false }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(x, 0.012, z);
  rug.receiveShadow = true;
  scene.add(rug);
  const edge = new THREE.Mesh(new THREE.RingGeometry(Math.min(w, d) * 0.35, Math.min(w, d) * 0.48, 4), mat("#E6D3A1", { roughness: 0.8 }));
  edge.rotation.x = -Math.PI / 2;
  edge.rotation.z = Math.PI / 4;
  edge.position.set(x, 0.015, z);
  edge.scale.set(w / d, 1, 1);
  scene.add(edge);
}

function block(scene, obstacles, x, y, z, w, h, d, color, solid) {
  const wall = new THREE.Mesh(box(w, h, d), mat(color, { roughness: 0.86 }));
  wall.position.set(x, y, z);
  wall.castShadow = h > 1;
  wall.receiveShadow = true;
  scene.add(wall);
  if (solid) obstacles.push({ x, z, hw: w / 2, hd: d / 2, pad: 0.02 });
  const board = new THREE.Mesh(box(w + 0.02, 0.08, d + 0.02), mat("#6B5344", { roughness: 0.8 }));
  board.position.set(x, 0.04, z);
  scene.add(board);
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
  const g = new THREE.Group();
  g.add(sized(cyl(0.03, 0.035, 0.05, 8), material, 0));
  const head = sized(sph(0.028, 8, 6), material, 0.045);
  g.add(head);
  return g;
}

function rook(material) {
  const g = new THREE.Group();
  g.add(sized(cyl(0.035, 0.04, 0.08, 8), material, 0.01));
  g.add(sized(box(0.06, 0.02, 0.06), material, 0.055));
  return g;
}

function knight(material) {
  const g = new THREE.Group();
  g.add(sized(box(0.04, 0.08, 0.035), material, 0.02));
  const nose = sized(box(0.035, 0.03, 0.04), material, 0.05);
  nose.position.z = 0.02;
  g.add(nose);
  return g;
}

function queen(material) {
  const g = new THREE.Group();
  g.add(sized(cyl(0.02, 0.04, 0.1, 8), material, 0.02));
  g.add(sized(sph(0.03, 8, 6), material, 0.08));
  return g;
}

function sized(geometry, material, y) {
  const object = new THREE.Mesh(geometry, material);
  object.position.y = y;
  object.castShadow = true;
  return object;
}
