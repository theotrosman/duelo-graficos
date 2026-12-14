// Battle royale: varios jugadores en un plano con obstáculos. Cada ronda
// todos escriben una función y disparan a la vez; el disparo sale de su
// posición siguiendo la curva (corrida para que pase por el jugador).
//
// Solo o como anfitrión, este navegador lleva la partida (posiciones,
// bots, quién queda afuera). Los invitados mandan su función y dibujan
// lo que manda el anfitrión.

import { parse, toHTML } from "./parser.js";
import { avatarEl, safeAvatar } from "./profile.js";

const $ = (id) => document.getElementById(id);

export const FIELD = { w: 25, h: 15 };   // x de −25 a 25, y de −15 a 15
const R_PLAYER = 0.8;                    // radio de impacto de un jugador
const STEP = 0.02;
const PREVIEW = 4;                       // unidades de mira que se ven mientras escribís
const SHOT_MS = 1600;                    // duración de la animación de disparo
const GRACE = 4;
export const COLORS = ["#1d5bd6", "#d2502a", "#2f8f4e", "#7b4bc4", "#a8741a", "#1f8a8a"];

export const ROYALE_LEVELS = {
  facil: { tries: 15, noise: 0.5, time: [18, 35] },
  medio: { tries: 60, noise: 0.25, time: [12, 28] },
  dificil: { tries: 250, noise: 0.08, time: [8, 20] },
  imposible: { tries: 600, noise: 0, time: [5, 12] },
};

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const round2 = (v) => Math.round(v * 100) / 100;

// ---------- campo ----------

// Jugadores lo más separados posible (de muchos lugares al azar, se queda
// con el más lejos de los demás) y obstáculos entre ellos, para que sirvan
// de cobertura y no queden en un rincón.
export function makeField(n) {
  const M = 2.5;
  const players = [];
  for (let i = 0; i < n; i++) {
    let best = null, bestD = -1;
    for (let c = 0; c < 80; c++) {
      // más margen a los costados para que entre el nombre
      const p = { x: rnd(-FIELD.w + M + 2.5, FIELD.w - M - 2.5), y: rnd(-FIELD.h + M + 0.5, FIELD.h - M) };
      const d = players.length ? Math.min(...players.map((q) => Math.hypot(p.x - q.x, (p.y - q.y) * 1.3))) : Math.random();
      if (d > bestD) { bestD = d; best = p; }
    }
    players.push({ x: round2(best.x), y: round2(best.y) });
  }
  const obstacles = [];
  const fits = (o) => Math.abs(o.x) < FIELD.w - 1 && Math.abs(o.y) < FIELD.h - 1 &&
    players.every((p) => Math.hypot(p.x - o.x, p.y - o.y) > o.r + 3) &&
    obstacles.every((q) => Math.hypot(q.x - o.x, q.y - o.y) > q.r + o.r + 1.2);
  const want = Math.min(11, 4 + n);
  for (let t = 0; t < 600 && obstacles.length < want; t++) {
    let o;
    if (n > 1 && t % 4 !== 3) {
      // en el camino entre dos jugadores, un poco corrido
      const a = pick(players), b = pick(players.filter((p) => p !== a));
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const k = rnd(0.3, 0.7), off = rnd(-3, 3);
      o = { x: a.x + dx * k - (dy / len) * off, y: a.y + dy * k + (dx / len) * off, r: rnd(1.3, 2.8) };
    } else {
      o = { x: rnd(-FIELD.w + 2, FIELD.w - 2), y: rnd(-FIELD.h + 2, FIELD.h - 2), r: rnd(1.3, 3) };
    }
    o = { x: round2(o.x), y: round2(o.y), r: round2(o.r) };
    if (fits(o)) obstacles.push(o);
  }
  return { players, obstacles };
}

// ---------- disparos ----------

// Recorre la trayectoria y devuelve los puntos y a quién le pegó.
// state.players: [{ x, y, alive }]; shooter: índice; dir: 1 o −1
export function simulate(state, shooter, f, dir, limit = Infinity) {
  const me = state.players[shooter];
  const pts = [];
  let y0;
  try { y0 = f(me.x); } catch { y0 = NaN; }
  if (!Number.isFinite(y0)) return { pts: [[me.x, me.y]], hit: null, stop: "undefined" };
  let prev = me.y;
  for (let i = 0; ; i++) {
    const x = me.x + dir * STEP * i;
    if (Math.abs(x) > FIELD.w || STEP * i > limit) return { pts, hit: null, stop: "edge" };
    let v;
    try { v = f(x); } catch { v = NaN; }
    const y = v - y0 + me.y;
    if (!Number.isFinite(y)) return { pts, hit: null, stop: "undefined" };
    if (i > 0 && Math.abs(y - prev) > 1.5) return { pts, hit: null, stop: "jump" }; // asíntota o salto
    if (Math.abs(y) > FIELD.h) { pts.push([x, y]); return { pts, hit: null, stop: "edge" }; }
    pts.push([x, y]);
    prev = y;
    for (const o of state.obstacles) {
      if (Math.hypot(x - o.x, y - o.y) < o.r) return { pts, hit: null, stop: "obstacle" };
    }
    for (let j = 0; j < state.players.length; j++) {
      const p = state.players[j];
      if (j === shooter || !p.alive) continue;
      if (Math.hypot(x - p.x, y - p.y) < R_PLAYER) return { pts, hit: j, stop: "player" };
    }
  }
}

// ---------- bots ----------

const num = (v) => {
  const r = round2(v);
  return r < 0 ? `(${r})` : String(r);
};
const shift = (c) => (round2(c) === 0 ? "x" : round2(c) > 0 ? `(x − ${round2(c)})` : `(x + ${-round2(c)})`);

// Ideas de disparo hacia (tx, ty) desde (x0, y0): ajusta el último término
// para que la curva pase por el objetivo.
function candidate(x0, y0, tx, ty) {
  const dx = tx - x0, dy = ty - y0;
  const kind = pick(["line", "line", "par", "par", "sin", "abs", "cub"]);
  if (kind === "line" || Math.abs(dx) < 1) return `${num(dy / dx)}x`;
  if (kind === "par") {
    const k = rnd(-0.25, 0.25);
    const mm = (dy - k * dx * dx) / dx;
    return `${num(k)}${shift(x0)}² + ${num(mm)}x`;
  }
  if (kind === "cub") {
    const k = rnd(-0.02, 0.02);
    const mm = (dy - k * dx ** 3) / dx;
    return `${num(k)}${shift(x0)}³ + ${num(mm)}x`;
  }
  if (kind === "sin") {
    const A = rnd(1, 5), b = pick([0.3, 0.5, 0.8, 1]);
    const mm = (dy - A * (Math.sin(b * tx) - Math.sin(b * x0))) / dx;
    return `${num(round2(A))}sin(${b}x) + ${num(mm)}x`;
  }
  // abs: quiebre entre el tirador y el objetivo
  const c = x0 + dx * rnd(0.2, 0.8), k = rnd(-1.2, 1.2);
  const mm = (dy - k * (Math.abs(tx - c) - Math.abs(x0 - c))) / dx;
  return `${num(k)}|${shift(c).replace(/^\((.*)\)$/, "$1")}| + ${num(mm)}x`;
}

export function botAim(state, shooter, levelId) {
  const lv = ROYALE_LEVELS[levelId] || ROYALE_LEVELS.medio;
  const me = state.players[shooter];
  const targets = state.players.map((p, i) => ({ p, i })).filter(({ p, i }) => i !== shooter && p.alive);
  let fallback = null;
  for (let t = 0; t < lv.tries; t++) {
    const { p } = pick(targets);
    // apunta con algo de error según el nivel
    const tx = p.x, ty = p.y + (Math.random() < lv.noise ? rnd(-4, 4) : 0);
    const text = candidate(me.x, me.y, tx, ty);
    let f;
    try { f = parse(text); } catch { continue; }
    const dir = tx > me.x ? 1 : -1;
    const sim = simulate(state, shooter, f, dir);
    fallback = fallback || { text, dir };
    if (sim.hit !== null) return { text, dir };
  }
  return fallback || { text: "0", dir: 1 };
}

// ---------- dibujo ----------

function makeCanvas(canvas) {
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0;
  const images = new Map();
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    W = canvas.clientWidth;
    H = W * FIELD.h / FIELD.w;
    canvas.style.height = H + "px";
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const sx = (x) => ((x + FIELD.w) / (2 * FIELD.w)) * W;
  const sy = (y) => ((FIELD.h - y) / (2 * FIELD.h)) * H;
  const unit = () => W / (2 * FIELD.w);

  function img(src) {
    if (!src) return null;
    if (!images.has(src)) { const i = new Image(); i.src = src; i.onload = () => redraw && redraw(); images.set(src, i); }
    const i = images.get(src);
    return i.complete && i.naturalWidth ? i : null;
  }
  let redraw = null;

  function draw(state, seats, extra = {}) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    // grilla
    ctx.lineWidth = 1;
    for (let i = -FIELD.w; i <= FIELD.w; i++) {
      ctx.strokeStyle = i === 0 ? "#9a9a9a" : i % 5 === 0 ? "#e0e0e0" : "#f2f2f2";
      const p = Math.round(sx(i)) + 0.5;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, H); ctx.stroke();
    }
    for (let i = -FIELD.h; i <= FIELD.h; i++) {
      ctx.strokeStyle = i === 0 ? "#9a9a9a" : i % 5 === 0 ? "#e0e0e0" : "#f2f2f2";
      const q = Math.round(sy(i)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, q); ctx.lineTo(W, q); ctx.stroke();
    }
    ctx.fillStyle = "#a0a0a0";
    ctx.font = "10px ui-monospace, Menlo, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (let i = -FIELD.w + 5; i < FIELD.w; i += 5) if (i) ctx.fillText(i, sx(i), sy(0) + 3);
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (let i = -FIELD.h + 5; i < FIELD.h; i += 5) if (i) ctx.fillText(i, sx(0) - 4, sy(i));

    // obstáculos
    for (const o of state.obstacles) {
      ctx.fillStyle = "#e4e4e0";
      ctx.strokeStyle = "#c9c9c4";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(sx(o.x), sy(o.y), o.r * unit(), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // trayectorias
    for (const t of extra.trails || []) {
      if (t.pts.length < 2) continue;
      ctx.strokeStyle = t.color;
      ctx.lineWidth = t.width || 2.2;
      ctx.setLineDash(t.dash || []);
      ctx.beginPath();
      t.pts.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
      ctx.stroke();
      ctx.setLineDash([]);
      if (t.end) {
        const [x, y] = t.pts[t.pts.length - 1];
        ctx.fillStyle = t.color;
        ctx.beginPath(); ctx.arc(sx(x), sy(y), 3, 0, Math.PI * 2); ctx.fill();
      }
    }

    // jugadores
    const r = Math.max(11, R_PLAYER * unit() * 1.15);
    state.players.forEach((p, i) => {
      if (p.hidden) return;
      const seat = seats[i];
      const X = sx(p.x), Y = sy(p.y);
      ctx.save();
      ctx.globalAlpha = p.alive ? 1 : 0.35;
      ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.closePath();
      ctx.fillStyle = "#ecece8"; ctx.fill();
      const im = img(seat.avatar);
      if (im) { ctx.save(); ctx.clip(); ctx.drawImage(im, X - r, Y - r, 2 * r, 2 * r); ctx.restore(); }
      else {
        ctx.fillStyle = "#555"; ctx.font = `600 ${Math.round(r)}px -apple-system, Arial, sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText((seat.name || "?").slice(0, 1).toUpperCase(), X, Y + 1);
      }
      ctx.lineWidth = extra.me === i ? 3.5 : 2.5;
      ctx.strokeStyle = COLORS[i % COLORS.length];
      ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      // vidas
      if (p.alive && p.maxLives > 1) {
        for (let k = 0; k < p.maxLives; k++) {
          ctx.fillStyle = k < p.lives ? COLORS[i % COLORS.length] : "#ddd";
          ctx.beginPath(); ctx.arc(X - (p.maxLives - 1) * 4 + k * 8, Y - r - 7, 2.6, 0, Math.PI * 2); ctx.fill();
        }
      }
      // nombre
      ctx.fillStyle = p.alive ? "#222" : "#999";
      ctx.font = `${extra.me === i ? 600 : 400} 11px -apple-system, Arial, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.fillText(extra.me === i ? "Vos" : seat.name, X, Y + r + 3);
      if (!p.alive) {
        ctx.strokeStyle = "#b3261e"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(X - r * 0.7, Y - r * 0.7); ctx.lineTo(X + r * 0.7, Y + r * 0.7);
        ctx.moveTo(X + r * 0.7, Y - r * 0.7); ctx.lineTo(X - r * 0.7, Y + r * 0.7); ctx.stroke();
      }
      if (extra.flash && extra.flash.includes(i)) {
        ctx.strokeStyle = "#b3261e"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(X, Y, r + 6, 0, Math.PI * 2); ctx.stroke();
      }
    });
  }
  return { resize, draw, setRedraw: (fn) => (redraw = fn) };
}

// ---------- partida ----------

// ctx: lo que presta game.js
//   show(screen), leave(msg), me(): { name, avatar, level }, chat: { on(send), off(), add(kind, name, text), sys(text) },
//   record({ won, kills, place, players }), lobby(opts), hostRoom, joinRoom
let C = null;
let G = null; // estado de la partida
let cv = null;

export function initRoyale(ctx) {
  C = ctx;
  cv = makeCanvas($("r-field"));
  cv.setRedraw(() => G && render());
  window.addEventListener("resize", () => { if (G && !$("royale").hidden) { cv.resize(); render(); } });

  $("r-eq").addEventListener("input", () => { if (G) { $("r-err").textContent = ""; preview(); } });
  $("r-eq").addEventListener("keydown", (e) => { if (e.key === "Enter") shoot(); });
  $("r-fire").onclick = () => shoot();
  for (const b of document.querySelectorAll("#r-dir button")) {
    b.onclick = () => { if (G) { G.dir = Number(b.dataset.dir); markDir(); preview(); } };
  }
  $("r-quit").onclick = () => leave();
  $("r-again").onclick = () => {
    if (!G) return;
    if (G.role === "guest") { $("r-end-status").textContent = "El anfitrión arranca la próxima."; return; }
    newGame();
  };
  // botones de la calculadora
  for (const b of document.querySelectorAll("#r-keys button")) {
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.onclick = () => insert($("r-eq"), b.dataset.k);
  }
}

function insert(input, tpl) {
  if (input.disabled) return;
  const a = input.selectionStart, z = input.selectionEnd, sel = input.value.slice(a, z);
  let text, caret;
  if (!tpl.includes("①")) { text = tpl; caret = text.length; }
  else if (sel) { text = tpl.replace("①", sel); caret = text.includes("②") ? text.indexOf("②") : text.length; text = text.replace("②", ""); }
  else { caret = tpl.indexOf("①"); text = tpl.replace("①", "").replace("②", ""); }
  input.setRangeText(text, a, z, "end");
  input.setSelectionRange(a + caret, a + caret);
  input.dispatchEvent(new Event("input"));
  input.focus();
}

function markDir() {
  for (const b of document.querySelectorAll("#r-dir button")) b.classList.toggle("on", Number(b.dataset.dir) === G.dir);
}

// ----- arranque -----

// Solo contra bots
export function startSolo(opts) {
  const me = C.me();
  G = baseGame("solo", opts);
  G.seats = [{ kind: "me", ...me }, ...botSeats(opts.bots, opts.level)];
  G.mySeat = 0;
  C.chat.on((text) => C.chat.add("me", me.name, text));
  newGame();
}

function botSeats(n, level) {
  const names = ["Ada", "Euler", "Gauss", "Noether", "Riemann", "Hipatia", "Fermat", "Leibniz"].sort(() => Math.random() - 0.5);
  return Array.from({ length: n }, (_, i) => ({ kind: "bot", name: `${names[i]} (bot)`, avatar: null, level }));
}

function baseGame(role, opts) {
  return { role, opts, seats: [], mySeat: 0, state: null, round: 0, dir: 1, aims: {}, links: new Map(), timer: null, kills: 0 };
}

// Anfitrión online
export async function hostRoyale(opts, code, link) {
  const me = C.me();
  G = baseGame("host", opts);
  G.seats = [{ kind: "me", ...me }];
  G.code = code;
  G.started = false;
  C.chat.on((text) => { C.chat.add("me", me.name, text); broadcast({ t: "r-chat", from: me.name, text }); });
  lobbyView();
  try {
    G.peer = await C.hostRoom(code, { max: 5, onGuest: (l) => addGuest(l) });
    $("lobby-status").textContent = "Esperando jugadores…";
  } catch (e) { leave(e.message); }
}

// Entra alguien: hasta que mande su perfil no se sabe si es nuevo o vuelve
function addGuest(link) {
  if (!G) return link.close();
  const seat = { kind: "pending", name: "Jugador", avatar: null, level: 1, link };
  bindSeat(seat, link);
  link.send({ t: "r-hello", code: G.code });
}

function bindSeat(seat, link) {
  link.onClose = () => dropSeat(seat, link);
  link.onMessage = (msg) => hostOnMessage(seat, msg);
}

function dropSeat(seat, link) {
  if (!G || seat.link !== link || seat.kind === "pending") return;
  seat.link = null;
  if (!G.started) {
    C.chat.sys(`${seat.name} se fue.`);
    G.seats = G.seats.filter((s) => s !== seat);
    lobbyView();
    broadcastLobby();
    return;
  }
  // en partida: se le guarda el lugar por si vuelve
  seat.kind = "away";
  C.chat.sys(`${seat.name} se desconectó. Puede volver.`);
  maybeReveal();
  renderPlayers();
  saveRoyale();
}

// Le manda todo a alguien que entra o vuelve a una partida en curso
function sendState(seat) {
  const i = G.seats.indexOf(seat);
  seat.link.send({ t: "r-start", seats: publicSeats(), you: i, opts: G.opts, state: G.state, round: G.round });
  if (G.phase === "aim") seat.link.send({ t: "r-round", n: G.round, state: G.state, ago: (Date.now() - G.started_at) / 1000 });
}

function hostOnMessage(seat, msg) {
  if (!msg || typeof msg !== "object" || !G) return;
  if (msg.t === "r-profile" && seat.kind === "pending") {
    const token = String(msg.token || "").slice(0, 64);
    const prev = token && G.seats.find((s) => s.token === token);
    if (prev) {
      // vuelve alguien que se había desconectado
      prev.link = seat.link;
      prev.kind = "remote";
      bindSeat(prev, prev.link);
      C.chat.sys(`${prev.name} volvió.`);
      if (G.started) sendState(prev);
      else { lobbyView(); broadcastLobby(); }
      renderPlayers();
      return;
    }
    if (G.started) { seat.link.send({ t: "full" }); setTimeout(() => seat.link && seat.link.close(), 300); return; }
    seat.kind = "remote";
    seat.token = token;
    G.seats.push(seat);
  }
  if (msg.t === "r-profile") {
    seat.name = String(msg.name || "").slice(0, 24).trim() || "Jugador";
    seat.avatar = safeAvatar(msg.avatar);
    seat.level = Math.max(1, Math.min(999, Number(msg.level) || 1));
    C.chat.sys(`${seat.name} entró.`);
    lobbyView();
    broadcastLobby();
  }
  if (msg.t === "r-aim" && msg.n === G.round && G.phase === "aim") {
    const i = G.seats.indexOf(seat);
    if (G.aims[i]) return;
    G.aims[i] = { text: String(msg.text || "").slice(0, 200), dir: msg.dir === -1 ? -1 : 1 };
    status();
    maybeReveal();
  }
  if (msg.t === "r-chat") {
    const text = String(msg.text || "").slice(0, 200).trim();
    if (!text) return;
    C.chat.add("them", seat.name, text);
    broadcast({ t: "r-chat", from: seat.name, text }, seat);
  }
}

const broadcast = (msg, except) => { for (const s of G.seats) if (s.kind === "remote" && s !== except && s.link) s.link.send(msg); };
const publicSeats = () => G.seats.map((s) => ({ name: s.name, avatar: s.avatar, level: s.level, bot: s.kind === "bot" }));
const broadcastLobby = () => broadcast({ t: "r-lobby", seats: publicSeats() });

function lobbyView() {
  const link = `${location.origin}${location.pathname}?sala=${G.code}`;
  C.lobby({
    title: `Battle royale · sala ${G.code}`,
    text: `Mandá el link. Entran hasta 5 amigos; los lugares que falten hasta ${G.opts.total} jugadores se llenan con bots.`,
    link,
  });
  const list = $("lobby-players");
  list.hidden = false;
  list.replaceChildren(...G.seats.map((s, i) => {
    const row = document.createElement("div");
    row.className = "lp";
    row.append(avatarEl(s.avatar, s.name, 28));
    const n = document.createElement("span");
    n.textContent = i === 0 ? `${s.name} (vos)` : s.name;
    row.append(n);
    return row;
  }));
  $("lobby-start").hidden = false;
  $("lobby-start").textContent = G.seats.length > 1 ? `Empezar con ${G.seats.length} ${G.seats.length === 1 ? "jugador" : "jugadores"}` : "Empezar contra bots";
  $("lobby-start").onclick = () => {
    G.started = true;
    const bots = Math.max(0, G.opts.total - G.seats.length);
    G.seats.push(...botSeats(bots, G.opts.level));
    newGame();
  };
}

// Invitado: el anfitrión mandó r-hello
export function joinRoyale(net, hello) {
  const me = C.me();
  G = baseGame("guest", {});
  G.net = net;
  G.code = hello.code;
  C.chat.on((text) => { C.chat.add("me", me.name, text); net.link.send({ t: "r-chat", text }); });
  net.link.onClose = guestReconnect;
  net.link.onMessage = guestOnMessage;
  net.link.send({ t: "r-profile", ...me, token: C.token() });
  C.lobby({ title: `Battle royale · sala ${hello.code}`, text: "Estás adentro. Esperando que el anfitrión arranque." });
  $("lobby-start").hidden = true;
}

// Se cortó: reintenta entrar a la misma sala durante un minuto
async function guestReconnect() {
  if (!G || G.role !== "guest" || G.reconnecting) return;
  G.reconnecting = true;
  const old = G.net && G.net.peer;
  if (G.net) G.net.link = null;
  setTimeout(() => old && old.destroy(), 100);
  const until = Date.now() + 60000;
  while (G && Date.now() < until) {
    C.banner("Se cortó la conexión. Reconectando…");
    try {
      const res = await C.joinRoom(G.code, { timeout: 8000 });
      if (!G) { res.peer.destroy(); return; }
      G.net = res;
      G.reconnecting = false;
      res.link.onClose = guestReconnect;
      res.link.onMessage = guestOnMessage;
      res.link.send({ t: "r-profile", ...C.me(), token: C.token() });
      C.banner("");
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  if (G) leave("No se pudo volver a la sala.");
}

function guestOnMessage(msg) {
  if (!msg || typeof msg !== "object" || !G) return;
  switch (msg.t) {
    case "r-lobby": {
      const list = $("lobby-players");
      list.hidden = false;
      list.replaceChildren(...(msg.seats || []).slice(0, 8).map((s) => {
        const row = document.createElement("div");
        row.className = "lp";
        row.append(avatarEl(safeAvatar(s.avatar), String(s.name || "?"), 28));
        const n = document.createElement("span");
        n.textContent = String(s.name || "?").slice(0, 24);
        row.append(n);
        return row;
      }));
      break;
    }
    case "r-start":
      G.seats = (msg.seats || []).map((s) => ({ name: String(s.name || "?").slice(0, 30), avatar: safeAvatar(s.avatar), level: Number(s.level) || 1, kind: s.bot ? "bot" : "remote" }));
      G.mySeat = msg.you;
      G.opts = msg.opts || {};
      G.state = sanitizeState(msg.state);
      G.round = Number(msg.round) || 0;
      showGame();
      break;
    case "r-round":
      if (msg.state) G.state = sanitizeState(msg.state);
      beginRound(Number(msg.n), Number(msg.ago) || 0);
      renderPlayers();
      break;
    case "r-reveal": if (msg.n === G.round) reveal(msg.aims || {}, msg.result); break;
    case "r-chat": {
      const text = String(msg.text || "").slice(0, 200).trim();
      if (text) C.chat.add("them", String(msg.from || "?").slice(0, 24), text);
      break;
    }
    case "full": leave("Esa partida ya empezó o está llena."); break;
    case "bye": leave("El anfitrión cerró la sala."); break;
  }
}

function sanitizeState(s) {
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return {
    players: (s.players || []).slice(0, 8).map((p) => ({ x: n(p.x), y: n(p.y), alive: !!p.alive, hidden: !!p.hidden, lives: n(p.lives), maxLives: n(p.maxLives) })),
    obstacles: (s.obstacles || []).slice(0, 30).map((o) => ({ x: n(o.x), y: n(o.y), r: Math.min(6, n(o.r)) })),
  };
}

// ----- partida (solo o anfitrión) -----

function newGame() {
  const field = makeField(G.seats.length);
  const lives = G.opts.lives || 1;
  G.state = {
    players: field.players.map((p) => ({ ...p, alive: true, lives, maxLives: lives })),
    obstacles: field.obstacles,
  };
  G.round = 0;
  G.kills = 0;
  G.order = [];
  if (G.role === "host") {
    G.seats.forEach((s, i) => {
      if (s.kind === "remote") s.link.send({ t: "r-start", seats: publicSeats(), you: i, opts: G.opts, state: G.state });
    });
  }
  showGame();
  setTimeout(() => nextRound(), 600);
}

function showGame() {
  C.show("royale");
  $("r-end").hidden = true;
  $("r-play").hidden = false;
  cv.resize();
  renderPlayers();
  render();
}

function nextRound() {
  if (!G) return;
  const n = G.round + 1;
  // todos cambian de lugar y aparecen obstáculos nuevos
  const field = makeField(G.seats.length);
  G.state.players.forEach((p, i) => {
    p.x = field.players[i].x;
    p.y = field.players[i].y;
    p.hidden = !p.alive;
  });
  G.state.obstacles = field.obstacles;
  if (G.role === "host") broadcast({ t: "r-round", n, state: G.state, ago: 0 });
  beginRound(n);
}

function beginRound(n, ago = 0) {
  G.round = n;
  G.phase = "aim";
  G.aims = {};
  G.trails = null;
  G.started_at = Date.now() - ago * 1000;
  const me = G.state.players[G.mySeat];
  const alive = me && me.alive;
  $("r-eq").value = "";
  $("r-eq").disabled = !alive;
  $("r-fire").disabled = !alive;
  $("r-err").textContent = alive ? "" : "Quedaste afuera. Mirá cómo sigue.";
  $("r-preview").innerHTML = "";
  // apunta hacia el lado donde hay más rivales
  if (alive) {
    const others = G.state.players.filter((p, i) => i !== G.mySeat && p.alive);
    G.dir = others.filter((p) => p.x > me.x).length >= others.length / 2 ? 1 : -1;
    markDir();
  }
  $("r-round").textContent = `Ronda ${n}`;
  if (G.role !== "guest") planBots();
  clearInterval(G.timer);
  G.timer = setInterval(tickRound, 100);
  tickRound();
  status();
  render();
  if (alive) $("r-eq").focus();
  saveRoyale();
}

function planBots() {
  G.botPlans = {};
  const time = G.opts.time || 45;
  G.seats.forEach((s, i) => {
    if (s.kind !== "bot" || !G.state.players[i].alive) return;
    const lv = ROYALE_LEVELS[s.level] || ROYALE_LEVELS.medio;
    G.botPlans[i] = { at: Math.min(time - 2, rnd(lv.time[0], lv.time[1])), aim: null };
  });
}

function tickRound() {
  if (!G || G.phase !== "aim") return;
  const time = G.opts.time || 45;
  const t = (Date.now() - G.started_at) / 1000;
  const left = Math.max(0, time - t);
  $("r-timer").textContent = `0:${String(Math.ceil(left)).padStart(2, "0")}`;
  $("r-timer").classList.toggle("low", left <= 10);
  if (G.role !== "guest") {
    for (const [i, plan] of Object.entries(G.botPlans)) {
      if (!G.aims[i] && t >= plan.at) {
        G.aims[i] = botAim(G.state, Number(i), G.seats[i].level);
        status();
      }
    }
  }
  if (left <= 0 && !G.aims[G.mySeat] && G.state.players[G.mySeat].alive) shoot(true);
  if (G.role !== "guest") {
    if (t >= time + (G.role === "host" ? GRACE : 0)) maybeReveal(true);
    else maybeReveal();
  }
}

// Mira: el principio de la trayectoria
function preview() {
  const v = $("r-eq").value;
  G.preview = null;
  if (!v.trim()) { $("r-preview").innerHTML = ""; render(); return; }
  try {
    const f = parse(v);
    $("r-preview").innerHTML = toHTML(v);
    $("r-preview").classList.remove("stale");
    G.preview = simulate(G.state, G.mySeat, f, G.dir, PREVIEW).pts;
  } catch {
    $("r-preview").classList.add("stale");
  }
  render();
}

function shoot(timeUp = false) {
  if (!G || G.phase !== "aim" || G.aims[G.mySeat]) return;
  const v = $("r-eq").value.trim();
  let ok = false;
  try { if (v) { parse(v); ok = true; } } catch (e) { if (!timeUp) { $("r-err").textContent = e.message; return; } }
  if (!ok && !timeUp) { $("r-err").textContent = "Escribí una función."; return; }
  const aim = { text: ok ? v : "", dir: G.dir };
  G.aims[G.mySeat] = aim;
  $("r-eq").disabled = true;
  $("r-fire").disabled = true;
  $("r-err").textContent = "Listo. Esperando a los demás…";
  if (G.role === "guest" && G.net && G.net.link) G.net.link.send({ t: "r-aim", n: G.round, ...aim });
  status();
  if (G.role !== "guest") maybeReveal();
}

function maybeReveal(force = false) {
  if (!G || G.phase !== "aim" || G.role === "guest") return;
  // los desconectados no traban la ronda
  const pending = G.state.players.some((p, i) => p.alive && G.seats[i].kind !== "away" && !G.aims[i]);
  if (pending && !force) return;
  // los que no tiraron, no tiran
  const aims = {};
  G.state.players.forEach((p, i) => { if (p.alive && G.aims[i]) aims[i] = G.aims[i]; });
  const result = resolve(aims);
  if (G.role === "host") broadcast({ t: "r-reveal", n: G.round, aims, result });
  reveal(aims, result);
}

// Todos los disparos salen a la vez, desde las posiciones del principio de la ronda
function resolve(aims) {
  const hits = [];
  for (const [i, aim] of Object.entries(aims)) {
    let f = null;
    try { f = aim.text ? parse(aim.text) : null; } catch {}
    if (!f) continue;
    const sim = simulate(G.state, Number(i), f, aim.dir);
    if (sim.hit !== null) hits.push([Number(i), sim.hit]);
  }
  const lives = G.state.players.map((p) => p.lives);
  for (const [, j] of hits) lives[j] = Math.max(0, lives[j] - 1);
  return { hits, lives };
}

function reveal(aims, result) {
  G.phase = "reveal";
  clearInterval(G.timer);
  G.preview = null;
  $("r-eq").disabled = true;
  $("r-fire").disabled = true;
  // trayectorias completas (con el estado de antes de los impactos)
  const trails = [];
  for (const [i, aim] of Object.entries(aims)) {
    let f = null;
    try { f = aim.text ? parse(aim.text) : null; } catch {}
    if (!f) continue;
    const sim = simulate(G.state, Number(i), f, aim.dir === -1 ? -1 : 1);
    trails.push({ pts: sim.pts, color: COLORS[i % COLORS.length], seat: Number(i), text: aim.text });
  }
  G.lastAims = aims;
  const t0 = performance.now();
  const anim = () => {
    if (!G || G.phase !== "reveal") return;
    const k = Math.min(1, (performance.now() - t0) / SHOT_MS);
    G.trails = trails.map((t) => ({ ...t, pts: t.pts.slice(0, Math.max(2, Math.floor(t.pts.length * k))), end: true }));
    render();
    if (k < 1) requestAnimationFrame(anim);
    else applyResult(result);
  };
  requestAnimationFrame(anim);
  renderPlayers(aims);
}

function applyResult(result) {
  const before = G.state.players.map((p) => p.alive);
  const livesBefore = G.state.players.map((p) => p.lives);
  const hitSeats = (result.hits || []).map(([, j]) => j);
  G.state.players.forEach((p, i) => {
    p.lives = Number(result.lives[i]) || 0;
    if (p.lives <= 0) p.alive = false;
  });
  // eliminaciones de esta ronda
  const out = G.state.players.map((p, i) => (before[i] && !p.alive ? i : -1)).filter((i) => i >= 0);
  // en orden: el que saca la última vida es el que elimina
  const running = before.map((alive, i) => (alive ? livesBefore[i] : 0));
  const name = (i) => (i === G.mySeat ? "Vos" : G.seats[i].name);
  for (const [shooter, target] of result.hits || []) {
    if (running[target] <= 0) { C.chat.sys(`${name(shooter)} también le pegó a ${name(target)}.`); continue; }
    running[target]--;
    if (running[target] === 0) {
      C.chat.sys(`${name(shooter)} eliminó a ${name(target)}.`);
      if (shooter === G.mySeat) G.kills++;
    } else C.chat.sys(`${name(shooter)} le pegó a ${name(target)}.`);
  }
  if (!result.hits || !result.hits.length) C.chat.sys("Nadie le pegó a nadie.");
  G.order.push(...out);
  render(hitSeats);
  renderPlayers(G.lastAims);

  const alive = G.state.players.map((p, i) => (p.alive ? i : -1)).filter((i) => i >= 0);
  saveRoyale();
  if (alive.length <= 1) return setTimeout(() => finish(alive), 1400);
  if (G.role !== "guest") setTimeout(() => nextRound(), 3200);
}

function finish(alive) {
  G.phase = "end";
  sessionStorage.removeItem(RSESSION);
  const winner = alive.length === 1 ? alive[0] : null;
  const won = winner === G.mySeat;
  // puesto: cuántos quedaron después que vos
  const outIndex = G.order.indexOf(G.mySeat);
  const place = won ? 1 : outIndex === -1 ? 1 : G.seats.length - outIndex;
  $("r-play").hidden = true;
  $("r-end").hidden = false;
  $("r-end-title").textContent = won ? "Último en pie." : winner === null ? "Nadie quedó en pie." : "Te eliminaron.";
  $("r-end-sub").textContent = winner === null
    ? "Los últimos se eliminaron entre ellos."
    : won ? `Ganaste el battle royale con ${G.kills} ${G.kills === 1 ? "eliminación" : "eliminaciones"}.`
      : `Ganó ${G.seats[winner].name}. Quedaste en el puesto ${place} de ${G.seats.length}, con ${G.kills} ${G.kills === 1 ? "eliminación" : "eliminaciones"}.`;
  $("r-again").hidden = G.role === "guest";
  $("r-end-status").textContent = G.role === "guest" ? "El anfitrión puede arrancar otra." : "";
  const xp = C.record({ won, kills: G.kills, place, players: G.seats.length });
  $("r-end-xp").textContent = `+${xp} de experiencia`;
}

function leave(msg = "") {
  sessionStorage.removeItem(RSESSION);
  C.banner("");
  if (G) {
    clearInterval(G.timer);
    if (G.role === "host") { broadcast({ t: "bye" }); const p = G.peer; setTimeout(() => p && p.destroy(), 200); }
    if (G.role === "guest" && G.net) { const p = G.net.peer; G.net.link.onClose = () => {}; setTimeout(() => p && p.destroy(), 100); }
  }
  G = null;
  $("lobby-players").hidden = true;
  $("lobby-start").hidden = true;
  C.chat.off();
  C.leave(msg);
}
export const leaveRoyale = leave;

const RSESSION = "duelo-royale";

function saveRoyale() {
  if (!G || G.role === "guest" || !G.state || G.phase === "end") return;
  const snap = {
    role: G.role, code: G.code, opts: G.opts, round: G.round, order: G.order, kills: G.kills, mySeat: G.mySeat,
    state: G.state,
    seats: G.seats.map((s) => ({ kind: s.kind === "remote" ? "away" : s.kind, name: s.name, avatar: s.avatar, level: s.level, token: s.token })),
  };
  try { sessionStorage.setItem(RSESSION, JSON.stringify(snap)); } catch {}
}

// Si recargaste en medio de un battle royale (solo o como anfitrión), sigue
export function restoreRoyale() {
  let s;
  try { s = JSON.parse(sessionStorage.getItem(RSESSION)); } catch { return false; }
  if (!s || !s.state || !["solo", "host"].includes(s.role)) return false;
  const me = C.me();
  G = baseGame(s.role, s.opts);
  Object.assign(G, { code: s.code, round: s.round, order: s.order || [], kills: s.kills || 0, mySeat: s.mySeat, state: s.state, started: true });
  G.seats = s.seats.map((x) => (x.kind === "me" ? { ...x, ...me, kind: "me" } : x));
  if (s.role === "solo") C.chat.on((text) => C.chat.add("me", me.name, text));
  else {
    C.chat.on((text) => { C.chat.add("me", me.name, text); broadcast({ t: "r-chat", from: me.name, text }); });
    C.hostRoom(s.code, { max: 5, retries: 12, onGuest: (l) => addGuest(l) })
      .then((peer) => { if (G) G.peer = peer; else peer.destroy(); })
      .catch((e) => leave(e.message));
    C.chat.sys("Volviste. Los demás se reconectan solos.");
  }
  showGame();
  setTimeout(() => nextRound(), 800);
  return true;
}
export const royaleActive = () => !!G;

// ----- vista -----

function render(flash) {
  if (!G || !G.state) return;
  const trails = [...(G.trails || [])];
  if (G.preview && G.preview.length > 1) {
    trails.push({ pts: G.preview, color: COLORS[G.mySeat % COLORS.length], dash: [5, 4], width: 2 });
  }
  cv.draw(G.state, G.seats, { me: G.mySeat, trails, flash });
}

function renderPlayers(aims = null) {
  const list = $("r-players");
  list.replaceChildren(...G.seats.map((s, i) => {
    const p = G.state.players[i];
    const row = document.createElement("div");
    row.className = "rp" + (p && !p.alive ? " out" : "");
    const av = avatarEl(s.avatar, s.name, 30);
    av.style.boxShadow = `0 0 0 2px #fff, 0 0 0 4px ${COLORS[i % COLORS.length]}`;
    row.append(av);
    const info = document.createElement("div");
    info.className = "rp-info";
    const n = document.createElement("b");
    n.textContent = i === G.mySeat ? `${s.name} (vos)` : s.name;
    const st = document.createElement("span");
    st.id = `rp-st-${i}`;
    if (aims && aims[i] && aims[i].text) {
      try { st.innerHTML = toHTML(aims[i].text) + (aims[i].dir === -1 ? " ←" : " →"); }
      catch { st.textContent = aims[i].text; }
    } else st.textContent = p && !p.alive ? "afuera" : "";
    info.append(n, st);
    row.append(info);
    return row;
  }));
}

function status() {
  if (!G || G.phase !== "aim") return;
  G.seats.forEach((s, i) => {
    const el = $(`rp-st-${i}`);
    if (!el) return;
    const p = G.state.players[i];
    if (!p.alive) el.textContent = "afuera";
    else if (G.role === "guest") el.textContent = "";
    else el.textContent = G.aims[i] ? "listo" : "apuntando…";
  });
  const alive = G.state.players.filter((p) => p.alive).length;
  $("r-alive").textContent = `Quedan ${alive} de ${G.seats.length}`;
}
