import { decryptEnvelope } from "./envelope.js";

/**
 * Lee ntfy.sh desde el navegador. La clave no sale del teléfono:
 * solo va el tema en la ruta. Un 429 espera Retry-After y no reintenta en bucle.
 */
export function startNtfyRelay({ topic, keyBytes, onPayloads, onStatus }) {
  const base = `https://ntfy.sh/${encodeURIComponent(topic)}`;
  let lastId = "";
  let attempts = 0;
  let stopped = false;
  let timer = null;
  let controller = null;
  let generation = 0;

  function retryAfter(response) {
    const value = Number(response.headers.get("retry-after"));
    if (Number.isFinite(value) && value > 0) return Math.min(value * 1000, 30 * 60 * 1000);
    return Math.min(1000 * 2 ** attempts, 30000);
  }

  async function readMessages(response) {
    const payloads = [];
    const text = await response.text();
    for (const line of text.split("\n")) {
      const payload = await takeLine(line);
      if (payload) payloads.push(payload);
    }
    return payloads;
  }

  async function takeLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return null;
    let item;
    try {
      item = JSON.parse(trimmed);
    } catch {
      return null;
    }
    if (item && typeof item.id === "string" && item.id) lastId = item.id;
    if (!item || (item.event && item.event !== "message") || typeof item.message !== "string") return null;
    return decryptEnvelope(item.message, keyBytes);
  }

  async function poll() {
    const response = await fetch(`${base}/json?poll=1&since=12h`, { cache: "no-store" });
    if (response.status === 429) {
      const error = new Error("429");
      error.retry = retryAfter(response);
      throw error;
    }
    if (!response.ok) throw new Error(String(response.status));
    const payloads = await readMessages(response);
    if (payloads.length) onPayloads(payloads, { replay: true });
    else onPayloads([], { replay: true });
  }

  async function stream() {
    controller = new AbortController();
    const since = lastId || "10m";
    const response = await fetch(`${base}/json?since=${encodeURIComponent(since)}`, {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/x-ndjson" },
    });
    if (response.status === 429) {
      const error = new Error("429");
      error.retry = retryAfter(response);
      throw error;
    }
    if (!response.ok) throw new Error(String(response.status));
    attempts = 0;
    onStatus?.("");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (!stopped) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const payload = await takeLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (payload) onPayloads([payload], { replay: false });
        newline = buffer.indexOf("\n");
      }
    }
  }

  function schedule(wait) {
    if (stopped || timer) return;
    timer = setTimeout(() => {
      timer = null;
      cycle();
    }, wait);
  }

  async function cycle() {
    const gen = generation;
    try {
      if (!lastId) await poll();
      if (gen !== generation || stopped) return;
      await stream();
      if (gen !== generation || stopped) return;
      attempts = 0;
    } catch (error) {
      if (stopped || gen !== generation || error.name === "AbortError") return;
      attempts += 1;
      const wait = error.retry || Math.min(1000 * 2 ** (attempts - 1), 30000);
      onStatus?.(error.message === "429" ? "El relé pidió esperar" : "Reconectando");
      schedule(wait);
      return;
    }
    if (!stopped && gen === generation) schedule(600);
  }

  function reconnect() {
    if (stopped) return;
    generation += 1;
    attempts = 0;
    controller?.abort();
    controller = null;
    if (timer) clearTimeout(timer);
    timer = null;
    lastId = "";
    schedule(150);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") reconnect();
  });
  window.addEventListener("pageshow", () => reconnect());
  schedule(0);

  return {
    stop() {
      stopped = true;
      controller?.abort();
      if (timer) clearTimeout(timer);
    },
    reconnect,
  };
}
