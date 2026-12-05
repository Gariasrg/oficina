/**
 * Reparte a quien está libre entre las mesas.
 * Primero se respeta la partida ya empezada. Después se sientan
 * los grupos que comparten juego. Si alguien se queda sin pareja,
 * se une a otra mesa o pasa a mirar.
 */

const GAME_ORDER = ["cartas", "domino", "ajedrez"];

function byId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function gameRank(game) {
  const index = GAME_ORDER.indexOf(game);
  return index === -1 ? GAME_ORDER.length : index;
}

export function assignSeats(idleBots, tables, previous = []) {
  const idle = [...idleBots].sort(byId);
  const idleIds = new Set(idle.map((bot) => bot.id));
  const tableById = new Map(tables.map((table) => [table.id, table]));
  const prevById = new Map(previous.map((seat) => [seat.id, seat]));

  const grouped = new Map();
  for (const bot of idle) {
    const prev = prevById.get(bot.id);
    if (!prev || !tableById.has(prev.tableId)) continue;
    if (!grouped.has(prev.tableId)) grouped.set(prev.tableId, []);
    grouped.get(prev.tableId).push(prev);
  }

  const seated = [];
  const seatedIds = new Set();
  const lockedTables = new Set();

  for (const [tableId, seats] of grouped) {
    const table = tableById.get(tableId);
    if (!table || seats.length < 2) continue;
    const kept = seats
      .filter((seat) => idleIds.has(seat.id))
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .slice(0, table.seats);
    if (kept.length < 2) continue;
    lockedTables.add(tableId);
    for (const seat of kept) {
      seated.push({ id: seat.id, tableId, seatIndex: seat.seatIndex, role: "play" });
      seatedIds.add(seat.id);
    }
  }

  function occupancy(tableId) {
    return seated.filter((seat) => seat.tableId === tableId).length;
  }

  function sit(bot, table, seatIndex) {
    seated.push({ id: bot.id, tableId: table.id, seatIndex, role: "play" });
    seatedIds.add(bot.id);
    lockedTables.add(table.id);
  }

  let free = idle.filter((bot) => !seatedIds.has(bot.id));

  for (const bot of free) {
    const open = tables
      .filter((table) => lockedTables.has(table.id) && table.game === bot.game && occupancy(table.id) < table.seats)
      .sort((a, b) => occupancy(a.id) - occupancy(b.id));
    if (!open.length) continue;
    sit(bot, open[0], occupancy(open[0].id));
  }

  free = idle.filter((bot) => !seatedIds.has(bot.id));

  for (const game of ["ajedrez", "cartas", "domino"]) {
    const fans = free.filter((bot) => bot.game === game);
    const openTables = tables.filter((table) => table.game === game && !lockedTables.has(table.id));
    let cursor = 0;
    for (const table of openTables) {
      if (fans.length - cursor < 2) break;
      const take = game === "ajedrez" ? 2 : Math.min(table.seats, fans.length - cursor);
      if (take < 2) break;
      const group = fans.slice(cursor, cursor + take);
      cursor += take;
      group.forEach((bot, index) => sit(bot, table, index));
    }
    free = idle.filter((bot) => !seatedIds.has(bot.id));
  }

  const openTables = () => tables.filter((table) => !lockedTables.has(table.id));

  while (free.length >= 2 && openTables().length) {
    const scores = new Map();
    for (const game of GAME_ORDER) scores.set(game, 0);
    for (const bot of free) scores.set(bot.game, (scores.get(bot.game) || 0) + 1);

    const already = new Set(seated.map((seat) => tableById.get(seat.tableId)?.game).filter(Boolean));
    const candidates = openTables()
      .map((table) => table.game)
      .filter((game, index, list) => list.indexOf(game) === index);

    candidates.sort((a, b) => {
      const scoreA = scores.get(a) || 0;
      const scoreB = scores.get(b) || 0;
      const bonusA = scoreA > 0 && !already.has(a) ? 10 : 0;
      const bonusB = scoreB > 0 && !already.has(b) ? 10 : 0;
      if (scoreB + bonusB !== scoreA + bonusA) return scoreB + bonusB - (scoreA + bonusA);
      return gameRank(a) - gameRank(b);
    });

    const game = candidates[0];
    const table = openTables().find((item) => item.game === game);
    if (!table) break;

    const otherViable = candidates.filter((item) => item !== game && (scores.get(item) || 0) > 0);
    let take = Math.min(table.seats, free.length);
    if (otherViable.length && free.length >= 4 && take > 2) take = 2;

    const fans = free.filter((bot) => bot.game === game);
    const others = free.filter((bot) => bot.game !== game);
    const group = [...fans, ...others].slice(0, take);
    if (group.length < 2) break;
    group.forEach((bot, index) => sit(bot, table, index));
    free = idle.filter((bot) => !seatedIds.has(bot.id));
  }

  return {
    seated,
    watching: free.map((bot) => bot.id),
  };
}

export function activityPhrase(assignment, botsById) {
  if (!assignment) return "En la oficina";
  if (assignment.role === "walk-desk") {
    return assignment.area === "despacho" ? "Camina hacia su despacho" : "Camina hacia su mesa";
  }
  if (assignment.role === "walk-play" || assignment.role === "walk-watch" || assignment.role === "walk-sofa") {
    return "Vuelve a la sala de descanso";
  }
  if (assignment.role === "sofa") return "Descansa en el sofá";
  if (assignment.role === "watch") {
    const game = gameLabel(assignment.game);
    return game ? `Mira una partida de ${game}` : "Mira una partida";
  }
  if (assignment.role === "play") {
    const names = (assignment.withIds || [])
      .map((id) => botsById.get(id)?.name)
      .filter(Boolean);
    const game = playPhrase(assignment.game);
    if (!names.length) return `Juega ${game}`;
    if (names.length === 1) return `Juega ${game} con ${names[0]}`;
    return `Juega ${game} con ${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
  }
  if (assignment.role === "work") {
    return assignment.area === "despacho" ? "Trabaja en su despacho" : "Trabaja en su mesa";
  }
  return "En la oficina";
}

export function gameLabel(game) {
  switch (game) {
    case "ajedrez":
      return "ajedrez";
    case "cartas":
      return "cartas";
    case "domino":
      return "dominó";
    case undefined:
    case null:
    case "":
      return "";
    default: {
      const unknown = game;
      return String(unknown);
    }
  }
}

export function playPhrase(game) {
  switch (game) {
    case "ajedrez":
      return "al ajedrez";
    case "cartas":
      return "a las cartas";
    case "domino":
      return "al dominó";
    default:
      return `a ${gameLabel(game) || "un juego"}`;
  }
}
