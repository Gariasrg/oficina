import { DOOR, SOFA_SPOTS, TABLES, WATCH_SPOTS, tableById } from "./layout.js";
import { seatPoints } from "./room.js";
import { activityPhrase, assignSeats } from "./seating.js";
import { setBubble, updateRobot } from "./robots.js";

const DEMO_WORKING = ["daniel", "consultoria", "doctor"];

const TASKS = {
  daniel: [
    "Cerrando el orden del día",
    "Coordinando la agenda de Gabriel",
    "Revisando las prioridades de la semana",
    "Preparando el seguimiento con el equipo",
  ],
  builder: [
    "Montando la pantalla de reservas",
    "Arreglando el formulario de contacto",
    "Revisando el build de la web",
    "Añadiendo la vista móvil",
  ],
  gas: [
    "Cuadrando los gastos del mes",
    "Organizando la cita médica",
    "Archivando un documento",
    "Revisando el presupuesto personal",
  ],
  creador: [
    "Montando el vídeo corporativo",
    "Ajustando el corte del anuncio",
    "Exportando la pieza de 15 segundos",
    "Preparando el storyboard",
  ],
  wownow: [
    "Analizando el pulso de bienestar",
    "Revisando la encuesta del equipo",
    "Preparando el informe de WowNow",
    "Detectando señales de carga de trabajo",
  ],
  consultoria: [
    "Redactando la propuesta de IA",
    "Revisando el caso de uso",
    "Preparando el taller con el cliente",
    "Comparando enfoques de automatización",
  ],
  maite: [
    "Actualizando el estado del proyecto",
    "Completando la checklist semanal",
    "Preparando el informe para Consultoría IA",
    "Ordenando las notas de Maite Bermejo",
  ],
  aero: [
    "Resumiendo el parte para el consejero",
    "Revisando el plan de vuelo",
    "Preparando la nota sobre drones",
    "Contrastando la normativa aérea",
  ],
  doctor: [
    "Bocetando un bot nuevo",
    "Ajustando el carácter de un asistente",
    "Revisando el diseño de un robot",
    "Probando una personalidad nueva",
  ],
};

export function createSim({ bots, robots, room, nav, demo, relay = false }) {
  const botsById = new Map(bots.map((bot) => [bot.id, bot]));
  const actors = new Map();
  let server = {};
  let previousSeats = [];
  let onChange = () => {};
  let onToast = () => {};
  const doorX = DOOR.x;
  const doorZ = (DOOR.z0 + DOOR.z1) / 2;

  for (const bot of bots) {
    const seat = room.desks.get(bot.id).seat;
    actors.set(bot.id, {
      id: bot.id,
      x: seat.x,
      z: seat.z,
      yaw: seat.yaw,
      yawTarget: seat.yaw,
      sit: 1,
      path: [],
      activity: "stand",
      goalActivity: "stand",
      goalYaw: seat.yaw,
      goalKey: "",
      tableId: null,
      view: null,
    });
  }

  async function refresh(snap) {
    try {
      const response = await fetch("/api/state", { cache: "no-store" });
      if (!response.ok) throw new Error("estado");
      const data = await response.json();
      if (demo) {
        if (snap) server = seedDemo(data);
        layout(snap);
        onChange();
      } else {
        ingest(data, snap);
      }
    } catch {
      onToast("No se pudo leer el estado. Lo reintento en unos segundos.");
    }
  }

  function ingest(data, snap) {
    if (demo || !data || typeof data !== "object") return;
    server = data;
    layout(snap);
    onChange();
  }

  function seedDemo(data) {
    const next = { ...data };
    for (const bot of bots) {
      const working = DEMO_WORKING.includes(bot.id);
      next[bot.id] = {
        status: working ? "working" : "idle",
        task: working ? pickTask(bot.id) : "",
        source: working ? "tarea" : "rutina",
        updatedAt: new Date().toISOString(),
      };
    }
    return next;
  }

  function flipDemo() {
    const count = Math.random() < 0.35 ? 2 : 1;
    const pool = [...bots].sort(() => Math.random() - 0.5).slice(0, count);
    for (const bot of pool) {
      const current = stateOf(bot.id);
      const working = current.status !== "working";
      server[bot.id] = {
        status: working ? "working" : "idle",
        task: working ? pickTask(bot.id) : "",
        source: working ? (Math.random() < 0.5 ? "tarea" : "rutina") : "rutina",
        updatedAt: new Date().toISOString(),
      };
    }
    layout(false);
    onChange();
  }

  function layout(snap) {
    const idleBots = bots
      .filter((bot) => stateOf(bot.id).status !== "working")
      .map((bot) => ({ id: bot.id, game: bot.game || "ajedrez" }));
    const assigned = assignSeats(idleBots, TABLES, previousSeats);
    previousSeats = assigned.seated.map((seat) => ({ ...seat }));
    const seatedById = new Map(assigned.seated.map((seat) => [seat.id, seat]));
    const gamesRunning = assigned.seated.length > 0;
    let watchIndex = 0;
    let sofaIndex = 0;

    for (const bot of bots) {
      const record = stateOf(bot.id);
      const actor = actors.get(bot.id);
      const robot = robots.get(bot.id);
      let dest;
      let activity;
      let tableId = null;
      let assignment;

      if (record.status === "working") {
        const desk = room.desks.get(bot.id);
        dest = desk.seat;
        activity = "type";
        assignment = { role: "work", area: desk.area };
      } else if (seatedById.has(bot.id)) {
        const seat = seatedById.get(bot.id);
        const table = tableById(seat.tableId);
        const spot = seatPoints(table)[seat.seatIndex];
        dest = spot;
        activity = "play";
        tableId = seat.tableId;
        const withIds = assigned.seated.filter((other) => other.tableId === seat.tableId && other.id !== bot.id).map((other) => other.id);
        assignment = { role: "play", game: table.game, withIds, tableId: seat.tableId };
      } else if (gamesRunning && watchIndex < WATCH_SPOTS.length) {
        const spot = WATCH_SPOTS[watchIndex];
        watchIndex += 1;
        const focus = tableById(spot.focus);
        dest = { ...spot, yaw: Math.atan2(focus.x - spot.x, focus.z - spot.z) };
        activity = "watch";
        assignment = { role: "watch", game: focus.game };
      } else {
        const spot = SOFA_SPOTS[sofaIndex % SOFA_SPOTS.length];
        sofaIndex += 1;
        dest = { ...spot, yaw: Math.PI };
        activity = "sofa";
        assignment = { role: "sofa" };
      }

      const goalKey = `${activity}:${dest.x.toFixed(2)}:${dest.z.toFixed(2)}`;
      actor.tableId = tableId;
      actor.view = {
        id: bot.id,
        name: bot.name,
        role: bot.role,
        status: record.status === "working" ? "working" : "idle",
        task: record.task || "",
        source: record.source || "rutina",
        updatedAt: record.updatedAt || "",
        description: bot.appearance?.description || "",
        parentName: bot.parent ? botsById.get(bot.parent)?.name || bot.parent : "",
        now: activityPhrase(
          actor.path?.length && !snap ? { ...assignment, role: record.status === "working" ? "walk-desk" : "walk-play", area: assignment.area } : assignment,
          botsById,
        ),
        assignment,
      };
      setBubble(robot, record.status === "working" ? record.task || "Trabajando" : "");

      if (snap || actor.goalKey !== goalKey) {
        actor.goalKey = goalKey;
        actor.goalActivity = activity;
        actor.goalYaw = dest.yaw;
        if (snap) {
          actor.x = dest.x;
          actor.z = dest.z;
          actor.yaw = dest.yaw;
          actor.yawTarget = dest.yaw;
          actor.sit = 1;
          actor.path = [];
          actor.activity = activity;
          robot.root.position.set(dest.x, 0, dest.z);
          robot.yaw.rotation.y = dest.yaw;
        } else {
          const goal = nav.nearestOpen(dest.x, dest.z);
          actor.path = nav.findPath(actor.x, actor.z, goal.x, goal.z);
          actor.path[actor.path.length - 1] = { x: dest.x, z: dest.z };
          actor.activity = "walk";
          actor.view.now = activityPhrase(
            { role: record.status === "working" ? "walk-desk" : activity === "sofa" ? "walk-sofa" : "walk-play", area: assignment.area },
            botsById,
          );
        }
      }
    }

    const working = new Set(bots.filter((bot) => stateOf(bot.id).status === "working").map((bot) => bot.id));
    room.setWorking(working);
  }

  function update(dt, elapsed) {
    let nearDoor = false;
    const activeTables = new Set();
    for (const actor of actors.values()) {
      const robot = robots.get(actor.id);
      if (actor.path.length && actor.sit > 0.05) {
        actor.sit = Math.max(0, actor.sit - dt * 2.5);
      } else if (actor.path.length) {
        const next = actor.path[0];
        const dx = next.x - actor.x;
        const dz = next.z - actor.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.08) actor.path.shift();
        else {
          const step = Math.min(dist, dt * 1.85);
          actor.x += (dx / dist) * step;
          actor.z += (dz / dist) * step;
          actor.yawTarget = Math.atan2(dx, dz);
        }
        actor.activity = "walk";
        if (!actor.path.length) {
          actor.activity = actor.goalActivity;
          actor.yawTarget = actor.goalYaw;
          if (actor.view) actor.view.now = activityPhrase(actor.view.assignment, botsById);
          onChange();
        }
      } else {
        actor.activity = actor.goalActivity;
        actor.sit = Math.min(1, actor.sit + dt * 2.5);
        actor.yawTarget = actor.goalYaw;
        if (actor.activity === "play" && actor.tableId) activeTables.add(actor.tableId);
      }

      let turn = actor.yawTarget - actor.yaw;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      actor.yaw += turn * Math.min(1, dt * 8);
      robot.root.position.set(actor.x, 0, actor.z);
      robot.yaw.rotation.y = actor.yaw;
      updateRobot(robot, dt, elapsed, { activity: actor.activity, sit: actor.sit });
      if (Math.hypot(actor.x - doorX, actor.z - doorZ) < 1.65) nearDoor = true;
    }
    room.setDoorOpen(nearDoor);
    room.update(dt, elapsed, activeTables);
  }

  function stateOf(id) {
    return server[id] || { status: "idle", task: "", source: "rutina", updatedAt: "" };
  }

  function pickTask(id) {
    const list = TASKS[id] || ["Trabajando en una tarea"];
    return list[Math.floor(Math.random() * list.length)];
  }

  let demoTimer = 0;
  function loadState(data, snap) {
    ingest(data, snap);
  }

  function start() {
    if (relay) {
      const idle = {};
      for (const bot of bots) {
        idle[bot.id] = { status: "idle", task: "", source: "rutina", updatedAt: "" };
      }
      ingest(idle, true);
      return;
    }
    refresh(true).finally(() => {
      if (demo || typeof EventSource === "undefined") return;
      const source = new EventSource("/api/events");
      source.onmessage = (message) => {
        try {
          ingest(JSON.parse(message.data), false);
        } catch {
          /* el sondeo cada 5 s cubre el hueco */
        }
      };
    });
    setInterval(() => refresh(false), 5000);
    if (demo) {
      const loop = () => {
        demoTimer = window.setTimeout(() => {
          flipDemo();
          loop();
        }, 11000 + Math.random() * 5000);
      };
      demoTimer = window.setTimeout(loop, 14000);
    }
  }

  return {
    start,
    update,
    demo,
    relay,
    loadState,
    actors,
    getView: (id) => actors.get(id)?.view || null,
    setOnChange: (fn) => {
      onChange = fn;
    },
    setOnToast: (fn) => {
      onToast = fn;
    },
  };
}
