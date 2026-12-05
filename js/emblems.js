import { EMBLEM_TYPES } from "./appearance.js";
import { paintTexture } from "./materials.js";

const cache = new Map();

export function emblemTexture(emblem) {
  if (!emblem) return null;
  const primary = emblem.primary || "#FFFFFF";
  const secondary = emblem.secondary || primary;
  const key = `${emblem.type}|${primary}|${secondary}`;
  if (cache.has(key)) return cache.get(key);
  const texture = paintTexture(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    drawEmblem(ctx, emblem.type, primary, secondary);
  });
  cache.set(key, texture);
  return texture;
}

function drawEmblem(ctx, type, primary, secondary) {
  switch (type) {
    case "envelope-check":
      drawEnvelope(ctx, primary, secondary);
      break;
    case "piggy-heart":
      drawPiggy(ctx, primary, secondary);
      break;
    case "film-play":
      drawFilm(ctx, primary, secondary);
      break;
    case "w-ring":
      drawWRing(ctx, primary, secondary);
      break;
    case "circuit-bulb":
      drawCircuitBulb(ctx, primary, secondary);
      break;
    case "leaf":
      drawLeaf(ctx, primary, secondary);
      break;
    case "propeller-shield":
      drawShield(ctx, primary, secondary);
      break;
    case "code-gear":
      drawCodeGear(ctx, primary, secondary);
      break;
    case "cross-gear":
      drawCrossGear(ctx, primary, secondary);
      break;
    default: {
      const unknown = type;
      if (!EMBLEM_TYPES.includes(unknown)) {
        throw new Error(`Emblema no soportado: ${String(unknown)}`);
      }
    }
  }
}

function drawEnvelope(ctx, paper, check) {
  roundRect(ctx, 48, 78, 160, 108, 10);
  ctx.fillStyle = paper;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(48, 78);
  ctx.lineTo(128, 142);
  ctx.lineTo(208, 78);
  ctx.closePath();
  ctx.fillStyle = shade(paper, -18);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = check;
  ctx.beginPath();
  ctx.moveTo(96, 150);
  ctx.lineTo(118, 174);
  ctx.lineTo(166, 118);
  ctx.stroke();
}

function drawPiggy(ctx, body, heart) {
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(124, 140, 78, 58, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(188, 118, 22, 16, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(78, 86, 18, 22, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(body, -25);
  ctx.fillRect(108, 78, 36, 8);
  ctx.beginPath();
  ctx.arc(150, 78, 8, 0, Math.PI * 2);
  ctx.fillStyle = "#F6D36B";
  ctx.fill();
  heartShape(ctx, 168, 92, 16, heart);
  ctx.fillStyle = "#5A3040";
  ctx.beginPath();
  ctx.arc(176, 112, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawFilm(ctx, strip, play) {
  roundRect(ctx, 58, 48, 140, 160, 12);
  ctx.fillStyle = strip;
  ctx.fill();
  ctx.fillStyle = "#F4F1EA";
  for (let i = 0; i < 5; i += 1) {
    ctx.fillRect(70, 62 + i * 30, 16, 16);
    ctx.fillRect(170, 62 + i * 30, 16, 16);
  }
  ctx.fillStyle = play;
  ctx.beginPath();
  ctx.arc(128, 128, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(116, 106);
  ctx.lineTo(152, 128);
  ctx.lineTo(116, 150);
  ctx.closePath();
  ctx.fill();
}

function drawWRing(ctx, ring, letter) {
  ctx.strokeStyle = ring;
  ctx.lineWidth = 16;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0.65, Math.PI * 2 - 0.15);
  ctx.stroke();
  ctx.fillStyle = letter;
  ctx.font = "700 108px Palatino, Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("W", 128, 136);
}

function drawCircuitBulb(ctx, ink) {
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(92, 150);
  ctx.bezierCurveTo(70, 132, 70, 78, 128, 58);
  ctx.bezierCurveTo(186, 78, 186, 132, 164, 150);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(104, 150);
  ctx.lineTo(104, 186);
  ctx.lineTo(152, 186);
  ctx.lineTo(152, 150);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(112, 164);
  ctx.lineTo(144, 164);
  ctx.moveTo(116, 176);
  ctx.lineTo(140, 176);
  ctx.stroke();
  const nodes = [
    [128, 58],
    [92, 150],
    [164, 150],
    [108, 108],
    [150, 112],
    [128, 96],
    [128, 132],
  ];
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(108, 108);
  ctx.lineTo(128, 96);
  ctx.lineTo(150, 112);
  ctx.moveTo(128, 96);
  ctx.lineTo(128, 58);
  ctx.moveTo(108, 108);
  ctx.lineTo(92, 150);
  ctx.moveTo(150, 112);
  ctx.lineTo(164, 150);
  ctx.moveTo(128, 96);
  ctx.lineTo(128, 132);
  ctx.stroke();
  for (const [x, y] of nodes) {
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLeaf(ctx, fill, vein) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(128, 36);
  ctx.bezierCurveTo(210, 80, 196, 190, 128, 220);
  ctx.bezierCurveTo(60, 190, 46, 80, 128, 36);
  ctx.fill();
  ctx.strokeStyle = vein;
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(128, 56);
  ctx.quadraticCurveTo(124, 130, 128, 206);
  ctx.moveTo(128, 100);
  ctx.lineTo(96, 84);
  ctx.moveTo(128, 130);
  ctx.lineTo(166, 116);
  ctx.moveTo(128, 160);
  ctx.lineTo(100, 156);
  ctx.stroke();
}

function drawShield(ctx, shield, blade) {
  ctx.fillStyle = shield;
  ctx.beginPath();
  ctx.moveTo(48, 48);
  ctx.lineTo(208, 48);
  ctx.quadraticCurveTo(196, 150, 128, 220);
  ctx.quadraticCurveTo(60, 150, 48, 48);
  ctx.fill();
  ctx.strokeStyle = blade;
  ctx.fillStyle = blade;
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(128, 112, 18, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 3; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.ellipse(
      128 + Math.cos(angle) * 34,
      112 + Math.sin(angle) * 34,
      26,
      10,
      angle,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 42px Palatino, Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("AV", 128, 178);
}

function drawCodeGear(ctx, gear, ink) {
  drawGear(ctx, 128, 128, 78, 58, gear, 8);
  ctx.fillStyle = ink;
  ctx.font = "700 64px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("</>", 128, 134);
}

function drawCrossGear(ctx, cross, gear) {
  ctx.fillStyle = cross;
  roundRect(ctx, 104, 36, 48, 184, 12);
  ctx.fill();
  roundRect(ctx, 36, 104, 184, 48, 12);
  ctx.fill();
  drawGear(ctx, 128, 128, 46, 30, gear, 8);
  ctx.fillStyle = cross;
  ctx.beginPath();
  ctx.arc(128, 128, 12, 0, Math.PI * 2);
  ctx.fill();
}

function drawGear(ctx, x, y, outer, inner, color, teeth) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.35) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.65) / teeth) * Math.PI * 2;
    const a3 = ((i + 1) / teeth) * Math.PI * 2;
    const mid = (a1 + a2) / 2;
    ctx.lineTo(x + Math.cos(a0) * inner, y + Math.sin(a0) * inner);
    ctx.lineTo(x + Math.cos(a1) * outer, y + Math.sin(a1) * outer);
    ctx.lineTo(x + Math.cos(mid) * outer, y + Math.sin(mid) * outer);
    ctx.lineTo(x + Math.cos(a2) * outer, y + Math.sin(a2) * outer);
    ctx.lineTo(x + Math.cos(a3) * inner, y + Math.sin(a3) * inner);
  }
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(x, y, inner * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "source-over";
}

function heartShape(ctx, x, y, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.6);
  ctx.bezierCurveTo(x - s, y - s * 0.2, x - s * 0.2, y - s, x, y - s * 0.3);
  ctx.bezierCurveTo(x + s * 0.2, y - s, x + s, y - s * 0.2, x, y + s * 0.6);
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex, amount) {
  const c = hex.replace("#", "");
  const num = Number.parseInt(c.length === 3 ? c.split("").map((ch) => ch + ch).join("") : c, 16);
  const r = clamp(((num >> 16) & 255) + amount);
  const g = clamp(((num >> 8) & 255) + amount);
  const b = clamp((num & 255) + amount);
  return `rgb(${r}, ${g}, ${b})`;
}

function clamp(value) {
  return Math.max(0, Math.min(255, value));
}
