import { parse, toHTML } from "./parser.js";
import { FAMILIES, byId, perturb } from "./families.js";
import { makePlot, accuracy, verticalOffset, VIEW } from "./plot.js";
import { rootsOf, pretty } from "./roots.js";
import { hostRoom, joinRoom, newCode, cleanCode } from "./net.js";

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
const GRACE = 4;
const INTRO = { calc: 3000, plain: 1400 }; // ms del cartel antes de cada ronda // segundos que el anfitrión espera la respuesta del rival después del tiempo

// Cuántos puntos de ventaja hacen falta para sacarle una vida al otro.
// Empieza generoso y se achica para que la partida termine.
const margin = (round) => Math.max(6, 25 - 2 * (round - 1));

const math = (text) => { try { return toHTML(text); } catch { return `<span class="mono">${text}</span>`; } };
const tryParse = (text) => { try { return text ? parse(text) : null; } catch { return null; } };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- configuración ----------

const saved = JSON.parse(localStorage.getItem("duelo-config") || "null");
const config = { mode: "bot", families: ["lineal", "cuadratica", "modulo", "raiz"], level: "medio", time: 60, lives: 3, ...saved };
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
  document.querySelector(`input[name=mode][value=${config.mode}]`).checked = true;
  setupMode();
}

function setupMode() {
  const online = document.querySelector("input[name=mode]:checked").value === "online";
  $("levels-section").hidden = online;
  $("join-form").hidden = !online;
  $("start").textContent = online ? "Crear sala" : "Empezar duelo";
}
document.querySelectorAll("input[name=mode]").forEach((i) => i.addEventListener("change", setupMode));

function readSetup() {
  config.mode = document.querySelector("input[name=mode]:checked").value;
  config.families = [...document.querySelectorAll("#setup input[type=checkbox]:checked")].map((i) => i.value);
  config.level = document.querySelector("input[name=level]:checked").value;
  config.lives = Number(document.querySelector("input[name=lives]:checked").value);
  config.time = Number(document.querySelector("input[name=time]:checked").value);
  localStorage.setItem("duelo-config", JSON.stringify(config));
}

const allBoxes = () => document.querySelectorAll("#setup input[type=checkbox]");
$("all").onclick = () => allBoxes().forEach((i) => (i.checked = true));
$("none").onclick = () => allBoxes().forEach((i) => (i.checked = false));

$("start").onclick = () => {
  readSetup();
  if (!config.families.length) { $("setup-error").textContent = "Elegí al menos un tipo de función."; return; }
  $("setup-error").textContent = "";
  if (config.mode === "online") createRoom();
  else { mode = "bot"; startMatch(matchConfig()); }
};

$("join-form").onsubmit = (e) => {
  e.preventDefault();
  const code = cleanCode($("join-code").value);
  if (code) enterRoom(code);
};

// Lo que se comparte con el rival: no incluye el modo ni el nivel del bot
const matchConfig = () => ({ families: config.families, time: config.time, lives: config.lives, level: config.level });

// ---------- online ----------

let mode = "bot"; // "bot" | "host" | "guest"
let net = null;   // { peer, link }

function leaveRoom(message = "") {
  if (net) {
    net.link && net.link.send({ t: "bye" });
    const peer = net.peer;
    net = null;
    setTimeout(() => peer && peer.destroy(), 200);
  }
  clearInterval(tick);
  clearTimeout(introTimer);
  history.replaceState(null, "", location.pathname);
  mode = "bot";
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

async function createRoom() {
  mode = "host";
  const code = newCode();
  const link = `${location.origin}${location.pathname}?sala=${code}`;
  lobby({ title: `Sala ${code}`, text: "Mandale este link a tu rival. La partida arranca sola cuando entre.", link, status: "Abriendo la sala…" });
  try {
    const peer = await hostRoom(code, {
      onGuest: (link) => {
        net.link = link;
        wire(link);
        startMatch(matchConfig());
      },
      onError: (msg) => { if (mode === "host") leaveRoom(msg); },
    });
    net = { peer, link: null };
    $("lobby-status").textContent = "Esperando que entre tu rival…";
  } catch (e) {
    leaveRoom(e.message);
  }
}

async function enterRoom(code) {
  mode = "guest";
  lobby({ title: `Sala ${code}`, text: "Conectando con tu rival…" });
  net = { peer: null, link: null };
  try {
    const res = await joinRoom(code, { onError: (msg) => { if (mode === "guest") leaveRoom(msg); } });
    if (!net) { res.peer.destroy(); return; } // canceló mientras conectaba
    net = res;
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
$("lobby-cancel").onclick = () => leaveRoom();

function wire(link) {
  link.onClose = () => { if (net) leaveRoom("Tu rival se fue de la sala."); };
  link.onMessage = (msg) => {
    const r = m && m.r;
    switch (msg.t) {
      // anfitrión -> invitado
      case "start": startMatch(msg.cfg); break;
      case "round": beginRound(byId[msg.family], msg.params, msg.n); break;
      case "oppdone":
        if (r && !r.over) $("opp-status").textContent = "Tu rival ya respondió.";
        break;
      case "result":
        if (r && msg.n === m.round) {
          r.opp = { text: msg.text, f: tryParse(msg.text) };
          if (!r.you) r.you = { text: $("eq").value.trim(), f: null };
          endRound(msg.lives);
        }
        break;
      case "full": leaveRoom("Esa sala ya tiene dos jugadores."); break;
      // invitado -> anfitrión
      case "submit":
        if (r && msg.n === m.round && !r.over && !r.opp) {
          r.opp = { text: msg.text, f: tryParse(msg.text) };
          if (!r.you) $("opp-status").textContent = "Tu rival ya respondió.";
          maybeEnd();
        }
        break;
      // los dos
      case "ready":
        m.ready.opp = true;
        if (!m.ready.you && !$("result").hidden) $("opp-status").textContent = "Tu rival ya está listo.";
        maybeNext();
        break;
      case "rematch":
        m.rematch.opp = true;
        $("end-status").textContent = "Tu rival quiere la revancha.";
        maybeRematch();
        break;
      case "bye": leaveRoom("Tu rival se fue de la sala."); break;
    }
  };
}

// ---------- partida ----------

const plot = makePlot($("plot"));
let m = null; // estado de la partida
let tick = null;
let introTimer = null;

function show(screen) {
  for (const id of ["setup", "lobby", "match", "end"]) $(id).hidden = id !== screen;
  $("quit").hidden = screen !== "match";
  if (screen === "match") plot.resize();
}

function startMatch(cfg) {
  const level = LEVELS.find((l) => l.id === cfg.level) || LEVELS[1];
  const oppName = mode === "bot" ? `Bot ${level.name.toLowerCase()}` : "Rival";
  m = {
    cfg, level, oppName,
    lives: { you: cfg.lives, opp: cfg.lives },
    round: 0, history: [], lastFamily: null,
    ready: { you: false, opp: false }, rematch: { you: false, opp: false },
  };
  for (const id of ["opp-name", "r-opp-name", "h-opp"]) $(id).textContent = oppName;
  $("end-status").textContent = "";
  updateLives();
  show("match");
  if (mode === "host") net.link.send({ t: "start", cfg });
  if (mode !== "guest") nextRound();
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

// Bot y anfitrión eligen la función de la ronda
function nextRound() {
  let pool = m.cfg.families.map((id) => byId[id]);
  if (pool.length > 1) pool = pool.filter((f) => f.id !== m.lastFamily);
  const family = pool[Math.floor(Math.random() * pool.length)];

  let params;
  for (let tries = 0; tries < 40; tries++) {
    params = family.gen();
    const ok = visibleEnough(family.f(params), family.calc ? 40 : 60) &&
      (!family.given || visibleEnough(family.given(params), 40));
    if (ok) break;
  }
  const n = m.round + 1;
  if (mode === "host") net.link.send({ t: "round", family: family.id, params, n });
  beginRound(family, params, n);
}

function beginRound(family, params, n) {
  m.round = n;
  m.lastFamily = family.id;
  m.ready = { you: false, opp: false };

  // el reloj arranca cuando se va el cartel de presentación
  const introMs = family.calc ? INTRO.calc : INTRO.plain;
  m.r = {
    family, params, target: family.f(params),
    given: family.given ? family.given(params) : null,
    you: null, opp: null, started: performance.now() + introMs, over: false,
    margin: margin(n),
  };

  if (mode === "bot") {
    // Lo que va a contestar el bot, y cuándo
    const lv = m.level;
    const p = Math.random() < lv.perfect ? { ...params }
      : perturb(family, params, lv.mag, Math.random() < 0.5 ? lv.changes : Math.max(1, lv.changes - 1));
    m.r.botPlan = {
      text: family.text(p), f: family.f(p),
      at: Math.min(m.cfg.time - 2, lv.time[0] + Math.random() * (lv.time[1] - lv.time[0])),
    };
  }

  $("round-label").textContent = `Ronda ${n} · pierde vida con ${m.r.margin}+ de diferencia`;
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
  $("intro-round").textContent = `Ronda ${n}`;
  $("intro-title").textContent = family.calc ? family.title : family.name;
  $("intro-text").textContent = family.calc ? family.prompt : "Escribí la ecuación de la curva.";
  $("intro-given").innerHTML = givenHTML;
  $("intro").classList.remove("out");
  $("intro").hidden = false;
  introTimer = setTimeout(() => {
    $("intro").classList.add("out");
    introTimer = setTimeout(() => ($("intro").hidden = true), 250);
    if (m.r.over || m.r.you) return;
    $("eq").disabled = false;
    $("submit").disabled = false;
    $("eq").focus();
  }, introMs);
  $("eq-prefix").textContent = family.prefix || "y =";
  $("eq").value = "";
  $("eq").disabled = true;
  $("submit").disabled = true;
  $("eq-error").textContent = "";
  $("preview").innerHTML = "";
  $("play").hidden = false;
  $("result").hidden = true;
  $("opp-status").textContent = mode === "bot" ? "El bot está pensando…" : "Tu rival está escribiendo…";
  show("match");
  draw();

  clearInterval(tick);
  tick = setInterval(onTick, 100);
  onTick();
}

function elapsed() { return (performance.now() - m.r.started) / 1000; }

function onTick() {
  const r = m.r;
  if (r.over) return;
  const t = elapsed();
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
    r.opp = { text: "", f: null };
    maybeEnd();
  }
}

function currentGuess() {
  const v = $("eq").value;
  if (!v.trim()) return { f: null, err: "" };
  try { return { f: parse(v), err: "" }; }
  catch (e) { return { f: null, err: e.message }; }
}

function draw() {
  const r = m.r;
  plot.grid();
  if (r.family.mirror) plot.curve((x) => x, "#cfcfcf", 1.5, [4, 4]);
  if (r.given) plot.curve(r.given, COLORS.given, 2.5, [8, 6]);
  if (r.over || !r.given) plot.curve(r.target, COLORS.target, 3);
  if (r.over) {
    plot.curve(r.opp && r.opp.shown, COLORS.opp, 2, [7, 5]);
    plot.curve(r.you && r.you.shown, COLORS.you, 2);
  } else {
    plot.curve(r.you ? r.you.f : currentGuess().f, COLORS.you, 2);
  }
  drawRoots();
}

$("eq").addEventListener("input", () => {
  if (!m || !m.r || m.r.you || m.r.over) return;
  $("eq-error").textContent = "";
  const v = $("eq").value;
  if (!v.trim()) $("preview").innerHTML = "";
  else {
    try { $("preview").innerHTML = toHTML(v); $("preview").classList.remove("stale"); }
    catch { $("preview").classList.add("stale"); } // deja la última que se pudo leer
  }
  draw();
});

$("eq").addEventListener("keydown", (e) => {
  if (e.key === "Enter") submit();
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
$("submit").onclick = () => submit();

// Botones: ① es donde queda el cursor (o lo seleccionado), ② el siguiente hueco
document.querySelectorAll(".keys button").forEach((b) => {
  b.addEventListener("mousedown", (e) => e.preventDefault()); // no robar el foco
  b.onclick = () => {
    const input = $("eq");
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
  if (!g.f && !timeUp) { $("eq-error").textContent = g.err || "Escribí una función."; return; }
  // escribir la misma f(x) que te dan es un error de lectura, no una respuesta
  if (g.f && !timeUp && r.given && accuracy(r.given, g.f) >= 97 && accuracy(r.target, r.given) < 90) {
    $("eq-error").textContent = `Esa es la f(x) que te dan. Te piden ${r.family.what}.`;
    return;
  }
  const text = g.f ? $("eq").value.trim() : "";
  r.you = { f: g.f, text };
  $("eq").disabled = true;
  $("submit").disabled = true;
  if (mode === "guest") net.link.send({ t: "submit", text, n: m.round });
  if (mode === "host") net.link.send({ t: "oppdone" });
  if (!r.opp) $("opp-status").textContent = mode === "bot" ? "Enviado. Esperando al bot…" : "Enviado. Esperando a tu rival…";
  maybeEnd();
}

function maybeEnd() {
  if (mode !== "guest" && m.r.you && m.r.opp) endRound();
}

// Puntaje de una respuesta. En integrales se acomoda la constante.
function score(f) {
  const r = m.r;
  if (!f) return { acc: 0, shown: null };
  let g = f;
  if (r.family.shiftFree) {
    const off = verticalOffset(r.target, f);
    g = (x) => f(x) - off;
  }
  return { acc: accuracy(r.target, g, { lenient: r.family.lenient }), shown: g };
}

// hostLives: en el invitado, las vidas que manda el anfitrión (manda él)
function endRound(hostLives) {
  const r = m.r;
  if (r.over) return;
  r.over = true;
  clearInterval(tick);

  const you = score(r.you && r.you.f);
  const opp = score(r.opp && r.opp.f);
  r.you.shown = you.shown;
  r.opp.shown = opp.shown;
  const diff = Math.abs(you.acc - opp.acc);

  let loser = null;
  if (diff >= r.margin) loser = you.acc > opp.acc ? "opp" : "you";
  if (hostLives) {
    m.lives = { you: hostLives.guest, opp: hostLives.host };
  } else if (loser) {
    m.lives[loser]--;
  }
  if (mode === "host") {
    net.link.send({ t: "result", n: m.round, text: r.you.text, lives: { host: m.lives.you, guest: m.lives.opp } });
  }

  const answer = r.family.text(r.params);
  const note = r.family.note ? r.family.note(r.params) : "";
  const plusC = r.family.shiftFree ? " + C" : "";
  m.history.push({ round: m.round, prefix: r.family.prefix || "y =", answer, plusC, youAcc: you.acc, oppAcc: opp.acc, loser });

  const blank = `<span class="note">sin respuesta</span>`;
  $("r-answer").innerHTML = math(answer) + plusC + (note ? ` <span class="note">${note}</span>` : "");
  $("r-you").innerHTML = r.you.text ? math(r.you.text) : blank;
  $("r-you-acc").textContent = `${you.acc.toFixed(1)}%`;
  $("r-opp").innerHTML = r.opp.text ? math(r.opp.text) : blank;
  $("r-opp-acc").textContent = `${opp.acc.toFixed(1)}%`;
  const d = diff.toFixed(1);
  const them = mode === "bot" ? "el bot" : "tu rival";
  $("r-damage").textContent = !loser
    ? `Diferencia de ${d}. Hacían falta ${r.margin} para perder una vida: nadie pierde.`
    : loser === "opp"
      ? `Le sacaste ${d} de ventaja: ${them} pierde una vida.`
      : `${them[0].toUpperCase() + them.slice(1)} te sacó ${d} de ventaja: perdés una vida.`;

  const finished = m.lives.you <= 0 || m.lives.opp <= 0;
  $("next").textContent = finished ? "Ver resultado" : "Siguiente ronda";
  $("next").disabled = false;
  $("play").hidden = true;
  $("result").hidden = false;
  $("opp-status").textContent = "";
  updateLives();
  draw();
  $("next").focus();
}

function updateLives() {
  for (const who of ["you", "opp"]) {
    $(`lives-${who}`).innerHTML = Array.from({ length: m.cfg.lives }, (_, i) =>
      `<span class="life ${i < m.lives[who] ? "on" : ""}"></span>`).join("");
  }
}

$("next").onclick = () => {
  if (m.lives.you <= 0 || m.lives.opp <= 0) return endMatch();
  if (mode === "bot") return nextRound();
  // online: arranca cuando los dos están listos
  m.ready.you = true;
  net.link.send({ t: "ready" });
  $("next").disabled = true;
  $("opp-status").textContent = "Esperando a tu rival…";
  maybeNext();
};

function maybeNext() {
  if (mode === "host" && m.ready.you && m.ready.opp) nextRound();
}

function endMatch() {
  const won = m.lives.opp <= 0;
  const who = mode === "bot" ? `al bot ${m.level.name.toLowerCase()}` : "a tu rival";
  const whoS = mode === "bot" ? `El bot ${m.level.name.toLowerCase()}` : "Tu rival";
  const rondas = plural(m.round, "ronda", "rondas");
  $("end-title").textContent = won ? "Ganaste." : "Perdiste.";
  $("end-sub").textContent = won
    ? `Le ganaste ${who} en ${rondas}, con ${plural(m.lives.you, "vida", "vidas")} de sobra.`
    : `${whoS} te ganó en ${rondas}. Le quedaban ${plural(m.lives.opp, "vida", "vidas")}.`;
  $("history").innerHTML = m.history.map((h) => `
    <tr>
      <td>${h.round}</td>
      <td><span class="note">${h.prefix}</span> ${math(h.answer)}${h.plusC}</td>
      <td class="${h.loser === "opp" ? "win" : ""}">${h.youAcc.toFixed(1)}%</td>
      <td class="${h.loser === "you" ? "win" : ""}">${h.oppAcc.toFixed(1)}%</td>
      <td class="note">${h.loser ? (h.loser === "you" ? "perdiste una vida" : `${mode === "bot" ? "el bot" : "tu rival"} perdió una vida`) : ""}</td>
    </tr>`).join("");
  if (m.rematch.opp) $("end-status").textContent = "Tu rival quiere la revancha.";
  show("end");
}

$("again").onclick = () => {
  if (mode === "bot") return startMatch(m.cfg);
  m.rematch.you = true;
  net.link.send({ t: "rematch" });
  $("end-status").textContent = m.rematch.opp ? "Arrancando…" : "Esperando que tu rival acepte la revancha…";
  maybeRematch();
};

function maybeRematch() {
  if (mode === "host" && m.rematch.you && m.rematch.opp) startMatch(m.cfg);
}

$("config").onclick = () => leaveRoom();
$("quit").onclick = () => leaveRoom();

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
  if (m && m.r) draw();
}

function drawRoots() {
  if (!$("tool").open) return;
  for (const x of toolRoots) plot.dot(x, 0, "#161616");
}

$("tool-in").addEventListener("input", runTool);
$("tool").addEventListener("toggle", () => { if (m && m.r) draw(); });

window.addEventListener("resize", () => { if (m && m.r && !$("match").hidden) { plot.resize(); draw(); } });

// ---------- inicio ----------

renderSetup();
const sala = new URLSearchParams(location.search).get("sala");
if (sala) enterRoom(cleanCode(sala));
else show("setup");
