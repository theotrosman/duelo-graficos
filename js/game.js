import { parse, toHTML } from "./parser.js";
import { FAMILIES, byId, perturb } from "./families.js";
import { makePlot, accuracy, verticalOffset, VIEW } from "./plot.js";
import { rootsOf, pretty } from "./roots.js";
import { hostRoom, joinRoom, newCode, cleanCode } from "./net.js";
import { initRoyale, startSolo, hostRoyale, joinRoyale, leaveRoyale, royaleActive, restoreRoyale } from "./royale.js";
import {
  profile, save, displayName, levelOf, onChange, ACHIEVEMENTS, unlockedNow, check,
  recordRound, recordMatch, recordPractice, recordRoyale, readAvatar, safeAvatar, avatarEl, toast, randomName,
} from "./profile.js";

const $ = (id) => document.getElementById(id);

const LEVELS = [
  { id: "facil", name: "Fácil", desc: "Se equivoca seguido", perfect: 0.12, mag: 1.6, changes: 2, time: [28, 50] },
  { id: "medio", name: "Medio", desc: "Casi siempre cerca", perfect: 0.35, mag: 1, changes: 1, time: [18, 38] },
  { id: "dificil", name: "Difícil", desc: "Rápido y preciso", perfect: 0.62, mag: 0.6, changes: 1, time: [11, 26] },
  { id: "imposible", name: "Imposible", desc: "Casi nunca falla", perfect: 0.88, mag: 0.4, changes: 1, time: [6, 14] },
];
const TIMES = [45, 60, 90, 120];
const LIVES = [3, 4, 5];
const COLORS = { target: "#161616", given: "#a3a3a3", you: "#1d5bd6", opp: "#d2502a" };
const GRACE = 4; // segundos que el anfitrión espera la respuesta del rival después del tiempo
const INTRO = { calc: 3000, plain: 1400 }; // ms del cartel antes de cada ronda
const SOLVED = 98; // en práctica, desde qué precisión cuenta como resuelto

// Cuántos puntos de ventaja hacen falta para sacarle una vida al otro.
// Empieza generoso y se achica para que la partida termine.
const margin = (round) => Math.max(6, 25 - 2 * (round - 1));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tryParse = (text) => { try { return text ? parse(text) : null; } catch { return null; } };
// "a ; b" -> dos funciones (rondas de dos funciones)
const fnsOf = (text) => (text ? text.split(";").map((t) => tryParse(t.trim())).filter(Boolean) : []);
const math = (text) => text.split(";").map((t) => {
  try { return toHTML(t.trim()); } catch { return `<span class="mono">${esc(t.trim())}</span>`; }
}).join(`<span class="sep">y</span>`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fmtSecs = (s) => (s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------- configuración ----------

const saved = JSON.parse(localStorage.getItem("duelo-config") || "null");
const config = {
  mode: "bot", families: ["lineal", "cuadratica", "modulo", "raiz"], level: "medio", time: 60, lives: 3,
  rTotal: 4, rLives: 2, rTime: 45, ...saved,
};
config.families = config.families.filter((id) => byId[id]);

function renderSetup() {
  const box = (f) => `
    <label>
      <input type="checkbox" value="${f.id}" ${config.families.includes(f.id) ? "checked" : ""}>
      <span>${f.name}<small>${f.calc ? f.example : math(f.example)}</small></span>
    </label>`;
  $("families").innerHTML = FAMILIES.filter((f) => !f.calc).map(box).join("");
  $("calc-families").innerHTML = FAMILIES.filter((f) => f.calc).map(box).join("");
  $("levels").innerHTML = LEVELS.map((l) => `
    <label><input type="radio" name="level" value="${l.id}" ${config.level === l.id ? "checked" : ""}>
      ${l.name}<small>${l.desc}</small></label>`).join("");
  $("lives").innerHTML = LIVES.map((n) => `
    <label><input type="radio" name="lives" value="${n}" ${config.lives === n ? "checked" : ""}>${n} vidas</label>`).join("");
  $("times").innerHTML = TIMES.map((t) => `
    <label><input type="radio" name="time" value="${t}" ${config.time === t ? "checked" : ""}>${t} s</label>`).join("");
  const radios = (id, name, values, cur, label) => ($(id).innerHTML = values.map((v) => `
    <label><input type="radio" name="${name}" value="${v}" ${cur === v ? "checked" : ""}>${label(v)}</label>`).join(""));
  radios("r-total", "r-total", [3, 4, 5, 6], config.rTotal, (v) => `${v}`);
  radios("r-lives", "r-lives", [1, 2, 3], config.rLives, (v) => (v === 1 ? "1 vida" : `${v} vidas`));
  radios("r-time", "r-time", [30, 45, 60], config.rTime, (v) => `${v} s`);
  const modeInput = document.querySelector(`input[name=mode][value=${config.mode}]`) || document.querySelector("input[name=mode]");
  modeInput.checked = true;
  setupMode();
}

function setupMode() {
  const mode = document.querySelector("input[name=mode]:checked").value;
  $("levels-section").hidden = mode !== "bot" && mode !== "royale";
  $("levels-section").querySelector("h2").textContent = mode === "royale" ? "Nivel de los bots" : "Nivel del bot";
  $("rules-section").hidden = mode === "practice" || mode === "royale";
  $("families-section").hidden = mode === "royale";
  $("calc-families").parentElement.hidden = mode === "royale";
  $("royale-section").hidden = mode !== "royale";
  $("join-form").hidden = mode !== "online" && mode !== "royale";
  $("start-room").hidden = mode !== "royale";
  $("start").textContent = { bot: "Empezar duelo", online: "Crear sala", practice: "Empezar práctica", royale: "Jugar contra bots" }[mode];
}
document.querySelectorAll("input[name=mode]").forEach((i) => i.addEventListener("change", setupMode));

function readSetup() {
  config.mode = document.querySelector("input[name=mode]:checked").value;
  config.families = [...document.querySelectorAll("#setup input[type=checkbox]:checked")].map((i) => i.value);
  config.level = document.querySelector("input[name=level]:checked").value;
  config.lives = Number(document.querySelector("input[name=lives]:checked").value);
  config.time = Number(document.querySelector("input[name=time]:checked").value);
  config.rTotal = Number(document.querySelector("input[name=r-total]:checked").value);
  config.rLives = Number(document.querySelector("input[name=r-lives]:checked").value);
  config.rTime = Number(document.querySelector("input[name=r-time]:checked").value);
  localStorage.setItem("duelo-config", JSON.stringify(config));
}

const allBoxes = () => document.querySelectorAll("#setup input[type=checkbox]");
$("all").onclick = () => allBoxes().forEach((i) => (i.checked = true));
$("none").onclick = () => allBoxes().forEach((i) => (i.checked = false));

const royaleOpts = () => ({ total: config.rTotal, lives: config.rLives, time: config.rTime, level: config.level });

$("start-room").onclick = () => {
  readSetup();
  clearChat();
  hostRoyale(royaleOpts(), newCode());
};

$("start").onclick = () => {
  readSetup();
  if (config.mode === "royale") { clearChat(); startSolo({ ...royaleOpts(), bots: config.rTotal - 1 }); return; }
  if (!config.families.length) { $("setup-error").textContent = "Elegí al menos un tipo de función."; return; }
  $("setup-error").textContent = "";
  clearChat();
  if (config.mode === "online") return createRoom();
  mode = config.mode;
  startMatch(matchConfig());
  if (mode === "bot") botSay(pick(["Suerte.", "Dale, arrancamos.", "Vamos."]), 900);
};

$("join-form").onsubmit = (e) => {
  e.preventDefault();
  const code = cleanCode($("join-code").value);
  if (code) { clearChat(); enterRoom(code); }
};

// Lo que se comparte con el rival
const matchConfig = () => ({ families: config.families, time: config.time, lives: config.lives, level: config.level });

// ---------- perfil ----------

function renderMe() {
  const L = levelOf(profile.xp);
  $("me-avatar").replaceChildren(avatarEl(profile.avatar, displayName(), 28));
  $("me-name").textContent = displayName();
  $("me-level").textContent = `Nv ${L.level}`;
}
onChange(renderMe);

function renderProfile() {
  const L = levelOf(profile.xp);
  const s = profile.stats;
  $("prof-avatar").replaceChildren(avatarEl(profile.avatar, displayName(), 96));
  $("prof-remove").hidden = !profile.avatar;
  $("prof-name").value = profile.name;
  $("prof-level").textContent = `Nivel ${L.level}`;
  $("prof-xp").textContent = `${L.into} / ${L.need} para el nivel ${L.level + 1}`;
  $("prof-xpbar").style.width = (100 * L.into / L.need) + "%";

  const stat = (n, label) => `<div><b>${n}</b><span>${label}</span></div>`;
  $("prof-stats").innerHTML = [
    stat(s.matches, "partidas"),
    stat(s.wins, "victorias"),
    stat(s.matches ? Math.round(100 * s.wins / s.matches) + "%" : "—", "de victorias"),
    stat(s.bestStreak, "mejor racha"),
    stat(s.perfects, "rondas perfectas"),
    stat(s.rounds ? (s.accSum / s.rounds).toFixed(1) + "%" : "—", "precisión promedio"),
  ].join("");
  const b = s.botWins;
  $("prof-bots").textContent = `Victorias contra bots: fácil ${b.facil} · medio ${b.medio} · difícil ${b.dificil} · imposible ${b.imposible}. Online: ${s.onlineWins} de ${s.online}.`;

  $("prof-practice").innerHTML = FAMILIES.map((f) => {
    const p = profile.practice[f.id];
    return `<tr><td>${f.name}</td><td>${p ? p.solved : 0}</td><td>${p && p.best !== null ? fmtSecs(p.best) : "—"}</td><td>${p && p.solved ? fmtSecs(p.total / p.solved) : "—"}</td></tr>`;
  }).join("");

  const got = ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).length;
  $("prof-ach-title").textContent = `Logros · ${got} de ${ACHIEVEMENTS.length}`;
  $("prof-ach").innerHTML = ACHIEVEMENTS.map((a) => `
    <div class="ach ${profile.achievements[a.id] ? "on" : ""}">
      <span class="mark"></span><div><b>${a.name}</b><span>${a.desc}</span></div>
    </div>`).join("");
}

$("me").onclick = () => { renderProfile(); show("profile"); };
$("home").onclick = (e) => {
  e.preventDefault();
  const playing = (m && !m.ended && !$("match").hidden) || royaleActive() || !$("lobby").hidden;
  if (playing && !confirm("¿Salir de la partida?")) return;
  if (royaleActive()) return leaveRoyale();
  if (m || net) return leaveRoom();
  renderSetup();
  show("setup");
};
$("prof-random").onclick = () => {
  profile.name = randomName();
  save();
  renderMe();
  renderProfile();
};
$("prof-back").onclick = () => { renderSetup(); show("setup"); };
$("prof-name").addEventListener("input", (e) => {
  profile.name = e.target.value.slice(0, 24);
  save();
  renderMe();
});
$("prof-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    profile.avatar = await readAvatar(file);
    save();
    check();
    renderMe();
    renderProfile();
  } catch (err) { toast(err.message); }
  e.target.value = "";
});
$("prof-remove").onclick = () => { profile.avatar = null; save(); renderMe(); renderProfile(); };

// ---------- online ----------

let mode = "bot"; // "bot" | "host" | "guest" | "practice"
let net = null;   // { peer, link, opp: perfil del rival }

const online = () => mode === "host" || mode === "guest";

function leaveRoom(message = "") {
  if (net) {
    net.link && net.link.send({ t: "bye" });
    const peer = net.peer;
    net = null;
    setTimeout(() => peer && peer.destroy(), 200);
  }
  clearInterval(tick);
  clearTimeout(introTimer);
  clearTimeout(waitTimer);
  connBanner("");
  sessionStorage.removeItem(SESSION);
  history.replaceState(null, "", location.pathname);
  mode = "bot";
  m = null;
  renderSetup();
  show("setup");
  $("setup-error").textContent = message;
}

function lobby({ title, text, link = "", status = "" }) {
  $("lobby-title").textContent = title;
  $("lobby-text").textContent = text;
  $("lobby-share").hidden = !link;
  $("lobby-link").value = link;
  $("lobby-status").textContent = status;
  show("lobby");
}

async function createRoom(code = newCode(), restoring = false) {
  mode = "host";
  const link = `${location.origin}${location.pathname}?sala=${code}`;
  if (!restoring) lobby({ title: `Sala ${code}`, text: "Mandale este link a tu rival. La partida arranca sola cuando entre.", link, status: "Abriendo la sala…" });
  net = { peer: null, link: null, opp: null, code };
  try {
    const peer = await hostRoom(code, { onGuest: attachGuest, retries: restoring ? 12 : 0 });
    if (!net) { peer.destroy(); return; }
    net.peer = peer;
    if (!restoring) $("lobby-status").textContent = "Esperando que entre tu rival…";
  } catch (e) {
    leaveRoom(e.message);
  }
}

// Entra (o vuelve) el rival
function attachGuest(link) {
  if (!net) return link.close();
  if (net.link) net.link.close(); // conexión vieja
  net.link = link;
  clearTimeout(waitTimer);
  connBanner("");
  wire(link);
  if (!m) return startMatch(matchConfig());
  // vuelve a una partida en curso: le mando todo
  m.ready.opp = false;
  m.rematch.opp = false;
  const r = m.r;
  link.send({
    t: "resync", cfg: m.cfg,
    lives: { host: m.lives.you, guest: m.lives.opp },
    history: m.history, ended: !!m.ended,
    n: m.round, family: r ? r.family.id : null, params: r ? r.params : null,
    startedAgo: r ? (Date.now() - r.started) / 1000 : 0,
    guestText: r && r.opp ? r.opp.text : null,
    over: r ? r.over : false, hostText: r && r.over && r.you ? r.you.text : null,
  });
  if (r && !r.over && r.you) link.send({ t: "oppdone" });
}

async function enterRoom(code) {
  mode = "guest";
  lobby({ title: `Sala ${code}`, text: "Conectando con tu rival…" });
  net = { peer: null, link: null, opp: null, code };
  try {
    const res = await joinRoom(code);
    if (!net) { res.peer.destroy(); return; } // canceló mientras conectaba
    net = { ...res, opp: null, code };
    wire(res.link);
    $("lobby-text").textContent = "Conectado. Esperando que arranque la partida…";
  } catch (e) {
    leaveRoom(e.message);
  }
}

$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("lobby-link").value); $("copy").textContent = "Copiado"; }
  catch { $("lobby-link").select(); }
  setTimeout(() => ($("copy").textContent = "Copiar link"), 1500);
};
$("lobby-cancel").onclick = () => (royaleActive() ? leaveRoyale() : leaveRoom());

function wire(link) {
  link.onClose = () => {
    if (!net || net.link !== link) return;
    net.link = null;
    if (mode === "host") waitForGuest();
    else if (mode === "guest") reconnect();
  };
  link.onMessage = (msg) => {
    if (!msg || typeof msg !== "object") return;
    const r = m && m.r;
    switch (msg.t) {
      // la sala es de battle royale: se encarga royale.js
      case "r-hello": {
        const n = net;
        net = null;
        mode = "royale";
        joinRoyale(n, { code: cleanCode(String(msg.code || "")) });
        break;
      }
      // anfitrión -> invitado
      case "start": startMatch(msg.cfg); break;
      case "resync": resync(msg); break;
      case "round": if (byId[msg.family]) beginRound(byId[msg.family], msg.params, msg.n); break;
      case "oppdone":
        if (r && !r.over) $("opp-status").textContent = `${oppName()} ya respondió.`;
        break;
      case "result":
        if (r && msg.n === m.round) {
          const text = String(msg.text || "").slice(0, 300);
          r.opp = { text, fns: fnsOf(text) };
          if (!r.you) r.you = { text: "", fns: [], at: m.cfg.time };
          endRound(msg.lives);
        }
        break;
      case "full": leaveRoom("Esa sala ya tiene dos jugadores."); break;
      // invitado -> anfitrión
      case "submit":
        if (r && msg.n === m.round && !r.over && !r.opp) {
          const text = String(msg.text || "").slice(0, 300);
          r.opp = { text, fns: fnsOf(text) };
          if (!r.you) $("opp-status").textContent = `${oppName()} ya respondió.`;
          saveSession();
          maybeEnd();
        }
        break;
      // los dos
      case "profile":
        net.opp = {
          name: String(msg.name || "").slice(0, 24).trim() || "Rival",
          avatar: safeAvatar(msg.avatar),
          level: Math.max(1, Math.min(999, Number(msg.level) || 1)),
        };
        sysMsg(`${net.opp.name} está en la sala.`);
        if (m) setPlayers();
        break;
      case "chat": {
        const text = String(msg.text || "").slice(0, 200).trim();
        if (text) addMsg("them", oppName(), text);
        break;
      }
      case "ready":
        if (!m) break;
        m.ready.opp = true;
        if (!m.ready.you && !$("result").hidden) $("opp-status").textContent = `${oppName()} ya está listo.`;
        maybeNext();
        break;
      case "rematch":
        if (!m) break;
        m.rematch.opp = true;
        $("end-status").textContent = `${oppName()} quiere la revancha.`;
        maybeRematch();
        break;
      case "bye": leaveRoom("Tu rival se fue de la sala."); break;
    }
  };
  link.send({ t: "profile", name: displayName(), avatar: profile.avatar, level: levelOf(profile.xp).level });
}

const send = (msg) => { if (net && net.link) net.link.send(msg); };

// ---------- cortes de conexión ----------

const WAIT = 60; // segundos que se espera a que vuelva el otro
let waitTimer = null;

function connBanner(text) {
  $("conn").textContent = text;
  $("conn").hidden = !text;
}

// Anfitrión: la sala sigue abierta; si el rival no vuelve en un minuto, se termina
function waitForGuest() {
  const until = Date.now() + WAIT * 1000;
  const step = () => {
    if (!net || net.link) return;
    const left = Math.ceil((until - Date.now()) / 1000);
    if (left <= 0) return leaveRoom(`${oppName() === "Tu rival" ? "Tu rival" : oppName()} no volvió.`);
    connBanner(`${oppName() === "Tu rival" ? "Tu rival" : oppName()} se desconectó. Esperando que vuelva… ${left} s`);
    waitTimer = setTimeout(step, 1000);
  };
  step();
}

// Invitado: reintenta entrar a la misma sala
async function reconnect() {
  const code = net.code;
  const until = Date.now() + WAIT * 1000;
  const old = net.peer;
  setTimeout(() => old && old.destroy(), 100);
  while (net && !net.link && Date.now() < until) {
    connBanner("Se cortó la conexión. Reconectando…");
    try {
      const res = await joinRoom(code, { timeout: 8000 });
      if (!net) { res.peer.destroy(); return; }
      net.peer = res.peer;
      net.link = res.link;
      connBanner("");
      wire(res.link);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  if (net && !net.link) leaveRoom("No se pudo volver a la sala.");
}

// Invitado: el anfitrión manda el estado completo de la partida
function resync(msg) {
  if (!msg.cfg || !Array.isArray(msg.cfg.families)) return;
  const cfg = { ...msg.cfg, families: msg.cfg.families.filter((id) => byId[id]) };
  initMatch(cfg);
  m.lives = { you: Number(msg.lives && msg.lives.guest) || 0, opp: Number(msg.lives && msg.lives.host) || 0 };
  m.history = (Array.isArray(msg.history) ? msg.history : []).slice(0, 200).map((h) => ({
    round: Number(h.round) || 0, prefix: String(h.prefix || ""), answer: String(h.answer || ""), plusC: String(h.plusC || ""),
    youAcc: Number(h.oppAcc) || 0, oppAcc: Number(h.youAcc) || 0,
    loser: h.loser === "you" ? "opp" : h.loser === "opp" ? "you" : null,
  }));
  updateLives();
  if (msg.ended) { endMatch(); return; }
  const family = byId[msg.family];
  if (!family) return;
  const n = Number(msg.n);
  m.round = n - 1;
  const memo = readMemo(n);
  let mine = msg.guestText != null ? String(msg.guestText).slice(0, 300) : null;
  // el anfitrión no llegó a recibir lo que mandé: se lo mando de nuevo
  if (mine == null && memo.sent && !msg.over) {
    mine = String(memo.sent.text).slice(0, 300);
    send({ t: "submit", text: mine, n });
  }
  beginRound(family, msg.params, n, {
    started: Date.now() - (Number(msg.startedAgo) || 0) * 1000,
    typed: memo.typed,
    you: mine != null ? { text: mine, at: 0 } : null,
    opp: msg.over && msg.hostText != null ? { text: String(msg.hostText).slice(0, 300) } : null,
    over: !!msg.over, hostLives: msg.lives,
  });
}

// ---------- sesión (para no perder la partida si recargás) ----------

const SESSION = "duelo-sesion";

// El invitado no guarda la partida (la tiene el anfitrión), pero sí lo que
// escribió y mandó, para no perderlo si recarga o si recarga el anfitrión.
function guestMemo(patch) {
  if (!net || !m) return;
  let memo = {};
  try { memo = JSON.parse(sessionStorage.getItem("duelo-invitado")) || {}; } catch {}
  if (memo.code !== net.code || memo.n !== m.round) memo = { code: net.code, n: m.round };
  Object.assign(memo, patch);
  try { sessionStorage.setItem("duelo-invitado", JSON.stringify(memo)); } catch {}
}
function readMemo(n) {
  try {
    const memo = JSON.parse(sessionStorage.getItem("duelo-invitado"));
    return memo && net && memo.code === net.code && memo.n === n ? memo : {};
  } catch { return {}; }
}

function saveSession() {
  if (mode === "guest" && m && m.r) guestMemo({ typed: [$("eq").value, $("eq2").value] });
  if (!m || !["bot", "practice", "host"].includes(mode)) return;
  const r = m.r;
  const snap = {
    mode, code: net && net.code, opp: net && net.opp,
    m: { cfg: m.cfg, lives: m.lives, round: m.round, history: m.history, lastFamily: m.lastFamily, xp: m.xp, solved: m.solved, ended: !!m.ended },
    r: r ? {
      family: r.family.id, params: r.params, n: m.round, started: r.started,
      you: r.you ? { text: r.you.text, at: r.you.at } : null,
      opp: mode === "host" && r.opp ? { text: r.opp.text } : null,
      over: r.over, tries: r.tries, warned: r.warned,
      botParams: r.botPlan && r.botPlan.params, botAt: r.botPlan && r.botPlan.at,
      typed: [$("eq").value, $("eq2").value],
    } : null,
  };
  try { sessionStorage.setItem(SESSION, JSON.stringify(snap)); } catch {}
}

function restoreSession() {
  let s;
  try { s = JSON.parse(sessionStorage.getItem(SESSION)); } catch { return false; }
  if (!s || !s.m || !["bot", "practice", "host"].includes(s.mode)) return false;
  mode = s.mode;
  if (mode === "host") {
    createRoom(s.code, true);
    if (s.opp) net.opp = s.opp;
  }
  initMatch(s.m.cfg);
  Object.assign(m, { lives: s.m.lives, history: s.m.history, lastFamily: s.m.lastFamily, xp: s.m.xp, solved: s.m.solved, ended: s.m.ended });
  m.round = s.m.round;
  updateLives();
  $("practice-count").textContent = `${m.solved} ${m.solved === 1 ? "resuelto" : "resueltos"}`;
  if (mode === "host") waitForGuest();
  if (m.ended) { endMatch(); return true; }
  const family = s.r && byId[s.r.family];
  if (family) {
    m.round = s.r.n - 1;
    beginRound(family, s.r.params, s.r.n, s.r);
  } else nextRound();
  return true;
}

// ---------- partida ----------

const plot = makePlot($("plot"));
let m = null; // estado de la partida
let tick = null;
let introTimer = null;

function show(screen) {
  for (const id of ["setup", "lobby", "match", "end", "profile", "royale"]) $(id).hidden = id !== screen;
  $("quit").hidden = screen !== "match";
  $("me").hidden = screen === "match" || screen === "royale";
  if (screen === "match") plot.resize();
  // el chat va donde se está jugando, y no en práctica
  const chat = $("chat");
  const duelChat = m && mode !== "practice" && (screen === "match" || screen === "end");
  chat.hidden = !(duelChat || (royaleSend && (screen === "royale" || screen === "lobby")));
  const slot = { match: "chat-slot-match", end: "chat-slot-end", royale: "chat-slot-royale", lobby: "chat-slot-lobby" }[screen];
  if (slot) $(slot).append(chat);
}

const oppName = () => (mode === "bot" ? "El bot" : (net && net.opp && net.opp.name) || "Tu rival");

function setPlayers() {
  const L = levelOf(profile.xp);
  $("av-you").replaceChildren(avatarEl(profile.avatar, displayName(), 42));
  $("name-you").textContent = displayName();
  $("lvl-you").textContent = `Nv ${L.level}`;
  let name, avatar = null, lvl;
  if (mode === "bot") { name = `Bot ${m.level.name.toLowerCase()}`; lvl = m.level.name; }
  else if (net && net.opp) { name = net.opp.name; avatar = net.opp.avatar; lvl = `Nv ${net.opp.level}`; }
  else { name = "Rival"; lvl = ""; }
  $("av-opp").replaceChildren(avatarEl(avatar, name === "Rival" ? "?" : name, 42));
  $("opp-name").textContent = name;
  $("lvl-opp").textContent = lvl;
  $("lvl-opp").hidden = !lvl;
  for (const id of ["r-opp-name", "h-opp"]) $(id).textContent = name;
}

function startMatch(cfg) {
  initMatch(cfg);
  if (mode === "host") send({ t: "start", cfg });
  if (mode !== "guest") nextRound();
}

function initMatch(cfg) {
  const level = LEVELS.find((l) => l.id === cfg.level) || LEVELS[1];
  m = {
    cfg, level,
    lives: { you: cfg.lives, opp: cfg.lives },
    round: 0, history: [], lastFamily: null, xp: 0, solved: 0,
    ready: { you: false, opp: false }, rematch: { you: false, opp: false },
  };
  unlockedNow.length = 0;
  const practice = mode === "practice";
  $("side-opp").hidden = practice;
  $("side-practice").hidden = !practice;
  $("lives-you").hidden = practice;
  $("r-opp-row").hidden = practice;
  $("giveup").hidden = !practice;
  $("practice-count").textContent = "0 resueltos";
  setPlayers();
  $("end-status").textContent = "";
  updateLives();
  show("match");
}

// Que la curva se vea bien dentro del cuadro
function visibleEnough(f, min = 60) {
  let inside = 0;
  for (let i = 0; i <= 200; i++) {
    let y;
    try { y = f(-VIEW + (2 * VIEW * i) / 200); } catch { y = NaN; }
    if (Number.isFinite(y) && Math.abs(y) < VIEW - 0.5) inside++;
  }
  return inside > min;
}
const targetsOf = (family, params) => (family.double ? family.f(params) : [family.f(params)]);

// Bot, práctica y anfitrión eligen la función de la ronda
function nextRound() {
  let pool = m.cfg.families.map((id) => byId[id]);
  if (pool.length > 1) pool = pool.filter((f) => f.id !== m.lastFamily);
  const family = pick(pool);

  let params;
  for (let tries = 0; tries < 40; tries++) {
    params = family.gen();
    const ok = targetsOf(family, params).every((f) => visibleEnough(f, family.calc ? 40 : family.double ? 45 : 60)) &&
      (!family.given || visibleEnough(family.given(params), 40));
    if (ok) break;
  }
  const n = m.round + 1;
  if (mode === "host") send({ t: "round", family: family.id, params, n });
  beginRound(family, params, n);
}

// saved: estado de la ronda para retomarla (recarga, reconexión)
function beginRound(family, params, n, saved = null) {
  m.round = n;
  m.lastFamily = family.id;
  m.ready = { you: false, opp: false };

  // el reloj arranca cuando se va el cartel de presentación
  const introMs = family.calc ? INTRO.calc : INTRO.plain;
  m.r = {
    family, params, targets: targetsOf(family, params),
    given: family.given ? family.given(params) : null,
    you: null, opp: null, started: saved ? saved.started : Date.now() + introMs, over: false,
    margin: margin(n), tries: saved ? saved.tries || 0 : 0, warned: saved ? saved.warned : undefined,
  };

  if (mode === "bot") {
    // Lo que va a contestar el bot, y cuándo
    const lv = m.level;
    const p = saved && saved.botParams ? saved.botParams
      : Math.random() < lv.perfect ? { ...params }
        : perturb(family, params, lv.mag, Math.random() < 0.5 ? lv.changes : Math.max(1, lv.changes - 1));
    m.r.botPlan = {
      text: family.text(p), fns: targetsOf(family, p), params: p,
      at: saved && saved.botAt ? saved.botAt : Math.min(m.cfg.time - 2, lv.time[0] + Math.random() * (lv.time[1] - lv.time[0])),
    };
  }

  $("round-label").textContent = mode === "practice"
    ? `Gráfico ${n}`
    : `Ronda ${n} · pierde vida con ${m.r.margin}+ de diferencia`;
  $("family-label").textContent = family.calc ? family.title : family.name;
  $("family-label").classList.toggle("calc", !!family.calc);
  const givenHTML = family.given ? `<span class="lab">f(x) =</span> ${math(family.givenText(params))}` : "";
  if (family.given) {
    $("given").innerHTML = `
      <p class="task">${family.prompt}</p>
      <div>${givenHTML}</div>
      <div class="legend">
        <span><i class="lg-given"></i>f(x), el dato</span>
        <span><i class="lg-you"></i>tu ${family.prefix.replace(" =", "")}</span>
      </div>`;
    $("given").hidden = false;
  } else {
    $("given").hidden = true;
  }

  // cartel de presentación
  clearTimeout(introTimer);
  $("intro-round").textContent = mode === "practice" ? `Gráfico ${n}` : `Ronda ${n}`;
  $("intro-title").textContent = family.calc ? family.title : family.name;
  $("intro-text").textContent = family.calc ? family.prompt
    : family.double ? "Hay dos curvas: escribí las dos ecuaciones." : "Escribí la ecuación de la curva.";
  $("intro-given").innerHTML = givenHTML;
  const introLeft = m.r.started - Date.now();
  $("intro").classList.remove("out");
  $("intro").hidden = introLeft <= 0;
  introTimer = setTimeout(() => {
    $("intro").classList.add("out");
    introTimer = setTimeout(() => ($("intro").hidden = true), 250);
    if (!m || m.r.over || m.r.you) return;
    setInputs(true);
    $("eq").focus();
  }, Math.max(0, introLeft));

  $("eq-prefix").textContent = family.double ? "y₁ =" : family.prefix || "y =";
  $("eq2-wrap").hidden = !family.double;
  for (const id of ["eq", "eq2"]) $(id).value = "";
  for (const id of ["preview", "preview2"]) $(id).innerHTML = "";
  setInputs(false);
  $("eq-error").textContent = "";
  $("eq-error").classList.remove("practice-ok");
  $("play").hidden = false;
  $("result").hidden = true;
  $("opp-status").textContent = mode === "bot" ? "El bot está pensando…"
    : mode === "practice" ? "" : `${oppName()} está escribiendo…`;
  show("match");

  if (saved) {
    // lo que tenías escrito
    (saved.typed || []).forEach((v, i) => { const el = $(i ? "eq2" : "eq"); el.value = v || ""; el.dispatchEvent(new Event("input")); });
    if (saved.you) {
      m.r.you = { text: saved.you.text, fns: fnsOf(saved.you.text), at: saved.you.at };
      setInputs(false);
      $("opp-status").textContent = "Enviado. Esperando…";
    }
    if (saved.opp) {
      m.r.opp = { text: saved.opp.text, fns: fnsOf(saved.opp.text) };
      if (!saved.over) $("opp-status").textContent = `${oppName()} ya respondió.`;
    }
    if (saved.over) {
      if (mode === "practice") { nextRound(); return; }
      if (mode === "bot") m.r.opp = m.r.botPlan;
      if (!m.r.you) m.r.you = { text: "", fns: [], at: m.cfg.time };
      if (!m.r.opp) m.r.opp = { text: "", fns: [] };
      m.r.applied = true; // ya se contó: solo se muestra
      endRound(saved.hostLives);
      return;
    }
  }
  draw();

  clearInterval(tick);
  tick = setInterval(onTick, 100);
  onTick();
  saveSession();
}

function setInputs(on) {
  for (const id of ["eq", "eq2", "submit", "giveup"]) $(id).disabled = !on;
}

function elapsed() { return (Date.now() - m.r.started) / 1000; }

function onTick() {
  const r = m.r;
  if (r.over) return;
  const t = elapsed();
  if (mode === "practice") {
    $("timer").textContent = fmtSecs(Math.max(0, t));
    $("timer").classList.remove("low");
    return;
  }
  const left = Math.max(0, Math.min(m.cfg.time, m.cfg.time - t));
  const s = Math.ceil(left);
  $("timer").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  $("timer").classList.toggle("low", left <= 10);

  if (mode === "bot" && !r.opp && t >= r.botPlan.at) {
    r.opp = r.botPlan;
    $("opp-status").textContent = `El bot respondió a los ${Math.round(r.botPlan.at)} s.`;
    maybeEnd();
  }
  if (left <= 0 && !r.you) submit(true);
  // el anfitrión no espera para siempre a un rival que no contesta
  if (mode === "host" && !r.opp && t >= m.cfg.time + GRACE) {
    r.opp = { text: "", fns: [] };
    maybeEnd();
  }
}

// Lo que hay escrito ahora. complete: se puede mandar.
function currentGuess() {
  const double = m.r.family.double;
  const raw = double ? [$("eq").value, $("eq2").value] : [$("eq").value];
  const parts = [];
  let err = "";
  for (const v of raw) {
    if (!v.trim()) continue;
    try { parts.push({ text: v.trim(), f: parse(v) }); }
    catch (e) { err = err || e.message; }
  }
  return {
    fns: parts.map((p) => p.f),
    text: parts.map((p) => p.text).join(" ; "),
    complete: parts.length === raw.length && !err,
    err: err || (double && parts.length < 2 ? "Faltan las dos funciones." : ""),
  };
}

function draw() {
  if (!m || !m.r) return;
  const r = m.r;
  plot.grid();
  if (r.family.mirror) plot.curve((x) => x, "#cfcfcf", 1.5, [4, 4]);
  if (r.given) plot.curve(r.given, COLORS.given, 2.5, [8, 6]);
  if (r.over || !r.given) for (const f of r.targets) plot.curve(f, COLORS.target, 3);
  if (r.over) {
    for (const f of (r.opp && r.opp.shown) || []) plot.curve(f, COLORS.opp, 2, [7, 5]);
    for (const f of (r.you && r.you.shown) || []) plot.curve(f, COLORS.you, 2);
  } else {
    for (const f of r.you ? r.you.fns : currentGuess().fns) plot.curve(f, COLORS.you, 2);
  }
  drawRoots();
}

let lastEq = "eq"; // dónde escriben los botones
for (const [id, prev] of [["eq", "preview"], ["eq2", "preview2"]]) {
  $(id).addEventListener("focus", () => (lastEq = id));
  $(id).addEventListener("input", () => {
    if (!m || !m.r || m.r.you || m.r.over) return;
    $("eq-error").textContent = "";
    const v = $(id).value;
    if (!v.trim()) $(prev).innerHTML = "";
    else {
      try { $(prev).innerHTML = toHTML(v); $(prev).classList.remove("stale"); }
      catch { $(prev).classList.add("stale"); } // deja la última que se pudo leer
    }
    draw();
    saveSession();
  });
  $(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (id === "eq" && m.r.family.double && !$("eq2").value.trim()) $("eq2").focus();
      else submit();
    }
    if (e.key === "Tab") {
      // Tab salta al próximo hueco: del numerador al denominador, o afuera del paréntesis
      const input = e.target, s = input.value, c = input.selectionEnd;
      const j = s.indexOf(")", c);
      if (j === -1) return;
      e.preventDefault();
      const pos = s.slice(j, j + 3) === ")/(" ? j + 3 : j + 1;
      input.setSelectionRange(pos, pos);
    }
  });
}
$("submit").onclick = () => submit();

// Botones: ① es donde queda el cursor (o lo seleccionado), ② el siguiente hueco
document.querySelectorAll(".keys button").forEach((b) => {
  b.addEventListener("mousedown", (e) => e.preventDefault()); // no robar el foco
  b.onclick = () => {
    const input = $(lastEq);
    if (input.disabled) return;
    const tpl = b.dataset.k;
    const a = input.selectionStart, z = input.selectionEnd;
    const sel = input.value.slice(a, z);
    let text, caret;
    if (!tpl.includes("①")) { text = tpl; caret = text.length; }
    else if (sel) {
      text = tpl.replace("①", sel);
      caret = text.includes("②") ? text.indexOf("②") : text.length;
      text = text.replace("②", "");
    } else {
      caret = tpl.indexOf("①");
      text = tpl.replace("①", "").replace("②", "");
    }
    input.setRangeText(text, a, z, "end");
    input.setSelectionRange(a + caret, a + caret);
    input.dispatchEvent(new Event("input"));
    input.focus();
  };
});

// timeUp: se terminó el tiempo y se manda lo que haya (aunque esté vacío o mal)
function submit(timeUp = false) {
  const r = m.r;
  if (r.you || r.over) return;
  const g = currentGuess();
  if (!g.complete && !timeUp) { $("eq-error").textContent = g.err || "Escribí una función."; return; }
  // escribir la misma f(x) que te dan es un error de lectura, no una respuesta
  // avisa una vez; si mandás lo mismo de nuevo, se manda igual
  if (!timeUp && r.given && r.warned !== g.text && accuracy(r.given, g.fns[0]) >= 97 && accuracy(r.targets[0], r.given) < 90) {
    r.warned = g.text;
    $("eq-error").textContent = `Tu curva es casi igual a la f(x) que te dan, y te piden ${r.family.what}. Si igual la querés mandar, tocá Enviar de nuevo.`;
    return;
  }
  if (mode === "practice") return practiceTry(g);

  r.you = { fns: g.fns, text: g.text, at: Math.max(0, elapsed()) };
  setInputs(false);
  saveSession();
  if (mode === "guest") {
    guestMemo({ sent: { n: m.round, text: g.text } });
    send({ t: "submit", text: g.text, n: m.round });
  }
  if (mode === "host") send({ t: "oppdone" });
  if (!r.opp) $("opp-status").textContent = mode === "bot" ? "Enviado. Esperando al bot…" : `Enviado. Esperando a ${oppName().toLowerCase() === "tu rival" ? "tu rival" : oppName()}…`;
  maybeEnd();
}

function maybeEnd() {
  if ((mode === "bot" || mode === "host") && m.r.you && m.r.opp) endRound();
}

// Puntaje de una respuesta. En integrales se acomoda la constante;
// con dos funciones, se prueba en los dos órdenes.
function score(fns) {
  const r = m.r;
  if (!fns || !fns.length) return { acc: 0, shown: [] };
  const opts = { lenient: r.family.lenient };
  if (r.family.double) {
    const [t1, t2] = r.targets;
    const [g1, g2] = fns;
    const A = (t, g) => (g ? accuracy(t, g, opts) : 0);
    const acc = Math.max((A(t1, g1) + A(t2, g2)) / 2, (A(t1, g2) + A(t2, g1)) / 2);
    return { acc: Math.round(acc * 10) / 10, shown: fns };
  }
  let g = fns[0];
  if (r.family.shiftFree) {
    const f = g, off = verticalOffset(r.targets[0], f);
    g = (x) => f(x) - off;
  }
  return { acc: accuracy(r.targets[0], g, opts), shown: [g] };
}

// ---------- práctica ----------

function practiceTry(g) {
  const r = m.r;
  r.tries++;
  const { acc, shown } = score(g.fns);
  if (acc < SOLVED) {
    $("eq-error").classList.remove("practice-ok");
    $("eq-error").textContent = `${acc.toFixed(1)}%. Te falta un poco, seguí probando.`;
    return;
  }
  const secs = Math.max(0.1, elapsed());
  r.you = { fns: g.fns, text: g.text, shown, at: secs };
  const { best, isBest } = recordPractice(r.family.id, secs, FAMILIES.map((f) => f.id));
  m.solved++;
  $("practice-count").textContent = `${m.solved} ${m.solved === 1 ? "resuelto" : "resueltos"}`;
  practiceReveal(acc, isBest
    ? `Resuelto en ${fmtSecs(secs)}. Récord en ${r.family.name}.`
    : `Resuelto en ${fmtSecs(secs)}. Tu récord en ${r.family.name}: ${fmtSecs(best)}.`, "+5 de experiencia");
}

$("giveup").onclick = () => {
  if (mode !== "practice" || m.r.over) return;
  m.r.you = { fns: [], text: "", shown: [] };
  practiceReveal(null, "No cuenta como resuelto.", "");
};

function practiceReveal(acc, text, xpText) {
  const r = m.r;
  r.over = true;
  clearInterval(tick);
  const answer = r.family.text(r.params);
  const note = r.family.note ? r.family.note(r.params) : "";
  $("r-answer").innerHTML = math(answer) + (r.family.shiftFree ? " + C" : "") + (note ? ` <span class="note">${note}</span>` : "");
  $("r-you").innerHTML = r.you.text ? math(r.you.text) : `<span class="note">sin respuesta</span>`;
  $("r-you-acc").textContent = acc === null ? "" : `${acc.toFixed(1)}%`;
  $("r-damage").textContent = text + (r.tries > 1 ? ` ${r.tries} intentos.` : "");
  $("r-xp").textContent = xpText;
  $("next").textContent = "Siguiente gráfico";
  $("next").disabled = false;
  $("play").hidden = true;
  $("result").hidden = false;
  draw();
  $("next").focus();
}

// ---------- fin de ronda ----------

// hostLives: en el invitado, las vidas que manda el anfitrión (manda él)
function endRound(hostLives) {
  const r = m.r;
  if (r.over) return;
  r.over = true;
  clearInterval(tick);

  const you = score(r.you && r.you.fns);
  const opp = score(r.opp && r.opp.fns);
  r.you.shown = you.shown;
  r.opp.shown = opp.shown;
  const diff = Math.abs(you.acc - opp.acc);

  let loser = null;
  if (diff >= r.margin) loser = you.acc > opp.acc ? "opp" : "you";
  // si la ronda se está retomando (recarga o reconexión) ya se contó: solo se muestra
  const fresh = !r.applied;
  r.applied = true;
  if (hostLives) {
    m.lives = { you: Number(hostLives.guest) || 0, opp: Number(hostLives.host) || 0 };
  } else if (loser && fresh) {
    m.lives[loser]--;
  }
  if (mode === "host" && fresh) {
    send({ t: "result", n: m.round, text: r.you.text, lives: { host: m.lives.you, guest: m.lives.opp } });
  }

  const xp = fresh ? recordRound({ acc: you.acc, family: r.family.id, at: r.you.at ?? m.cfg.time }) : 0;
  m.xp += xp;

  const answer = r.family.text(r.params);
  const note = r.family.note ? r.family.note(r.params) : "";
  const plusC = r.family.shiftFree ? " + C" : "";
  if (fresh) m.history.push({ round: m.round, prefix: r.family.double ? "" : r.family.prefix || "y =", answer, plusC, youAcc: you.acc, oppAcc: opp.acc, loser });

  const blank = `<span class="note">sin respuesta</span>`;
  $("r-answer").innerHTML = math(answer) + plusC + (note ? ` <span class="note">${note}</span>` : "");
  $("r-you").innerHTML = r.you.text ? math(r.you.text) : blank;
  $("r-you-acc").textContent = `${you.acc.toFixed(1)}%`;
  $("r-opp").innerHTML = r.opp.text ? math(r.opp.text) : blank;
  $("r-opp-acc").textContent = `${opp.acc.toFixed(1)}%`;
  const d = diff.toFixed(1);
  const them = oppName();
  const perfect = you.acc >= 100 ? "Ronda perfecta. " : "";
  $("r-damage").textContent = perfect + (!loser
    ? `Diferencia de ${d}. Hacían falta ${r.margin} para perder una vida: nadie pierde.`
    : loser === "opp"
      ? `Le sacaste ${d} de ventaja: ${them === "El bot" ? "el bot" : them} pierde una vida.`
      : `${them} te sacó ${d} de ventaja: perdés una vida.`);
  $("r-xp").textContent = xp ? `+${xp} de experiencia` : "";

  const finished = m.lives.you <= 0 || m.lives.opp <= 0;
  $("next").textContent = finished ? "Ver resultado" : "Siguiente ronda";
  $("next").disabled = false;
  $("play").hidden = true;
  $("result").hidden = false;
  $("opp-status").textContent = "";
  updateLives();
  draw();
  $("next").focus();

  saveSession();
  if (mode === "bot" && !finished && fresh) {
    if (loser === "you" && Math.random() < 0.5) botSay(pick(["Fácil.", "Esa la tenía.", "Más rápido la próxima.", "Uno menos."]));
    if (loser === "opp" && Math.random() < 0.5) botSay(pick(["Bien ahí.", "Uh, esa me la ganaste.", "Buena.", "Ok, ok."]));
  }
}

function updateLives() {
  for (const who of ["you", "opp"]) {
    $(`lives-${who}`).innerHTML = Array.from({ length: m.cfg.lives }, (_, i) =>
      `<span class="life ${i < m.lives[who] ? "on" : ""}"></span>`).join("");
  }
}

$("next").onclick = () => {
  if (mode === "practice") return nextRound();
  if (m.lives.you <= 0 || m.lives.opp <= 0) return endMatch();
  if (mode === "bot") return nextRound();
  // online: arranca cuando los dos están listos
  m.ready.you = true;
  send({ t: "ready" });
  $("next").disabled = true;
  $("opp-status").textContent = `Esperando a ${oppName() === "Tu rival" ? "tu rival" : oppName()}…`;
  maybeNext();
};

function maybeNext() {
  if (mode === "host" && m.ready.you && m.ready.opp) nextRound();
}

function endMatch() {
  const won = m.lives.opp <= 0;
  const name = oppName();
  const rondas = plural(m.round, "ronda", "rondas");
  const who = mode === "bot" ? `al bot ${m.level.name.toLowerCase()}` : name === "Tu rival" ? "a tu rival" : `a ${name}`;
  const whoS = mode === "bot" ? `El bot ${m.level.name.toLowerCase()}` : name;
  $("end-title").textContent = won ? "Ganaste." : "Perdiste.";
  $("end-sub").textContent = won
    ? `Le ganaste ${who} en ${rondas}, con ${plural(m.lives.you, "vida", "vidas")} de sobra.`
    : `${whoS} te ganó en ${rondas}. Le quedaban ${plural(m.lives.opp, "vida", "vidas")}.`;
  $("history").innerHTML = m.history.map((h) => `
    <tr>
      <td>${h.round}</td>
      <td>${h.prefix ? `<span class="note">${esc(h.prefix)}</span> ` : ""}${math(String(h.answer))}${esc(h.plusC || "")}</td>
      <td class="${h.loser === "opp" ? "win" : ""}">${(Number(h.youAcc) || 0).toFixed(1)}%</td>
      <td class="${h.loser === "you" ? "win" : ""}">${(Number(h.oppAcc) || 0).toFixed(1)}%</td>
      <td class="note">${h.loser ? (h.loser === "you" ? "perdiste una vida" : "perdió una vida") : ""}</td>
    </tr>`).join("");

  const before = levelOf(profile.xp).level;
  if (!m.ended) {
    m.ended = true;
    const matchXp = recordMatch({ won, online: online(), level: m.level.id, livesLeft: m.lives.you, livesTotal: m.cfg.lives });
    m.xp += matchXp;
  }
  const L = levelOf(profile.xp);
  const news = unlockedNow.map((id) => ACHIEVEMENTS.find((a) => a.id === id)).filter(Boolean);
  $("end-xp").innerHTML = `
    <div class="prof-level"><span>Nivel ${L.level}${L.level > before ? " · subiste de nivel" : ""}</span><span class="note">+${m.xp} de experiencia</span></div>
    <div class="xpbar"><div style="width:${100 * L.into / L.need}%"></div></div>
    ${news.length ? `<p class="new">Logros nuevos: ${news.map((a) => `<b>${a.name}</b>`).join(", ")}</p>` : ""}`;

  if (m.rematch.opp) $("end-status").textContent = `${name} quiere la revancha.`;
  show("end");
  saveSession();
  if (mode === "bot") botSay(won ? pick(["gg. La próxima no te la dejo.", "gg, bien jugado."]) : pick(["gg.", "gg, otra?"]));
}

$("again").onclick = () => {
  if (mode === "bot") { startMatch(m.cfg); return; }
  m.rematch.you = true;
  send({ t: "rematch" });
  $("end-status").textContent = m.rematch.opp ? "Arrancando…" : "Esperando que acepte la revancha…";
  maybeRematch();
};

function maybeRematch() {
  if (mode === "host" && m.rematch.you && m.rematch.opp) startMatch(m.cfg);
}

$("config").onclick = () => leaveRoom();
$("quit").onclick = () => leaveRoom();

// ---------- chat ----------

function addMsg(kind, name, text) {
  const row = document.createElement("div");
  row.className = `msg ${kind}`;
  if (name) { const b = document.createElement("b"); b.textContent = name; row.append(b); }
  const span = document.createElement("span");
  span.textContent = text;
  row.append(span);
  $("chat-log").append(row);
  $("chat-log").scrollTop = $("chat-log").scrollHeight;
}
const sysMsg = (text) => addMsg("sys", "", text);
function clearChat() { $("chat-log").replaceChildren(); }

let royaleSend = null; // en el battle royale, el chat lo maneja royale.js

function sendChat(text) {
  text = text.trim().slice(0, 200);
  if (text && royaleSend) return royaleSend(text);
  if (!text || !m) return;
  addMsg("me", displayName(), text);
  if (online() && net && net.link) send({ t: "chat", text });
  if (mode === "bot" && Math.random() < 0.5) {
    botSay(pick(["jaja", "Concentrate en el gráfico.", "Ya vas a ver.", "Puede ser.", "Mmm."]), 1300);
  }
}

function botSay(text, delay = 700 + Math.random() * 900) {
  setTimeout(() => {
    if (mode === "bot" && m) addMsg("them", `Bot ${m.level.name.toLowerCase()}`, text);
  }, delay);
}

$("chat-form").onsubmit = (e) => {
  e.preventDefault();
  sendChat($("chat-in").value);
  $("chat-in").value = "";
};
document.querySelectorAll(".quick button").forEach((b) => (b.onclick = () => sendChat(b.dataset.say)));

// ---------- calculadora de raíces ----------

let toolRoots = [];

function runTool() {
  const v = $("tool-in").value;
  toolRoots = [];
  if (!v.trim()) { $("tool-out").textContent = ""; }
  else {
    try {
      toolRoots = rootsOf(v);
      $("tool-out").innerHTML = toolRoots.length
        ? `${toolRoots.length === 1 ? "Raíz" : "Raíces"}: ` + toolRoots.map((x) => `<span class="mono">x = ${pretty(x)}</span>`).join(", ")
        : "No tiene raíces entre −50 y 50.";
    } catch (e) {
      $("tool-out").textContent = e.message;
    }
  }
  draw();
}

function drawRoots() {
  if (!$("tool").open) return;
  for (const x of toolRoots) plot.dot(x, 0, "#161616");
}

$("tool-in").addEventListener("input", runTool);
$("tool").addEventListener("toggle", draw);

window.addEventListener("resize", () => { if (m && m.r && !$("match").hidden) { plot.resize(); draw(); } });

// ---------- battle royale ----------

initRoyale({
  show,
  leave: (msg) => { royaleSend = null; leaveRoom(msg); },
  me: () => ({ name: displayName(), avatar: profile.avatar, level: levelOf(profile.xp).level }),
  chat: {
    on: (send) => { royaleSend = send; },
    off: () => { royaleSend = null; },
    add: addMsg,
    sys: sysMsg,
  },
  record: recordRoyale,
  lobby,
  hostRoom,
  joinRoom,
  banner: (t) => connBanner(t),
  token: () => {
    let t = sessionStorage.getItem("duelo-token");
    if (!t) { t = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem("duelo-token", t); }
    return t;
  },
});
$("r-leave").onclick = () => leaveRoyale();

// ---------- inicio ----------

check();
renderMe();
renderSetup();
const sala = new URLSearchParams(location.search).get("sala");
if (sala) enterRoom(cleanCode(sala));
else if (!restoreRoyale() && !restoreSession()) show("setup");
