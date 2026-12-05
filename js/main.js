import * as THREE from "three";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { ACCESSORY_TYPES, BODY_SHAPES, EMBLEM_TYPES, EYE_STYLES, GAMES, HEAD_SHAPES } from "./appearance.js";
import { BOUNDS } from "./layout.js";
import { createNav } from "./nav.js";
import { createRobot } from "./robots.js";
import { createRoom, usePhotoSurfaces } from "./room.js";
import { foldHistory, relayCredentials } from "./envelope.js";
import { startNtfyRelay } from "./ntfy-live.js";
import { createSim } from "./sim.js";
import { createStage, pixelCap } from "./stage.js";
import { loadOfficeLook } from "./surfaces.js";
import { createUI } from "./ui.js";

const viewport = document.querySelector("#viewport");
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(36, 1, 0.15, 90);
const HOME_AZIMUTH = Math.PI / 4;
const HOME_ELEVATION = (20 * Math.PI) / 180;
const HOME_LOOK = new THREE.Vector3(10.6, 0.75, 7.1);
const ORBIT_RADIUS = 17.6;
const MIN_ELEVATION = (10 * Math.PI) / 180;
const MAX_ELEVATION = (88 * Math.PI) / 180;
const MIN_ZOOM = 0.36;
const MAX_ZOOM = 2.15;
let azimuth = HOME_AZIMUTH;
let elevation = HOME_ELEVATION;
let zoom = 1;
let azimuthTo = azimuth;
let elevationTo = elevation;
let zoomTo = zoom;
const look = HOME_LOOK.clone();
const lookTo = HOME_LOOK.clone();
let autoSpin = false;
let driving = 0;
let roomApi = null;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(pixelCap());
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.domElement.id = "stage";
viewport.appendChild(renderer.domElement);
const stage = createStage(scene, camera, renderer);

const labels = new CSS2DRenderer();
labels.domElement.className = "labels";
viewport.appendChild(labels.domElement);

const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.34, 0.46, 28),
  new THREE.MeshBasicMaterial({ color: 0xe2b657, side: THREE.DoubleSide }),
);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.035;
ring.visible = false;
scene.add(ring);

const demo = new URLSearchParams(location.search).get("demo") === "1";
const relayAuth = demo ? null : relayCredentials(location.hash);
const ui = createUI({ demo });
if (relayAuth) document.body.classList.add("is-relay");
if (window.matchMedia("(max-width: 820px)").matches) document.body.classList.add("is-narrow");

boot().catch((error) => {
  console.error(error);
  const note = document.querySelector("#boot-error");
  note.hidden = false;
  note.textContent = "No se pudo abrir la oficina. Revisa la consola del navegador.";
});

async function boot() {
  const bots = await loadBots(Boolean(relayAuth));
  validate(bots);
  const byId = new Map(bots.map((bot) => [bot.id, bot]));
  const robots = new Map();
  for (const bot of bots) {
    const robot = createRobot(bot, bot.parent ? byId.get(bot.parent) : null);
    scene.add(robot.root);
    robots.set(bot.id, robot);
  }
  const lookPack = await loadOfficeLook(renderer).catch((error) => {
    console.warn(error);
    return null;
  });
  if (lookPack?.environment) stage.setEnvironment(lookPack.environment);
  if (lookPack) usePhotoSurfaces(lookPack);
  const room = createRoom(scene, bots);
  roomApi = room;
  const nav = createNav(room.obstacles, BOUNDS, 0.42);
  for (const anchor of room.anchors) nav.carve(anchor.x, anchor.z, 0.48);

  const sim = createSim({ bots, robots, room, nav, demo, relay: Boolean(relayAuth) });
  sim.setOnChange(() => ui.sync(sim));
  sim.setOnToast((message) => ui.toast(message));
  sim.start();
  if (relayAuth) {
    const history = [];
    const ids = bots.map((bot) => bot.id);
    startNtfyRelay({
      topic: relayAuth.topic,
      keyBytes: relayAuth.keyBytes,
      onStatus: (message) => {
        if (message) ui.toast(message);
      },
      onPayloads: (payloads, { replay }) => {
        if (replay) history.splice(0, history.length, ...payloads);
        else history.push(...payloads);
        sim.loadState(foldHistory(history, ids).state, replay);
      },
    });
  }
  if (new URLSearchParams(location.search).has("debug")) {
    window.__office = {
      actors: () =>
        [...sim.actors.values()].map((actor) => ({
          id: actor.id,
          x: Number(actor.x.toFixed(2)),
          z: Number(actor.z.toFixed(2)),
          activity: actor.activity,
          sit: Number(actor.sit.toFixed(2)),
          path: actor.path.length,
        })),
      project(id) {
        const actor = sim.actors.get(id);
        const vector = new THREE.Vector3(actor.x, 1.15, actor.z);
        vector.project(camera);
        const rect = renderer.domElement.getBoundingClientRect();
        return {
          x: rect.left + ((vector.x + 1) / 2) * rect.width,
          y: rect.top + ((1 - vector.y) / 2) * rect.height,
        };
      },
      setView(nextAzimuth, elevationDeg, nextZoom = 1, lookAt) {
        azimuth = azimuthTo = nextAzimuth;
        elevation = elevationTo = (elevationDeg * Math.PI) / 180;
        zoom = zoomTo = nextZoom;
        if (lookAt) {
          look.set(lookAt.x, lookAt.y ?? 0.9, lookAt.z);
          lookTo.copy(look);
        }
        applyFrustum();
        placeCamera();
        roomApi?.updateCutaway(camera.position, 1);
      },
      tier: stage.tier,
    };
  }
  bindPointer(robots, sim);
  const clock = new THREE.Clock();
  bindViewButtons();
  const frame = () => {
    const dt = Math.min(0.05, clock.getDelta());
    if (autoSpin && driving === 0) azimuthTo += dt * 0.22;
    const damp = 1 - Math.exp(-dt * 9);
    azimuth += (azimuthTo - azimuth) * damp;
    elevation += (elevationTo - elevation) * damp;
    zoom += (zoomTo - zoom) * damp;
    look.lerp(lookTo, damp);
    applyFrustum();
    placeCamera();
    roomApi?.updateCutaway(camera.position, dt);
    sim.update(dt, clock.elapsedTime);
    const selected = ui.currentId();
    if (selected && sim.actors.has(selected)) {
      const actor = sim.actors.get(selected);
      ring.visible = true;
      ring.position.x = actor.x;
      ring.position.z = actor.z;
      ring.scale.setScalar(robots.get(selected).scale);
    } else ring.visible = false;
    document.body.classList.toggle("is-close", zoom < 0.78);
    stage.render();
    labels.render(scene, camera);
    resolveLabels();
    requestAnimationFrame(frame);
  };
  resize();
  requestAnimationFrame(frame);
}

function bindPointer(robots, sim) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const fingers = new Map();
  let pinch = null;
  let moved = 0;

  viewport.addEventListener("contextmenu", (event) => event.preventDefault());
  viewport.addEventListener("pointerdown", (event) => {
    const touch = event.pointerType === "touch";
    const mode = touch ? "rotate" : event.button === 2 || event.shiftKey ? "pan" : "rotate";
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, mode });
    viewport.setPointerCapture(event.pointerId);
    driving = fingers.size;
    if (fingers.size === 1) {
      moved = 0;
      pinch = null;
    } else if (fingers.size >= 2) {
      pinch = gesture(fingers);
      moved = 20;
    }
  });
  const release = (event) => {
    fingers.delete(event.pointerId);
    driving = fingers.size;
    pinch = fingers.size >= 2 ? gesture(fingers) : null;
    if (fingers.size === 1) moved = 20;
  };
  viewport.addEventListener("pointerup", release);
  viewport.addEventListener("pointercancel", release);
  viewport.addEventListener("pointermove", (event) => {
    const hit = project(event, robots);
    viewport.classList.toggle("pointing", Boolean(hit));
    markHotPlate(hit);
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    const dx = event.clientX - finger.x;
    const dy = event.clientY - finger.y;
    finger.x = event.clientX;
    finger.y = event.clientY;
    if (event.pointerType === "touch" && fingers.size >= 2 && pinch) {
      const next = gesture(fingers);
      zoomTo = clamp(zoomTo * (pinch.dist / next.dist), MIN_ZOOM, MAX_ZOOM);
      panBy(next.midX - pinch.midX, next.midY - pinch.midY);
      pinch = next;
      moved = 20;
      stopAuto();
      return;
    }
    if (fingers.size !== 1) return;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 4) return;
    if (finger.mode === "pan" || event.shiftKey) panBy(dx, dy);
    else rotateBy(dx, dy);
    stopAuto();
  });
  viewport.addEventListener("click", (event) => {
    if (moved > 8) return;
    const hit = project(event, robots);
    markHotPlate(hit);
    if (!hit) {
      ring.visible = false;
      ui.close();
      return;
    }
    ui.open(sim.getView(hit));
  });
  viewport.addEventListener("wheel", (event) => {
    event.preventDefault();
    zoomTo = clamp(zoomTo * (event.deltaY > 0 ? 1.08 : 0.92), MIN_ZOOM, MAX_ZOOM);
    stopAuto();
  }, { passive: false });
  window.addEventListener("resize", () => {
    document.body.classList.toggle("is-narrow", window.matchMedia("(max-width: 820px)").matches);
    resize();
  });

  function project(event, robotMap) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects([...robotMap.values()].map((robot) => robot.root), true);
    return hits.find((item) => item.object.userData.botId)?.object.userData.botId || null;
  }
}

function resize() {
  const width = viewport.clientWidth || window.innerWidth;
  const height = viewport.clientHeight || window.innerHeight;
  renderer.setPixelRatio(pixelCap());
  renderer.setSize(width, height);
  labels.setSize(width, height);
  stage.resize(width, height);
  applyFrustum();
  placeCamera();
}

function applyFrustum() {
  const width = viewport.clientWidth || window.innerWidth;
  const height = viewport.clientHeight || window.innerHeight;
  camera.aspect = width / Math.max(1, height);
  camera.updateProjectionMatrix();
}

function gesture(fingers) {
  const [a, b] = [...fingers.values()];
  return {
    dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2,
  };
}

function rotateBy(dx, dy) {
  azimuthTo -= dx * 0.0055;
  elevationTo = clamp(elevationTo - dy * 0.0042, MIN_ELEVATION, MAX_ELEVATION);
}

function panBy(dx, dy) {
  const distance = Math.max(0.5, camera.position.distanceTo(look));
  const worldH = 2 * Math.tan((camera.fov * Math.PI) / 360) * distance;
  const scale = (worldH / Math.max(1, viewport.clientHeight)) * 0.9;
  const rightX = Math.sin(azimuth);
  const rightZ = -Math.cos(azimuth);
  const forwardX = -Math.cos(azimuth);
  const forwardZ = -Math.sin(azimuth);
  lookTo.x -= (dx * rightX + dy * forwardX) * scale;
  lookTo.z -= (dx * rightZ + dy * forwardZ) * scale;
  clampLook(lookTo);
}

function clampLook(target) {
  target.x = clamp(target.x, 1.2, 20.2);
  target.z = clamp(target.z, 1.1, 14.4);
  target.y = clamp(target.y, 0, 1.1);
}

function resetView() {
  azimuthTo = HOME_AZIMUTH;
  elevationTo = HOME_ELEVATION;
  zoomTo = 1;
  lookTo.copy(HOME_LOOK);
}

function stopAuto() {
  if (!autoSpin) return;
  autoSpin = false;
  const button = document.querySelector("#view-spin");
  button?.classList.remove("is-on");
  button?.setAttribute("aria-pressed", "false");
}

function bindViewButtons() {
  document.querySelector("#view-reset")?.addEventListener("click", resetView);
  const spin = document.querySelector("#view-spin");
  spin?.addEventListener("click", () => {
    autoSpin = !autoSpin;
    spin.classList.toggle("is-on", autoSpin);
    spin.setAttribute("aria-pressed", autoSpin ? "true" : "false");
  });
}

function markHotPlate(botId) {
  for (const plate of document.querySelectorAll(".plate")) {
    plate.classList.toggle("is-hot", Boolean(botId) && plate.dataset.bot === botId);
  }
}

function resolveLabels() {
  const nodes = [...document.querySelectorAll(".labels .bubble, .labels .plate, .labels .doorplate, .labels .roomsign")]
    .filter((el) => !el.hidden && el.getClientRects().length);
  const rank = (el) => (el.classList.contains("bubble") ? 0 : el.classList.contains("plate") ? 1 : 2);
  nodes.sort((a, b) => rank(a) - rank(b));
  const placed = [];
  for (const el of nodes) {
    const base = el.style.transform.replace(/ translate\(0px, [-\d.]+px\)$/, "");
    let shift = 0;
    let rect = el.getBoundingClientRect();
    let guard = 0;
    while (guard < 7 && placed.some((other) => overlap(rect, other))) {
      guard += 1;
      shift -= 16;
      el.style.transform = `${base} translate(0px, ${shift}px)`;
      rect = el.getBoundingClientRect();
    }
    if (guard === 0) el.style.transform = base;
    placed.push(rect);
  }
}

function overlap(a, b) {
  return a.left < b.right + 4 && a.right > b.left - 4 && a.top < b.bottom + 4 && a.bottom > b.top - 4;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function placeCamera() {
  const distance = ORBIT_RADIUS * zoom;
  const horizontal = Math.cos(elevation) * distance;
  const height = Math.max(0.45, Math.sin(elevation) * distance);
  camera.position.set(
    look.x + Math.cos(azimuth) * horizontal,
    height,
    look.z + Math.sin(azimuth) * horizontal,
  );
  camera.up.set(0, 1, 0);
  camera.lookAt(look);
}

async function loadBots(relay) {
  const urls = relay ? ["bots.json", "/config/bots.json"] : ["/config/bots.json", "bots.json"];
  for (const url of urls) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (response.ok) return response.json();
    } catch {
      /* prueba la siguiente ruta */
    }
  }
  throw new Error("bots");
}

function validate(bots) {
  if (!Array.isArray(bots) || !bots.length) throw new Error("Lista de bots vacía");
  const ids = new Set(bots.map((bot) => bot.id));
  for (const bot of bots) {
    if (!bot.appearance) throw new Error(`${bot.id} no tiene appearance`);
    if (bot.parent && !ids.has(bot.parent)) throw new Error(`${bot.id} reporta a un padre que no existe`);
    if (!GAMES.includes(bot.game)) throw new Error(`${bot.id} tiene un juego desconocido`);
    if (!BODY_SHAPES.includes(bot.appearance.body?.shape)) throw new Error(`${bot.id}: cuerpo desconocido`);
    if (!HEAD_SHAPES.includes(bot.appearance.head?.shape)) throw new Error(`${bot.id}: cabeza desconocida`);
    if (!EYE_STYLES.includes(bot.appearance.eyes?.style)) throw new Error(`${bot.id}: ojos desconocidos`);
    if (bot.appearance.emblem && !EMBLEM_TYPES.includes(bot.appearance.emblem.type)) {
      throw new Error(`${bot.id}: emblema desconocido`);
    }
    for (const accessory of bot.appearance.accessories || []) {
      if (!ACCESSORY_TYPES.includes(accessory.type)) throw new Error(`${bot.id}: accesorio ${accessory.type}`);
    }
  }
}
