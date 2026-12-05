const TEN_MINUTES = 10 * 60 * 1000;
const SNAPSHOT_WINDOW = 13 * 60 * 60 * 1000;

export function decodeBase64(encoded) {
  const clean = String(encoded ?? "").replace(/\s+/g, "");
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  const b64 = clean.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** Descifrra el sobre de report.py. El tag va pegado al final, como espera WebCrypto. */
export async function decryptEnvelope(encoded, keyBytes) {
  const raw = decodeBase64(encoded);
  if (raw.length < 12 + 16 || keyBytes.length !== 32) return null;
  try {
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: raw.slice(0, 12), tagLength: 128 },
      key,
      raw.slice(12),
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

export function classifyEvent(payload, now = Date.now()) {
  const ts = Date.parse(payload?.ts);
  if (!Number.isFinite(ts)) return "drop";
  if (ts - now > 24 * 60 * 60 * 1000) return "drop";
  if (payload.type === "snapshot" && payload.bots && typeof payload.bots === "object") {
    return now - ts <= SNAPSHOT_WINDOW ? "snapshot" : "drop";
  }
  if (typeof payload.id !== "string") return "drop";
  if (payload.status !== "idle" && payload.status !== "working") return "drop";
  return now - ts <= TEN_MINUTES ? "delta" : "drop";
}

export function foldHistory(events, botIds, now = Date.now()) {
  const sorted = events
    .filter(Boolean)
    .slice()
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  let snapshot = null;
  for (const event of sorted) {
    if (classifyEvent(event, now) === "snapshot") snapshot = event;
  }
  const state = {};
  for (const id of botIds) {
    state[id] = { status: "idle", task: "", source: "rutina", updatedAt: "" };
  }
  if (snapshot) {
    for (const id of botIds) {
      const row = snapshot.bots[id];
      if (!row || (row.status !== "idle" && row.status !== "working")) continue;
      state[id] = {
        status: row.status,
        task: row.status === "idle" ? "" : String(row.task || ""),
        source: row.source === "rutina" ? "rutina" : "tarea",
        updatedAt: row.updatedAt || snapshot.ts,
      };
    }
  }
  const floor = snapshot ? Date.parse(snapshot.ts) : 0;
  for (const event of sorted) {
    if (classifyEvent(event, now) !== "delta") continue;
    if (Date.parse(event.ts) < floor) continue;
    if (!state[event.id]) continue;
    state[event.id] = {
      status: event.status,
      task: event.status === "idle" ? "" : String(event.task || ""),
      source: event.source === "rutina" ? "rutina" : "tarea",
      updatedAt: event.ts,
    };
  }
  return { state, snapshotTs: snapshot ? snapshot.ts : null };
}

export function relayCredentials(hash = "") {
  const params = new URLSearchParams(String(hash).replace(/^#/, ""));
  const topic = params.get("t") || "";
  const key = params.get("k") || "";
  if (!topic || !key) return null;
  if (!/^[-_A-Za-z0-9]{1,64}$/.test(topic)) return null;
  let keyBytes;
  try {
    keyBytes = decodeBase64(key);
  } catch {
    return null;
  }
  if (keyBytes.length !== 32) return null;
  return { topic, keyBytes };
}
