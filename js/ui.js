const STATUS = {
  working: "Trabajando",
  idle: "En descanso",
};

const SOURCE = {
  tarea: "Tarea asignada",
  rutina: "Rutina",
};

export function createUI({ demo }) {
  const panel = document.querySelector("#panel");
  const toast = document.querySelector("#toast");
  let currentId = null;
  let hideToast = 0;
  let latestSim = null;

  document.querySelector("#demo-toggle").addEventListener("click", () => {
    const url = new URL(location.href);
    if (demo) url.searchParams.delete("demo");
    else url.searchParams.set("demo", "1");
    location.href = `${url.pathname}${url.search}${url.hash}`;
  });
  document.querySelector("#panel-close").addEventListener("click", () => close());
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  });
  if (demo) {
    document.body.classList.add("is-demo");
    const banner = document.querySelector("#demo-banner");
    if (banner) banner.hidden = false;
  }
  document.querySelector("#roster-toggle")?.addEventListener("click", () => {
    const list = document.querySelector("#roster-list");
    if (!list || !latestSim) return;
    list.dataset.expanded = list.dataset.expanded === "1" ? "0" : "1";
    renderRoster(latestSim);
  });

  function open(view) {
    if (!view) return;
    currentId = view.id;
    fill(view);
    panel.hidden = false;
    panel.setAttribute("aria-hidden", "false");
  }

  function close() {
    currentId = null;
    panel.hidden = true;
    panel.setAttribute("aria-hidden", "true");
  }

  function fill(view) {
    document.querySelector("#p-status").textContent = STATUS[view.status] || view.status;
    document.querySelector("#p-status").dataset.status = view.status;
    document.querySelector("#p-name").textContent = view.name;
    document.querySelector("#p-role").textContent = view.role;
    document.querySelector("#p-task").textContent = view.task || (view.status === "working" ? "Trabajando, sin texto de tarea" : "Sin tarea");
    document.querySelector("#p-source").textContent = SOURCE[view.source] || view.source || "—";
    document.querySelector("#p-updated").textContent = formatUpdated(view.updatedAt);
    document.querySelector("#p-now").textContent = view.now || "—";
    const parent = document.querySelector("#p-parent");
    parent.hidden = !view.parentName;
    parent.textContent = view.parentName ? `Reporta a ${view.parentName}` : "";
    document.querySelector("#p-desc").textContent = view.description || "";
  }

  function sync(sim) {
    latestSim = sim;
    if (currentId) {
      const view = sim.getView(currentId);
      if (view) fill(view);
    }
    renderRoster(sim);
  }

  function renderRoster(sim) {
    const list = document.querySelector("#roster-list");
    const summary = document.querySelector("#roster-summary");
    if (!list || !summary) return;
    const views = [...sim.actors.values()].map((actor) => actor.view).filter(Boolean);
    views.sort((a, b) => {
      if (a.status !== b.status) return a.status === "working" ? -1 : 1;
      return a.name.localeCompare(b.name, "es");
    });
    const working = views.filter((view) => view.status === "working");
    const idle = views.filter((view) => view.status !== "working");
    const showIdle = list.dataset.expanded === "1";
    summary.textContent = working.length
      ? `${working.length} trabajando`
      : "Nadie está trabajando";
    list.replaceChildren();
    for (const view of showIdle ? views : working) {
      const item = document.createElement("li");
      item.className = view.status === "working" ? "is-working" : "is-idle";
      const name = document.createElement("strong");
      name.textContent = view.name;
      const task = document.createElement("span");
      task.textContent = view.status === "working" ? view.task || "Trabajando" : "En descanso";
      item.append(name, task);
      item.addEventListener("click", () => open(view));
      list.append(item);
    }
    if (!working.length && !showIdle) {
      const empty = document.createElement("li");
      empty.className = "is-idle";
      empty.textContent = "Todo el mundo está en la sala de descanso.";
      list.append(empty);
    }
    const toggle = document.querySelector("#roster-toggle");
    if (toggle) toggle.textContent = showIdle ? "Solo el trabajo" : `Ver descanso (${idle.length})`;
  }

  function showToast(message) {
    toast.textContent = message;
    toast.hidden = false;
    window.clearTimeout(hideToast);
    hideToast = window.setTimeout(() => {
      toast.hidden = true;
    }, 4200);
  }

  return { open, close, sync, toast: showToast, currentId: () => currentId };
}

function formatUpdated(iso) {
  if (!iso) return "Sin registro";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Sin registro";
  const absolute = new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" }).format(date);
  const seconds = Math.max(0, (Date.now() - date.getTime()) / 1000);
  let relative = "ahora mismo";
  if (seconds >= 10 && seconds < 60) relative = `hace ${Math.floor(seconds)} s`;
  else if (seconds >= 60 && seconds < 3600) relative = `hace ${Math.floor(seconds / 60)} min`;
  else if (seconds >= 3600) relative = `hace ${Math.floor(seconds / 3600)} h`;
  return `${absolute} · ${relative}`;
}
