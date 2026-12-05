import * as THREE from "three";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { ACCESSORY_TYPES, BODY_SHAPES, EMBLEM_TYPES, EYE_STYLES, GAMES, HEAD_SHAPES } from "./appearance.js";
import { BOUNDS } from "./layout.js";
import { createNav } from "./nav.js";
import { createRobot } from "./robots.js";
import { createRoom } from "./room.js";
import { foldHistory, relayCredentials } from "./envelope.js";
import { startNtfyRelay } from "./ntfy-live.js";
import { createSim } from "./sim.js";
import { createUI } from "./ui.js";

const viewport = document.querySelector("#viewport");
const scene = new THREE.Scene();
scene.background = new THREE.Color("#c5d3df");

const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 90);
const look = new THREE.Vector3(10.9, 0.2, 7.35);
let zoom = 1;
let orbit = Math.PI / 4;
const orbitDistance = 18.67;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(pixelCap());
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.domElement.id = "stage";
viewport.appendChild(renderer.domElement);

const labels = new CSS2DRenderer();
labels.domElement.className = "labels";
viewport.appendChild(labels.domElement);

const hemi = new THREE.HemisphereLight(0xfff6ea, 0x8d7562, 0.82);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff3e4, 1.5);
sun.position.set(16, 26, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(window.innerWidth < 800 ? 1024 : 2048, window.innerWidth < 800 ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 50 });
sun.shadow.bias = -0.00035;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xd5e2f2, 0.42);
fill.position.set(-10, 12, -6);
scene.add(fill);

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
  const room = createRoom(scene, bots);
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
    };
  }
  bindPointer(robots, sim);
  const clock = new THREE.Clock();
  const frame = () => {
    const dt = Math.min(0.05, clock.getDelta());
    sim.update(dt, clock.elapsedTime);
    const selected = ui.currentId();
    if (selected && sim.actors.has(selected)) {
      const actor = sim.actors.get(selected);
      ring.visible = true;
      ring.position.x = actor.x;
      ring.position.z = actor.z;
      ring.scale.setScalar(robots.get(selected).scale);
    } else ring.visible = false;
    renderer.render(scene, camera);
    labels.render(scene, camera);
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
  let lastX = 0;
  let lastY = 0;

  viewport.addEventListener("pointerdown", (event) => {
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    viewport.setPointerCapture(event.pointerId);
    if (fingers.size === 1) {
      moved = 0;
      lastX = event.clientX;
      lastY = event.clientY;
      pinch = null;
    } else if (fingers.size === 2) {
      pinch = gesture(fingers);
      moved = 20;
    }
  });
  const release = (event) => {
    fingers.delete(event.pointerId);
    pinch = fingers.size >= 2 ? gesture(fingers) : null;
    if (fingers.size === 1) {
      const only = [...fingers.values()][0];
      lastX = only.x;
      lastY = only.y;
      moved = 20;
    }
  };
  viewport.addEventListener("pointerup", release);
  viewport.addEventListener("pointercancel", release);
  viewport.addEventListener("pointermove", (event) => {
    const hit = project(event, robots);
    viewport.classList.toggle("pointing", Boolean(hit));
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size >= 2 && pinch) {
      const next = gesture(fingers);
      if (pinch.dist > 0) zoom = clamp(zoom * (pinch.dist / next.dist), 0.55, 2.2);
      orbit += wrapAngle(next.angle - pinch.angle);
      pinch = next;
      moved = 20;
      resize();
      return;
    }
    if (fingers.size !== 1) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    moved += Math.abs(dx) + Math.abs(dy);
    lastX = event.clientX;
    lastY = event.clientY;
    if (moved < 3) return;
    const scale = (camera.top - camera.bottom) / viewport.clientHeight;
    const rightX = Math.cos(orbit);
    const rightZ = Math.sin(orbit);
    look.x -= (dx * rightZ + dy * rightX) * scale * 0.85;
    look.z -= (-dx * rightX + dy * rightZ) * scale * 0.85;
    placeCamera();
  });
  viewport.addEventListener("click", (event) => {
    if (moved > 6) return;
    const hit = project(event, robots);
    if (!hit) {
      ring.visible = false;
      ui.close();
      return;
    }
    ui.open(sim.getView(hit));
  });
  viewport.addEventListener("wheel", (event) => {
    event.preventDefault();
    zoom = clamp(zoom * (event.deltaY > 0 ? 1.07 : 0.93), 0.55, 2.2);
    resize();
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
  const aspect = width / Math.max(1, height);
  const halfH = 7.45 * zoom;
  camera.left = -halfH * aspect;
  camera.right = halfH * aspect;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelCap());
  renderer.setSize(width, height);
  labels.setSize(width, height);
  placeCamera();
}

function gesture(fingers) {
  const [a, b] = [...fingers.values()];
  return {
    dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

function wrapAngle(angle) {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function placeCamera() {
  camera.position.set(
    look.x + Math.cos(orbit) * orbitDistance,
    12.4,
    look.z + Math.sin(orbit) * orbitDistance,
  );
  camera.lookAt(look);
}

function pixelCap() {
  const narrow = Math.min(window.innerWidth, window.innerHeight) < 500;
  return Math.min(window.devicePixelRatio || 1, narrow ? 1.25 : 1.5);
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
