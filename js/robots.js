import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { assertNever } from "./appearance.js";
import { emblemTexture } from "./emblems.js";
import { basic, box, cone, cyl, glow, mat, paintTexture, rbox, sph } from "./materials.js";

const TAU = Math.PI * 2;

export function createRobot(bot, parentBot) {
  const app = bot.appearance || {};
  const presence = 1.62;
  const scale = (bot.parent ? 0.7 : 1) * presence;
  const spec = bodySpec(app.body?.shape || "boxy");
  if (app.body?.compact) {
    spec.bodyH *= 0.9;
    spec.leg *= 0.94;
    spec.bodyW *= 1.06;
  }
  const colors = {
    body: app.body?.color || "#888888",
    accent: app.body?.accent || "#DDDDDD",
    detail: app.body?.detail || app.body?.accent || "#DDDDDD",
  };

  const root = new THREE.Group();
  root.name = bot.id;
  root.scale.setScalar(scale);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.4, 20),
    new THREE.MeshBasicMaterial({ color: "#1a120e", transparent: true, opacity: 0.46, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);
  const yaw = new THREE.Group();
  const bob = new THREE.Group();
  root.add(yaw);
  yaw.add(bob);

  const hips = new THREE.Group();
  hips.position.y = spec.leg;
  bob.add(hips);

  const legs = {
    L: makeLeg(spec, colors, 1),
    R: makeLeg(spec, colors, -1),
  };
  hips.add(legs.L.pivot, legs.R.pivot);

  const torso = new THREE.Group();
  torso.position.y = spec.bodyH / 2;
  hips.add(torso);
  const body = makeBody(spec, colors);
  torso.add(body);

  const neck = mesh(cyl(0.055, 0.07, spec.neck + 0.03, 8), mat(colors.accent, { metalness: 0.45, roughness: 0.4, flat: false }), false);
  neck.position.y = spec.bodyH / 2 + spec.neck * 0.2;
  torso.add(neck);

  const head = makeHead(app);
  head.group.position.y = spec.bodyH / 2 + spec.neck + head.seat;
  torso.add(head.group);

  const arms = {
    L: makeArm(spec, colors, 1),
    R: makeArm(spec, colors, -1),
  };
  arms.L.pivot.position.set(spec.bodyW * 0.56, spec.bodyH * 0.38, 0);
  arms.R.pivot.position.set(-spec.bodyW * 0.56, spec.bodyH * 0.38, 0);
  torso.add(arms.L.pivot, arms.R.pivot);
  addJoints(torso, spec, colors);

  const robot = {
    id: bot.id,
    name: bot.name,
    root,
    yaw,
    bob,
    hips,
    torso,
    legs,
    arms,
    head,
    spec,
    scale,
    height: (spec.leg + spec.bodyH + spec.neck + head.radius * 1.7) * scale,
    spinners: [],
    blinkables: head.blinkables || [],
    pulses: head.pulses || [],
    sparks: head.sparks || [],
    coil: head.coil || null,
    drone: null,
    megaphone: null,
    holdHand: null,
    phase: hash(bot.id),
    blink: 0,
    bubbleEl: null,
  };

  const ctx = { app, spec, colors, torso, head, arms, robot };
  for (const accessory of app.accessories || []) addAccessory(ctx, accessory);
  if (app.emblem) addEmblem(torso, spec, app.emblem);
  if (bot.parent) addCap(head, parentBot?.appearance?.cap, parentBot?.appearance);

  const bubbleEl = document.createElement("div");
  bubbleEl.className = "bubble";
  bubbleEl.hidden = true;
  const bubble = new CSS2DObject(bubbleEl);
  bubble.position.set(0, head.radius + 0.28, 0);
  head.group.add(bubble);
  robot.bubbleEl = bubbleEl;

  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.botId = bot.id;
  });
  root.userData.botId = bot.id;
  return robot;
}

export function setBubble(robot, text) {
  const clean = (text || "").trim();
  robot.bubbleEl.hidden = clean.length === 0;
  robot.bubbleEl.textContent = clean;
}

export function updateRobot(robot, dt, t, pose) {
  const { legs, arms, hips, torso, bob, spec, head } = robot;
  const walk = pose.activity === "walk" ? 1 : 0;
  const sit = pose.sit ?? 0;
  const phase = t * (7.2 / robot.scale) + robot.phase;

  const breath = Math.sin(t * 1.55 + robot.phase);
  bob.position.y = walk ? Math.abs(Math.sin(phase)) * 0.05 : breath * 0.016;
  torso.rotation.x = walk * 0.08 + (pose.activity === "type" ? 0.2 : sit * 0.08) + breath * 0.015 * (1 - walk);
  torso.rotation.z = walk * Math.sin(phase) * 0.045 + breath * 0.012 * (1 - walk);
  hips.rotation.y = walk * Math.sin(phase) * 0.05;

  const sitHip = Math.min(spec.leg * 0.78, 0.6 / robot.scale);
  hips.position.y = spec.leg + (sitHip - spec.leg) * sit;
  const swing = Math.sin(phase);
  legs.L.pivot.rotation.x = -1.25 * sit + swing * 0.62 * walk;
  legs.R.pivot.rotation.x = -1.25 * sit - swing * 0.62 * walk;
  legs.L.knee.rotation.x = 1.2 * sit + Math.max(0, -swing) * 0.7 * walk;
  legs.R.knee.rotation.x = 1.2 * sit + Math.max(0, swing) * 0.7 * walk;
  legs.L.foot.rotation.x = -(legs.L.pivot.rotation.x + legs.L.knee.rotation.x);
  legs.R.foot.rotation.x = -(legs.R.pivot.rotation.x + legs.R.knee.rotation.x);

  poseArms(robot, pose, t, swing, walk);

  const look = pose.activity === "watch" ? 0.4 : pose.activity === "play" ? 0.15 : 0.05;
  head.group.rotation.y = Math.sin(t * 0.65 + robot.phase) * look;
  head.group.rotation.x = pose.activity === "type" ? 0.28 : pose.activity === "play" ? 0.12 : 0;

  for (const spinner of robot.spinners) spinner.obj.rotation[spinner.axis] += dt * spinner.speed;
  if (robot.drone) robot.drone.position.y = robot.drone.userData.baseY + Math.sin(t * 3.2 + robot.phase) * 0.03;
  if (robot.megaphone) robot.megaphone.rotation.z = Math.sin(t * 2.4 + robot.phase) * (walk ? 0.22 : 0.05);
  if (robot.coil) robot.coil.rotation.y += dt * 1.8;
  for (const spark of robot.sparks) {
    spark.visible = Math.sin(t * 22 + spark.position.x * 50 + spark.position.y * 30) > 0.35;
  }
  for (const pulse of robot.pulses) {
    const matPulse = pulse.material;
    if (matPulse) matPulse.opacity = 0.75 + Math.sin(t * 3 + robot.phase) * 0.25;
  }

  robot.blink -= dt;
  if (robot.blink <= 0 && robot.blinkables.length && Math.random() < dt * 0.35) robot.blink = 0.14;
  const closed = robot.blink > 0 ? 0.12 : 1;
  for (const eye of robot.blinkables) {
    eye.scale.y = (eye.userData.baseScaleY || 1) * closed;
  }
}

function poseArms(robot, pose, t, swing, walk) {
  const { arms } = robot;
  switch (pose.activity) {
    case "type": {
      const tap = Math.sin(t * 13 + robot.phase) * 0.12;
      setArm(arms.R, -1.2, 0.12, -0.65 - tap);
      if (robot.holdHand === "L") setArm(arms.L, -0.7, 0.28, -0.35);
      else setArm(arms.L, -1.2, 0.12, -0.65 + tap);
      break;
    }
    case "play": {
      const reach = Math.max(0, Math.sin(t * 1.5 + robot.phase));
      setArm(arms.R, -0.7 - reach * 0.6, 0.12, -0.45);
      setArm(arms.L, -0.4, 0.22, -0.25);
      break;
    }
    case "watch":
    case "sofa":
      setArm(arms.L, -0.28, 0.16, -0.2);
      setArm(arms.R, -0.28, 0.16, -0.2);
      break;
    case "walk":
    case "stand": {
      const idle = walk ? 0 : Math.sin(t * 1.3 + robot.phase) * 0.05;
      const hold = robot.holdHand === "L";
      setArm(arms.L, 0.16 + idle + (hold ? -0.35 : swing * 0.85 * walk), 0.18, hold ? -0.55 : -0.22 - Math.max(0, swing) * 0.45 * walk);
      setArm(arms.R, 0.16 - idle - swing * 0.85 * walk, 0.18, -0.22 - Math.max(0, -swing) * 0.45 * walk);
      break;
    }
    default: {
      const unknown = pose.activity;
      assertNever(unknown, "Actividad");
    }
  }
}

function setArm(arm, x, outward, elbowX) {
  arm.pivot.rotation.x = x;
  arm.pivot.rotation.z = outward * arm.out;
  arm.elbow.rotation.x = elbowX;
}

function bodySpec(shape) {
  switch (shape) {
    case "slender":
      return { kind: "box", leg: 0.72, bodyH: 0.74, bodyW: 0.34, bodyD: 0.22, arm: 0.36, neck: 0.055 };
    case "safe":
      return { kind: "box", leg: 0.58, bodyH: 0.5, bodyW: 0.56, bodyD: 0.4, arm: 0.28, neck: 0.04 };
    case "sturdy":
      return { kind: "box", leg: 0.6, bodyH: 0.5, bodyW: 0.48, bodyD: 0.32, arm: 0.3, neck: 0.045 };
    case "athletic":
      return { kind: "box", leg: 0.7, bodyH: 0.66, bodyW: 0.32, bodyD: 0.2, arm: 0.36, neck: 0.05 };
    case "rounded":
      return { kind: "sphere", leg: 0.58, bodyH: 0.5, bodyW: 0.5, bodyD: 0.42, arm: 0.28, neck: 0.035 };
    case "aerodynamic":
      return { kind: "taper", leg: 0.68, bodyH: 0.72, bodyW: 0.3, bodyD: 0.24, arm: 0.34, neck: 0.04 };
    case "boxy":
      return { kind: "box", leg: 0.6, bodyH: 0.54, bodyW: 0.5, bodyD: 0.34, arm: 0.31, neck: 0.04 };
    case "barrel":
      return { kind: "barrel", leg: 0.56, bodyH: 0.64, bodyW: 0.58, bodyD: 0.56, arm: 0.28, neck: 0.03 };
    default:
      assertNever(shape, "Cuerpo");
  }
}

function makeBody(spec, colors) {
  const group = new THREE.Group();
  const shell = mat(colors.body, { metalness: 0.82, roughness: 0.28 });
  const dark = mat("#12151a", { metalness: 0.7, roughness: 0.4 });
  const trim = mat(colors.accent, { metalness: 0.88, roughness: 0.2 });
  const edge = mat(colors.detail, { metalness: 0.75, roughness: 0.3 });
  if (spec.kind === "sphere") {
    const core = mesh(sph(0.5, 28, 20), shell, true);
    core.scale.set(spec.bodyW, spec.bodyH, spec.bodyD);
    group.add(core);
  } else if (spec.kind === "taper") {
    group.add(mesh(cyl(spec.bodyW * 0.48, spec.bodyW * 0.28, spec.bodyH, 20), shell, true));
  } else if (spec.kind === "barrel") {
    group.add(mesh(cyl(spec.bodyW / 2, spec.bodyW / 2, spec.bodyH, 24), shell, true));
    for (const y of [-0.28, 0, 0.28]) {
      const band = mesh(cyl(spec.bodyW / 2 + 0.012, spec.bodyW / 2 + 0.012, 0.035, 24), trim, false);
      band.position.y = spec.bodyH * y;
      group.add(band);
    }
  } else {
    const chest = mesh(rbox(spec.bodyW, spec.bodyH * 0.58, spec.bodyD, 0.028, 3), shell, true);
    chest.position.y = spec.bodyH * 0.14;
    const gut = mesh(rbox(spec.bodyW * 0.84, spec.bodyH * 0.3, spec.bodyD * 0.9, 0.018, 2), dark, true);
    gut.position.y = -spec.bodyH * 0.3;
    group.add(chest, gut);
    if (spec.bodyW > 0.48 && spec.bodyH < 0.56) {
      const dial = mesh(cyl(0.07, 0.07, 0.02, 16), edge, false);
      dial.rotation.x = Math.PI / 2;
      dial.position.set(0.02, -0.04, spec.bodyD / 2 + 0.02);
      group.add(dial);
    }
  }
  const plate = mesh(rbox(spec.bodyW * 0.62, spec.bodyH * 0.34, 0.018, 0.006, 1), trim, false);
  plate.position.set(0, spec.bodyH * 0.08, spec.bodyD * 0.5 + 0.01);
  const seam = mesh(box(spec.bodyW * 0.7, 0.008, 0.012), dark, false);
  seam.position.set(0, -spec.bodyH * 0.08, spec.bodyD * 0.5 + 0.012);
  group.add(plate, seam);
  for (const side of [-1, 1]) {
    const panel = mesh(rbox(0.02, spec.bodyH * 0.55, spec.bodyD * 0.55, 0.004, 1), edge, false);
    panel.position.set(side * spec.bodyW * 0.48, 0.02, 0);
    group.add(panel);
    for (const y of [-0.12, 0.08]) {
      const bolt = mesh(cyl(0.01, 0.01, 0.012, 8), dark, false);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(side * spec.bodyW * 0.5, spec.bodyH * y, spec.bodyD * 0.2);
      group.add(bolt);
    }
  }
  const vent = mesh(box(spec.bodyW * 0.28, spec.bodyH * 0.16, 0.012), dark, false);
  vent.position.set(0, -spec.bodyH * 0.22, -spec.bodyD * 0.5 - 0.004);
  group.add(vent);
  return group;
}

function makeLeg(spec, colors, out) {
  const thighLen = spec.leg * 0.5;
  const shinLen = spec.leg * 0.5;
  const pivot = new THREE.Group();
  pivot.position.x = out * spec.bodyW * 0.22;
  const shell = mat(colors.body, { metalness: 0.8, roughness: 0.3 });
  const trim = mat(colors.accent, { metalness: 0.86, roughness: 0.22 });
  const dark = mat(colors.detail, { metalness: 0.7, roughness: 0.35 });
  const thigh = mesh(cyl(0.058, 0.05, thighLen, 16), shell, true);
  thigh.position.y = -thighLen / 2;
  const plate = mesh(box(0.03, thighLen * 0.7, 0.012), trim, false);
  plate.position.set(out * 0.04, -thighLen / 2, 0.045);
  const knee = new THREE.Group();
  knee.position.y = -thighLen;
  const ring = mesh(new THREE.TorusGeometry(0.045, 0.01, 8, 16), trim, false);
  ring.rotation.y = Math.PI / 2;
  const shin = mesh(cyl(0.048, 0.038, shinLen, 16), shell, true);
  shin.position.y = -shinLen / 2;
  const piston = mesh(cyl(0.01, 0.01, shinLen * 0.62, 8), dark, false);
  piston.position.set(out * 0.045, -shinLen * 0.45, 0.02);
  const foot = mesh(rbox(0.11, 0.05, 0.18, 0.012, 2), dark, true);
  foot.position.set(0, -shinLen + 0.02, 0.04);
  const sole = mesh(rbox(0.1, 0.016, 0.17, 0.004, 1), mat("#1a1c20", { roughness: 0.7, metalness: 0.2 }), false);
  sole.position.set(0, -shinLen - 0.01, 0.04);
  knee.add(ring, shin, piston, foot, sole);
  const cap = mesh(sph(0.046, 14, 10), trim, false);
  pivot.add(thigh, plate, knee, cap);
  return { pivot, knee, foot };
}

function makeArm(spec, colors, out) {
  const upper = spec.arm * 0.48;
  const fore = spec.arm * 0.46;
  const pivot = new THREE.Group();
  const shell = mat(colors.body, { metalness: 0.8, roughness: 0.3 });
  const trim = mat(colors.accent, { metalness: 0.86, roughness: 0.22 });
  const dark = mat(colors.detail, { metalness: 0.72, roughness: 0.34 });
  const upperMesh = mesh(cyl(0.048, 0.04, upper, 16), shell, true);
  upperMesh.position.y = -upper / 2;
  const elbow = new THREE.Group();
  elbow.position.y = -upper;
  const ring = mesh(new THREE.TorusGeometry(0.038, 0.008, 8, 14), trim, false);
  ring.rotation.y = Math.PI / 2;
  const foreMesh = mesh(cyl(0.038, 0.03, fore, 16), trim, true);
  foreMesh.position.y = -fore / 2;
  const piston = mesh(cyl(0.008, 0.008, fore * 0.55, 8), dark, false);
  piston.position.set(out * 0.03, -fore * 0.45, 0.015);
  const hand = new THREE.Group();
  hand.position.y = -fore;
  const palm = mesh(rbox(0.05, 0.04, 0.06, 0.01, 1), dark, false);
  for (const x of [-0.016, 0, 0.016]) {
    const finger = mesh(rbox(0.012, 0.028, 0.014, 0.003, 1), shell, false);
    finger.position.set(x, -0.03, 0.012);
    hand.add(finger);
  }
  hand.add(palm);
  elbow.add(ring, foreMesh, piston, hand);
  pivot.add(upperMesh, elbow);
  pivot.rotation.z = out * 0.18;
  return { pivot, elbow, hand, out, side: out };
}

function addJoints(torso, spec, colors) {
  for (const side of [-1, 1]) {
    const joint = mesh(sph(0.05, 8, 6), mat(colors.accent, { metalness: 0.55, roughness: 0.35, flat: false }), false);
    joint.position.set(side * spec.bodyW * 0.52, spec.bodyH * 0.36, 0);
    torso.add(joint);
  }
  const collar = mesh(cyl(spec.bodyW * 0.28, spec.bodyW * 0.28, 0.035, 10), mat(colors.detail, { metalness: 0.6, roughness: 0.35, flat: false }), false);
  collar.position.y = spec.bodyH * 0.46;
  torso.add(collar);
}

function makeHead(app) {
  const shape = app.head?.shape || "round";
  const color = app.head?.color || app.body?.color || "#999";
  const accent = app.head?.accent || app.body?.detail || "#DDD";
  const group = new THREE.Group();
  const head = {
    group,
    shape,
    eyeY: 0.03,
    eyeZ: 0.17,
    eyeSpread: 0.055,
    faceZ: 0.17,
    radius: 0.2,
    earX: 0.18,
    crownY: 0.18,
    seat: 0.02,
    lens: null,
    blinkables: [],
    pulses: [],
    sparks: [],
    coil: null,
  };

  switch (shape) {
    case "oval-screen": {
      const shell = mesh(sph(0.2, 28, 20), mat(color, { metalness: 0.78, roughness: 0.26 }), true);
      shell.scale.set(0.9, 1.26, 0.84);
      group.add(shell);
      const screen = mesh(sph(0.15, 20, 14), mat(app.head.screenColor || "#0C1524", { metalness: 0.15, roughness: 0.18, emissive: "#152033", emissiveIntensity: 0.7 }), false);
      screen.scale.set(0.78, 0.95, 0.4);
      screen.position.set(0, -0.005, 0.09);
      group.add(screen);
      addSmile(group, -0.02, 0.15, "#F2C14D");
      head.eyeY = 0.04;
      head.eyeZ = 0.155;
      head.radius = 0.24;
      head.crownY = 0.24;
      head.seat = 0.04;
      break;
    }
    case "round": {
      group.add(mesh(sph(0.2, 16, 12), mat(color, { metalness: 0.28, roughness: 0.46 }), true));
      const band = mesh(cyl(0.208, 0.208, 0.028, 16), mat(accent, { metalness: 0.7, roughness: 0.32, flat: false }), false);
      group.add(band);
      head.seat = 0.02;
      break;
    }
    case "square-screen": {
      group.add(mesh(rbox(0.36, 0.32, 0.28, 0.03, 3), mat(color, { metalness: 0.74, roughness: 0.3 }), true));
      const screen = mesh(box(0.26, 0.18, 0.012), mat(app.head.screenColor || "#141A20", { emissive: "#9fdfff", emissiveIntensity: 0.65, roughness: 0.2, metalness: 0.1 }), false);
      screen.position.set(0, 0.015, 0.15);
      group.add(screen);
      addSmile(group, -0.035, 0.168, "#7EE7F7");
      head.eyeY = 0.05;
      head.eyeZ = 0.168;
      head.faceZ = 0.17;
      head.crownY = 0.16;
      head.radius = 0.18;
      head.earX = 0.2;
      head.seat = 0;
      break;
    }
    case "camera": {
      group.add(mesh(box(0.44, 0.3, 0.3), mat(color, { roughness: 0.74, metalness: 0.12 }), true));
      const lensBody = mesh(cyl(0.12, 0.135, 0.16, 16), mat("#0E0E0E", { roughness: 0.45, metalness: 0.4, flat: false }), true);
      lensBody.rotation.x = Math.PI / 2;
      lensBody.position.z = 0.2;
      group.add(lensBody);
      const ring = mesh(new THREE.TorusGeometry(0.105, 0.016, 8, 22), mat(accent, { metalness: 0.45, roughness: 0.4, flat: false }), false);
      ring.position.z = 0.275;
      group.add(ring);
      const glass = mesh(new THREE.CircleGeometry(0.085, 22), basic(app.eyes?.color || "#FFB020"), false);
      glass.position.z = 0.29;
      group.add(glass);
      const pupil = mesh(new THREE.CircleGeometry(0.035, 16), basic("#2A1400"), false);
      pupil.position.z = 0.295;
      group.add(pupil);
      const tally = mesh(sph(0.02, 8, 6), basic(accent), false);
      tally.position.set(0.16, 0.12, 0.16);
      group.add(tally);
      const handle = mesh(box(0.18, 0.03, 0.03), mat("#111111", { roughness: 0.5 }), false);
      handle.position.y = 0.18;
      group.add(handle);
      const finder = mesh(box(0.09, 0.06, 0.09), mat("#111111", { roughness: 0.5 }), false);
      finder.position.set(-0.12, 0.15, -0.02);
      group.add(finder);
      head.lens = glass;
      head.pulses = [glass];
      head.eyeZ = 0.3;
      head.faceZ = 0.29;
      head.radius = 0.2;
      head.earX = 0.25;
      head.crownY = 0.2;
      head.seat = 0;
      break;
    }
    case "helmet": {
      const shell = mesh(sph(0.2, 16, 12), mat(color, { roughness: 0.42, metalness: 0.22 }), true);
      shell.scale.set(1.08, 0.98, 1.08);
      group.add(shell);
      const stripe = mesh(box(0.055, 0.24, 0.22), mat("#F7F4EF", { roughness: 0.4 }), false);
      stripe.position.set(0, 0.05, 0.02);
      group.add(stripe);
      for (const side of [-1, 1]) {
        const panel = mesh(box(0.1, 0.16, 0.04), mat(accent, { roughness: 0.4 }), false);
        panel.position.set(side * 0.12, 0.04, 0.14);
        panel.rotation.y = side * -0.45;
        group.add(panel);
      }
      head.eyeY = 0.0;
      head.eyeZ = 0.19;
      head.crownY = 0.18;
      head.radius = 0.21;
      head.earX = 0.2;
      break;
    }
    case "cloud": {
      const puffMat = mat(color, { roughness: 0.9, metalness: 0.02 });
      for (const [x, y, z, r] of [
        [0, 0.02, 0, 0.17],
        [-0.13, 0.03, 0.02, 0.12],
        [0.14, 0.04, 0.01, 0.125],
        [0, 0.11, -0.01, 0.11],
        [-0.04, -0.02, 0.08, 0.11],
        [0.06, 0.0, 0.09, 0.1],
      ]) {
        const puff = mesh(sph(r, 10, 8), puffMat, true);
        puff.position.set(x, y, z);
        group.add(puff);
      }
      head.eyeY = 0.03;
      head.eyeZ = 0.18;
      head.eyeSpread = 0.075;
      head.faceZ = 0.19;
      head.crownY = 0.2;
      head.radius = 0.22;
      head.earX = 0.2;
      head.seat = 0.02;
      break;
    }
    case "pilot-helmet": {
      const shell = mesh(sph(0.2, 16, 12), mat(color, { metalness: 0.38, roughness: 0.38 }), true);
      shell.scale.set(0.98, 1.2, 1.02);
      group.add(shell);
      const stripe = mesh(box(0.045, 0.28, 0.12), mat(accent, { roughness: 0.42 }), false);
      stripe.position.set(0, 0.08, 0.04);
      group.add(stripe);
      const visor = mesh(box(0.32, 0.09, 0.05), mat("#071018", { transparent: true, opacity: 0.78, roughness: 0.08, metalness: 0.25, flat: false, depthWrite: false }), false);
      visor.position.set(0, 0.0, 0.13);
      group.add(visor);
      head.eyeY = 0.0;
      head.eyeZ = 0.175;
      head.crownY = 0.22;
      head.radius = 0.22;
      head.earX = 0.19;
      head.faceZ = 0.18;
      head.seat = 0.03;
      break;
    }
    case "glass-dome": {
      const collar = mesh(cyl(0.11, 0.15, 0.07, 12), mat(accent, { metalness: 0.25, roughness: 0.45 }), true);
      collar.position.y = -0.02;
      group.add(collar);
      const dome = mesh(sph(0.19, 18, 14), mat("#F4FFFB", { transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0, flat: false, depthWrite: false }), false);
      dome.position.y = 0.12;
      group.add(dome);
      const coil = new THREE.Group();
      coil.position.y = 0.12;
      const coilMat = basic(app.head.brainColor || "#7AF0FF");
      for (let i = 0; i < 4; i += 1) {
        const turn = mesh(new THREE.TorusGeometry(0.075 - i * 0.008, 0.008, 6, 18), coilMat, false);
        turn.position.y = -0.04 + i * 0.038;
        turn.rotation.x = Math.PI / 2;
        coil.add(turn);
      }
      group.add(coil);
      head.coil = coil;
      for (let i = 0; i < 5; i += 1) {
        const spark = mesh(sph(0.012, 6, 4), basic("#FFFFFF"), false);
        spark.position.set((i - 2) * 0.028, 0.08 + (i % 3) * 0.035, 0.01 * (i - 2));
        group.add(spark);
        head.sparks.push(spark);
      }
      head.eyeY = 0.1;
      head.eyeZ = 0.2;
      head.crownY = 0.3;
      head.radius = 0.2;
      head.faceZ = 0.2;
      head.seat = 0.02;
      break;
    }
    default:
      assertNever(shape, "Cabeza");
  }

  addEyes(head, app.eyes);
  return head;
}

function addEyes(head, eyes) {
  if (!eyes) return;
  switch (eyes.style) {
    case "single-lens":
      return;
    case "led-oval": {
      const mood = eyes.mood || "kind";
      const sy = mood === "calm" ? 1.2 : 1.5;
      const s = mood === "kind" ? 1.12 : mood === "calm" ? 0.9 : 1;
      for (const sx of [-head.eyeSpread, head.eyeSpread]) addLed(head, sx, 0.03 * s, sy, eyes.color);
      break;
    }
    case "led-round":
      for (const sx of [-head.eyeSpread, head.eyeSpread]) addLed(head, sx, 0.028, 1, eyes.color);
      break;
    case "visor": {
      const bar = mesh(box(head.radius * 1.35, 0.026, 0.012), basic(eyes.color), false);
      bar.position.set(0, head.eyeY, head.eyeZ);
      bar.material.transparent = true;
      head.group.add(bar);
      head.pulses.push(bar);
      break;
    }
    case "oval-no-pupil": {
      for (const sx of [-0.074, 0.074]) {
        const eye = mesh(sph(0.058, 14, 10), mat("#FFFFFF", { emissive: "#FFFFFF", emissiveIntensity: 0.2, roughness: 0.18, flat: false }), false);
        eye.scale.set(0.78, 1.3, 0.38);
        eye.position.set(sx, head.eyeY, head.eyeZ);
        head.group.add(eye);
      }
      head.eyeSpread = 0.078;
      break;
    }
    case "uneven-lenses": {
      const sizes = eyes.sizes || [1.4, 0.72];
      const colors = [eyes.color || "#B8FFF0", eyes.secondaryColor || "#EFFFFA"];
      sizes.forEach((size, index) => {
        const sx = index === 0 ? -0.072 : 0.07;
        const y = head.eyeY + (index === 0 ? 0.02 : -0.02);
        const rim = mesh(new THREE.TorusGeometry(0.04 * size, 0.008, 8, 18), mat(index === 0 ? "#8FD9C8" : "#D5E4DE", { metalness: 0.7, roughness: 0.25, flat: false }), false);
        rim.position.set(sx, y, head.eyeZ);
        const lens = mesh(new THREE.CircleGeometry(0.034 * size, 18), basic(colors[index], { transparent: true, opacity: 0.92 }), false);
        lens.position.set(sx, y, head.eyeZ + 0.012);
        head.group.add(rim, lens);
      });
      break;
    }
    default:
      assertNever(eyes.style, "Ojos");
  }
}

function addLed(head, x, radius, scaleY, color) {
  const eye = mesh(sph(radius * 1.2, 14, 10), glow(color, 1.8), false);
  eye.scale.set(1, scaleY, 0.45);
  eye.position.set(x, head.eyeY, head.eyeZ);
  eye.userData.baseScaleY = scaleY;
  head.group.add(eye);
  head.blinkables.push(eye);
}

function addSmile(group, y, z, color) {
  const smile = mesh(new THREE.TorusGeometry(0.045, 0.006, 6, 14, Math.PI), basic(color), false);
  smile.rotation.z = Math.PI;
  smile.position.set(0, y, z);
  group.add(smile);
}

function addAccessory(ctx, accessory) {
  switch (accessory.type) {
    case "glasses":
      addGlasses(ctx, accessory);
      break;
    case "tie":
      addTie(ctx, accessory);
      break;
    case "headset":
      addHeadset(ctx, accessory);
      break;
    case "earphones":
      addEarphones(ctx, accessory);
      break;
    case "beret":
      addBeret(ctx, accessory);
      break;
    case "hardhat":
      addHardhat(ctx, accessory);
      break;
    case "headband":
      addHeadband(ctx, accessory);
      break;
    case "megaphone":
      addMegaphone(ctx, accessory);
      break;
    case "clapperboard":
      addClapper(ctx);
      break;
    case "tablet":
    case "folder":
    case "notebook":
      addUnderArm(ctx, accessory);
      break;
    case "pencil":
      addPencil(ctx, accessory);
      break;
    case "smartwatch":
      addWatch(ctx, accessory);
      break;
    case "toolbelt":
      addToolbelt(ctx, accessory);
      break;
    case "wrench":
      addWrenchMesh(ctx, ctx.spec.bodyW * 0.3, -ctx.spec.bodyH * 0.08, ctx.spec.bodyD * 0.55);
      break;
    case "drone":
      addDrone(ctx, accessory);
      break;
    case "labcoat":
      addLabcoat(ctx, accessory);
      break;
    case "stethoscope":
      addStethoscope(ctx, accessory);
      break;
    default:
      assertNever(accessory.type, "Accesorio");
  }
}

function addGlasses(ctx, accessory) {
  const { head } = ctx;
  const style = accessory.style || "thin-metal";
  const frame = accessory.color || (style === "white-frame" ? "#FFFFFF" : "#E6E8EE");
  const radius = style === "white-frame" ? 0.068 : style === "reading" ? 0.04 : 0.05;
  const spread = style === "white-frame" ? Math.max(head.eyeSpread, 0.074) : head.eyeSpread;
  const tube = style === "white-frame" ? 0.008 : 0.0045;
  const metal = style === "white-frame" ? 0.05 : 0.85;
  const y = head.eyeY;
  const z = head.faceZ + 0.02;
  for (const sx of [-spread, spread]) {
    const ring = mesh(new THREE.TorusGeometry(radius, tube, 8, 20), mat(frame, { metalness: metal, roughness: 0.25, flat: false }), false);
    ring.position.set(sx, y, z);
    head.group.add(ring);
    if (style === "white-frame") {
      const rim = mesh(new THREE.TorusGeometry(radius * 0.82, 0.003, 6, 16), mat("#128C80", { metalness: 0.2, roughness: 0.4 }), false);
      rim.position.set(sx, y, z + 0.004);
      head.group.add(rim);
    }
    const lens = mesh(new THREE.CircleGeometry(radius * 0.9, 16), mat("#D5E9F8", { transparent: true, opacity: 0.14, roughness: 0.05, flat: false, depthWrite: false }), false);
    lens.position.set(sx, y, z);
    head.group.add(lens);
  }
  const bridge = mesh(box(spread * 0.85, tube * 1.4, tube * 1.4), mat(frame, { metalness: metal, roughness: 0.25, flat: false }), false);
  bridge.position.set(0, y, z);
  head.group.add(bridge);
  for (const sx of [-1, 1]) {
    const temple = mesh(box(0.008, 0.008, head.radius * 0.85), mat(frame, { metalness: metal, roughness: 0.3, flat: false }), false);
    temple.position.set(sx * (spread + radius), y, z - head.radius * 0.35);
    head.group.add(temple);
  }
}

function addTie(ctx, accessory) {
  const color = accessory.color || "#7A2340";
  const z = ctx.spec.bodyD / 2 + 0.02;
  const y = ctx.spec.bodyH * 0.34;
  const knot = mesh(box(0.055, 0.05, 0.03), mat(color, { roughness: 0.55, flat: false }), false);
  knot.position.set(0, y, z);
  const blade = mesh(box(0.065, 0.24, 0.015), mat(color, { roughness: 0.6, flat: false }), false);
  blade.position.set(0, y - 0.15, z - 0.004);
  const tip = mesh(cone(0.034, 0.05, 4), mat(color, { roughness: 0.6 }), false);
  tip.rotation.x = Math.PI;
  tip.position.set(0, y - 0.28, z - 0.004);
  ctx.torso.add(knot, blade, tip);
}

function addHeadset(ctx, accessory) {
  const { head } = ctx;
  const color = accessory.color || "#C5CED6";
  const style = accessory.style || "one-side";
  const cupMat = mat(style === "studio" ? "#1A1A1A" : color, { metalness: 0.55, roughness: 0.35, flat: false });
  const accent = style === "studio" ? "#D0122D" : color;
  const r = head.radius * (style === "studio" ? 1.15 : 1.02);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-head.earX, 0.0, 0),
    new THREE.Vector3(-r * 0.45, r * 0.95, 0),
    new THREE.Vector3(0, r * 1.05, 0),
    new THREE.Vector3(r * 0.45, r * 0.95, 0),
    new THREE.Vector3(head.earX, 0.0, 0),
  ]);
  const band = mesh(new THREE.TubeGeometry(curve, 20, style === "studio" ? 0.014 : 0.008, 6, false), mat(accent, { metalness: 0.5, roughness: 0.4, flat: false }), false);
  head.group.add(band);
  const sides = style === "one-side" ? [1] : [-1, 1];
  for (const side of sides) {
    const cup = mesh(cyl(style === "studio" ? 0.07 : 0.05, style === "studio" ? 0.07 : 0.05, 0.04, 10), cupMat, false);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * head.earX, 0.0, 0.02);
    head.group.add(cup);
  }
  if (accessory.mic !== false && style !== "studio") {
    const side = style === "one-side" ? 1 : -1;
    const boom = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * head.earX, -0.02, 0.04),
      new THREE.Vector3(side * head.earX * 0.45, -0.08, head.faceZ * 0.7),
      new THREE.Vector3(side * 0.03, -0.06, head.faceZ + 0.02),
    ]);
    const mic = mesh(new THREE.TubeGeometry(boom, 12, 0.006, 5, false), mat("#222222", { metalness: 0.4, roughness: 0.4 }), false);
    const tip = mesh(sph(0.014, 8, 6), mat("#111111", { metalness: 0.3 }), false);
    tip.position.set(side * 0.03, -0.06, head.faceZ + 0.02);
    head.group.add(mic, tip);
  }
}

function addEarphones(ctx, accessory) {
  const color = accessory.color || "#F7F4EF";
  const loop = mesh(new THREE.TorusGeometry(ctx.spec.bodyW * 0.34, 0.012, 8, 20), mat(color, { roughness: 0.45, flat: false }), false);
  loop.rotation.x = Math.PI / 2;
  loop.position.set(0, ctx.spec.bodyH * 0.48, 0.02);
  ctx.torso.add(loop);
  for (const side of [-1, 1]) {
    const bud = mesh(sph(0.02, 8, 6), mat(accessory.accent || "#F15A22", { roughness: 0.4 }), false);
    bud.position.set(side * 0.06, ctx.spec.bodyH * 0.36, ctx.spec.bodyD * 0.45);
    ctx.torso.add(bud);
  }
}

function addBeret(ctx, accessory) {
  const beret = mesh(sph(0.13, 12, 8), mat(accessory.color || "#2A0E12", { roughness: 0.75 }), false);
  beret.scale.set(1.2, 0.38, 1.15);
  beret.position.y = ctx.head.crownY;
  beret.rotation.z = -0.18;
  beret.rotation.x = 0.08;
  const stem = mesh(cyl(0.012, 0.012, 0.03, 6), mat("#111111"), false);
  stem.position.y = ctx.head.crownY + 0.04;
  ctx.head.group.add(beret, stem);
}

function addHardhat(ctx, accessory) {
  const color = accessory.color || "#F5C400";
  const dome = mesh(new THREE.SphereGeometry(0.18, 14, 10, 0, TAU, 0, Math.PI / 2), mat(color, { roughness: 0.55, metalness: 0.08 }), false);
  dome.position.y = ctx.head.crownY - 0.02;
  const brim = mesh(cyl(0.24, 0.24, 0.02, 14), mat(color, { roughness: 0.55 }), false);
  brim.position.y = ctx.head.crownY - 0.02;
  const stripe = mesh(box(0.2, 0.03, 0.2), mat(accessory.stripe || "#F97316", { roughness: 0.5 }), false);
  stripe.position.y = ctx.head.crownY + 0.06;
  ctx.head.group.add(dome, brim, stripe);
}

function addHeadband(ctx, accessory) {
  const band = mesh(new THREE.TorusGeometry(ctx.head.radius * 0.92, 0.018, 8, 20), mat(accessory.color || "#F7F4EF", { roughness: 0.5 }), false);
  band.rotation.x = Math.PI / 2;
  band.position.y = ctx.head.eyeY + 0.08;
  const stripe = mesh(new THREE.TorusGeometry(ctx.head.radius * 0.92, 0.006, 6, 20), mat(accessory.stripe || "#F15A22"), false);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = ctx.head.eyeY + 0.08;
  ctx.head.group.add(band, stripe);
}

function addMegaphone(ctx, accessory) {
  const g = new THREE.Group();
  const horn = mesh(cone(0.06, 0.12, 10), mat(accessory.color || "#D0122D", { roughness: 0.45 }), false);
  horn.position.y = -0.04;
  const mouth = mesh(cyl(0.025, 0.03, 0.04, 8), mat(accessory.accent || "#F4E6C8", { roughness: 0.5 }), false);
  mouth.position.y = 0.04;
  const handle = mesh(cyl(0.012, 0.012, 0.07, 6), mat("#1A1A1A"), false);
  handle.position.y = -0.12;
  g.add(horn, mouth, handle);
  g.position.set(ctx.spec.bodyW * 0.62, ctx.spec.bodyH * 0.02, 0.02);
  g.rotation.z = 0.15;
  ctx.torso.add(g);
  ctx.robot.megaphone = g;
}

function addClapper(ctx) {
  const g = new THREE.Group();
  const board = mesh(box(0.16, 0.1, 0.016), mat("#141414", { roughness: 0.5, flat: false }), false);
  const stripes = paintTexture(128, 36, (c, w, h) => {
    c.fillStyle = "#111111";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#F7F4EF";
    for (let i = -1; i < 7; i += 1) {
      c.beginPath();
      c.moveTo(i * 24, 0);
      c.lineTo(i * 24 + 12, 0);
      c.lineTo(i * 24 - 4, h);
      c.lineTo(i * 24 - 16, h);
      c.fill();
    }
  });
  const top = new THREE.Mesh(box(0.16, 0.028, 0.012), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.45 }));
  top.position.set(0, 0.06, 0);
  top.rotation.x = -0.5;
  const hinge = mesh(box(0.16, 0.012, 0.016), mat("#D0122D"), false);
  hinge.position.y = 0.045;
  g.add(board, top, hinge);
  g.rotation.set(-0.8, 0.2, 0.4);
  g.position.set(0.02, -0.02, 0.05);
  ctx.arms.L.hand.add(g);
  ctx.robot.holdHand = "L";
}

function addUnderArm(ctx, accessory) {
  const g = new THREE.Group();
  if (accessory.type === "folder") {
    const folder = mesh(box(0.16, 0.22, 0.02), mat(accessory.color || "#E4C48A", { roughness: 0.75, flat: false }), false);
    const tab = mesh(box(0.07, 0.04, 0.02), mat("#C9A56A", { roughness: 0.7 }), false);
    tab.position.set(-0.03, 0.12, 0);
    g.add(folder, tab);
  } else if (accessory.type === "notebook" || accessory.variant === "checklist") {
    const cover = mesh(box(0.15, 0.2, 0.02), mat("#F4F0E4", { roughness: 0.8, flat: false }), false);
    const spine = mesh(box(0.02, 0.2, 0.024), mat("#1CC3B0", { roughness: 0.5 }), false);
    spine.position.x = -0.07;
    const page = checklistTexture();
    const pageMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.16), new THREE.MeshBasicMaterial({ map: page }));
    pageMesh.position.set(0.01, 0, 0.012);
    g.add(cover, spine, pageMesh);
  } else if (accessory.variant === "laptop") {
    const base = mesh(box(0.2, 0.14, 0.018), mat("#D5D8DE", { metalness: 0.55, roughness: 0.35, flat: false }), false);
    const lid = mesh(box(0.2, 0.14, 0.012), mat("#EEF1F4", { metalness: 0.4, roughness: 0.35, flat: false }), false);
    lid.position.z = 0.012;
    const dot = mesh(sph(0.008, 8, 6), mat("#22D3EE", { emissive: "#22D3EE", emissiveIntensity: 0.4 }), false);
    dot.position.set(0, 0, 0.02);
    g.add(base, lid, dot);
  } else {
    const shell = mesh(box(0.16, 0.22, 0.012), mat(accessory.color || "#1B2430", { metalness: 0.4, roughness: 0.35, flat: false }), false);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.16), new THREE.MeshBasicMaterial({ map: agendaTexture() }));
    screen.position.z = 0.008;
    g.add(shell, screen);
  }
  g.position.set(-0.07, -ctx.spec.arm * 0.42, 0.06);
  g.rotation.z = 0.25;
  ctx.arms.L.pivot.add(g);
}

function addPencil(ctx, accessory) {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.012, 0.012, 0.16, 6), mat("#F5C518", { roughness: 0.55 }), false));
  const tip = mesh(cone(0.012, 0.04, 6), mat("#3A2A1A"), false);
  tip.position.y = 0.1;
  const eraser = mesh(cyl(0.013, 0.013, 0.028, 6), mat("#E07A8A"), false);
  eraser.position.y = -0.09;
  g.add(tip, eraser);
  if (accessory.place === "belt") {
    g.rotation.z = 0.5;
    g.position.set(ctx.spec.bodyW * 0.22, -ctx.spec.bodyH * 0.34, ctx.spec.bodyD * 0.42);
    ctx.torso.add(g);
  } else {
    g.rotation.set(0.2, 0, -0.8);
    g.position.set(ctx.head.earX * 0.75, ctx.head.eyeY + 0.06, 0.02);
    ctx.head.group.add(g);
  }
}

function addWatch(ctx, accessory) {
  const g = new THREE.Group();
  g.add(mesh(box(0.05, 0.03, 0.055), mat("#1A1A1A", { roughness: 0.4, metalness: 0.4, flat: false }), false));
  const face = mesh(box(0.032, 0.006, 0.038), basic(accessory.color || "#3DDC67"), false);
  face.position.y = 0.016;
  const strap = mesh(box(0.02, 0.02, 0.07), mat(accessory.strap || "#F15A22", { roughness: 0.55 }), false);
  g.add(face, strap);
  g.position.set(0, 0.035, 0);
  ctx.arms.L.hand.add(g);
}

function addToolbelt(ctx, accessory) {
  const belt = mesh(box(ctx.spec.bodyW + 0.08, 0.07, ctx.spec.bodyD + 0.06), mat(accessory.color || "#3A2A18", { roughness: 0.86 }), false);
  belt.position.y = -ctx.spec.bodyH * 0.3;
  const pouch = mesh(box(0.09, 0.08, 0.04), mat("#5A3B22", { roughness: 0.8 }), false);
  pouch.position.set(0.08, -ctx.spec.bodyH * 0.3, ctx.spec.bodyD / 2 + 0.03);
  ctx.torso.add(belt, pouch);
  addWrenchMesh(ctx, ctx.spec.bodyW * 0.42, -ctx.spec.bodyH * 0.46, 0.04);
}

function addWrenchMesh(ctx, x, y, z) {
  const g = new THREE.Group();
  const metal = mat("#D5DCE3", { metalness: 0.85, roughness: 0.25, flat: false });
  const handle = mesh(box(0.018, 0.12, 0.012), metal, false);
  const head = mesh(box(0.055, 0.028, 0.012), metal, false);
  head.position.y = 0.07;
  const jaw = mesh(box(0.02, 0.02, 0.012), metal, false);
  jaw.position.set(0.02, 0.09, 0);
  g.add(handle, head, jaw);
  g.position.set(x, y, z);
  g.rotation.z = 0.35;
  ctx.torso.add(g);
}

function addDrone(ctx, accessory) {
  const g = new THREE.Group();
  const y = ctx.spec.bodyH * 0.42;
  g.position.set(-ctx.spec.bodyW * 0.62, y, 0);
  g.userData.baseY = y;
  const hullColor = accessory.color || ctx.colors.body;
  const armColor = accessory.accent || ctx.colors.detail;
  g.add(mesh(box(0.09, 0.03, 0.09), mat(hullColor, { metalness: 0.45, roughness: 0.4, flat: false }), false));
  const rotorMat = mat("#E8EEF2", { transparent: true, opacity: 0.8, roughness: 0.3, flat: false, depthWrite: false });
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const arm = mesh(box(0.1, 0.01, 0.016), mat(armColor, { metalness: 0.4, roughness: 0.4 }), false);
    arm.position.set(dx * 0.07, 0.02, dz * 0.07);
    arm.rotation.y = Math.atan2(dz, dx);
    g.add(arm);
    const rotor = mesh(cyl(0.05, 0.05, 0.006, 10), rotorMat, false);
    rotor.position.set(dx * 0.12, 0.04, dz * 0.12);
    g.add(rotor);
    ctx.robot.spinners.push({ obj: rotor, axis: "y", speed: 16 * (dx === dz ? 1 : -1) });
  }
  ctx.torso.add(g);
  ctx.robot.drone = g;
}

function addLabcoat(ctx, accessory) {
  const color = accessory.color || "#F7F7F4";
  const cloth = mat(color, { roughness: 0.78, metalness: 0.02, flat: false });
  const w = ctx.spec.bodyW;
  const h = ctx.spec.bodyH;
  const d = ctx.spec.bodyD;
  const flapGeo = box(w * 0.42, h * 0.9, 0.03);
  const left = mesh(flapGeo, cloth, true);
  left.position.set(-w * 0.24, -0.02, d * 0.42);
  left.rotation.y = 0.5;
  const right = mesh(flapGeo, cloth, true);
  right.position.set(w * 0.24, -0.02, d * 0.42);
  right.rotation.y = -0.5;
  const scrubs = mesh(box(w * 0.32, h * 0.72, 0.02), mat(ctx.colors.accent, { roughness: 0.65 }), false);
  scrubs.position.set(0, -0.02, d * 0.5);
  const collar = mesh(box(w * 0.5, 0.05, 0.08), cloth, false);
  collar.position.set(0, h * 0.42, d * 0.1);
  const pocket = mesh(box(0.09, 0.07, 0.02), mat(ctx.colors.accent, { roughness: 0.55 }), false);
  pocket.position.set(w * 0.3, -h * 0.12, d * 0.52);
  ctx.torso.add(left, right, scrubs, collar, pocket);
  for (const arm of [ctx.arms.L, ctx.arms.R]) {
    const sleeve = mesh(cyl(0.055, 0.042, ctx.spec.arm * 0.46, 8), cloth, false);
    sleeve.position.y = -ctx.spec.arm * 0.22;
    arm.pivot.add(sleeve);
  }
}

function addStethoscope(ctx, accessory) {
  const tubeMat = mat(accessory.color || "#202428", { roughness: 0.45, metalness: 0.2, flat: false });
  const d = ctx.spec.bodyD / 2;
  const h = ctx.spec.bodyH / 2;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, h - 0.02, d),
    new THREE.Vector3(-0.12, h + 0.05, d + 0.04),
    new THREE.Vector3(0.1, h + 0.06, d + 0.05),
    new THREE.Vector3(0.12, h - 0.08, d + 0.04),
    new THREE.Vector3(0.02, h - 0.22, d + 0.05),
  ]);
  const tube = mesh(new THREE.TubeGeometry(curve, 28, 0.01, 6, false), tubeMat, false);
  const chest = mesh(cyl(0.03, 0.03, 0.015, 10), mat("#C5CCD4", { metalness: 0.8, roughness: 0.25, flat: false }), false);
  chest.rotation.x = Math.PI / 2;
  chest.position.set(0.02, h - 0.24, d + 0.06);
  const earL = mesh(sph(0.015, 6, 6), mat("#C5CCD4", { metalness: 0.7, flat: false }), false);
  earL.position.set(-0.08, h + 0.02, d);
  const earR = earL.clone();
  earR.position.x = 0.1;
  ctx.torso.add(tube, chest, earL, earR);
}

function addEmblem(torso, spec, emblem) {
  const texture = emblemTexture(emblem);
  const plate = mesh(new THREE.CircleGeometry(0.078, 18), mat("#101820", { metalness: 0.35, roughness: 0.45, flat: false }), false);
  const y = spec.kind === "sphere" ? spec.bodyH * 0.08 : spec.bodyH * 0.12;
  const z = (spec.kind === "taper" ? spec.bodyW * 0.42 : spec.bodyD / 2) + 0.03;
  plate.position.set(spec.bodyW * 0.16, y, z);
  const icon = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.13), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  icon.position.set(spec.bodyW * 0.16, y, z + 0.01);
  torso.add(plate, icon);
}

function addCap(head, cap, parentAppearance) {
  const crown = cap?.crown || parentAppearance?.body?.color || "#1CC3B0";
  const visor = cap?.visor || "#FFFFFF";
  const emblem = cap?.emblem || parentAppearance?.emblem;
  const g = new THREE.Group();
  g.position.y = head.crownY * 0.72;
  const dome = mesh(new THREE.SphereGeometry(0.16, 14, 10, 0, TAU, 0, Math.PI * 0.55), mat(crown, { roughness: 0.55, metalness: 0.08 }), false);
  const shade = mesh(box(0.18, 0.015, 0.11), mat(visor, { roughness: 0.4, flat: false }), false);
  shade.position.set(0, -0.01, 0.12);
  shade.rotation.x = 0.28;
  g.add(dome, shade);
  if (emblem) {
    const texture = emblemTexture(emblem);
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    badge.position.set(0, 0.03, 0.145);
    g.add(badge);
  }
  head.group.add(g);
}

function agendaTexture() {
  return paintTexture(128, 168, (ctx, w, h) => {
    ctx.fillStyle = "#172033";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#D4AF37";
    ctx.fillRect(0, 0, w, 28);
    ctx.fillStyle = "#F7F1E4";
    ctx.font = "700 16px Palatino, Georgia, serif";
    ctx.fillText("AGENDA", 10, 19);
    ctx.fillStyle = "#E7EEF8";
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? "#F4F7FB" : "#D5E4F2";
        ctx.fillRect(10 + col * 38, 40 + row * 28, 32, 20);
      }
    }
  });
}

function checklistTexture() {
  return paintTexture(128, 168, (ctx, w, h) => {
    ctx.fillStyle = "#FBF7EE";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1CC3B0";
    ctx.fillRect(0, 0, 12, h);
    ctx.strokeStyle = "#1F7A45";
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i += 1) {
      const y = 22 + i * 28;
      ctx.strokeRect(22, y, 14, 14);
      ctx.fillStyle = "#243028";
      ctx.fillRect(46, y + 6, 68, 3);
      if (i < 3) {
        ctx.beginPath();
        ctx.moveTo(25, y + 8);
        ctx.lineTo(29, y + 13);
        ctx.lineTo(35, y + 3);
        ctx.stroke();
      }
    }
  });
}

function mesh(geometry, material, cast) {
  const object = new THREE.Mesh(geometry, material);
  object.castShadow = cast;
  object.receiveShadow = true;
  return object;
}

function hash(id) {
  let n = 0;
  for (let i = 0; i < id.length; i += 1) n = (n * 33 + id.charCodeAt(i)) % 997;
  return n / 997 * TAU;
}
