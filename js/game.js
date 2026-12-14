import { parse, toHTML } from "./parser.js";
import { FAMILIES, byId, perturb } from "./families.js";
import { makePlot, accuracy, verticalOffset, VIEW } from "./plot.js";
import { rootsOf, pretty } from "./roots.js";

const $ = (id) => document.getElementById(id);

const LEVELS = [
  { id: "facil", name: "Fácil", desc: "Se equivoca seguido", perfect: 0.12, mag: 1.6, changes: 2, time: [28, 50] },
  { id: "medio", name: "Medio", desc: "Casi siempre cerca", perfect: 0.35, mag: 1, changes: 1, time: [18, 38] },
  { id: "dificil", name: "Difícil", desc: "Rápido y preciso", perfect: 0.62, mag: 0.6, changes: 1, time: [11, 26] },
  { id: "imposible", name: "Imposible", desc: "Casi nunca falla", perfect: 0.88, mag: 0.4, changes: 1, time: [6, 14] },
];
const TIMES = [45, 60, 90, 120];
const LIVES = [3, 4, 5];
const COLORS = { target: "#161616", given: "#a3a3a3", you: "#1d5bd6", bot: "#d2502a" };

// Cuántos puntos de ventaja hacen falta para sacarle una vida al otro.
// Empieza generoso y se achica para que la partida termine.
const margin = (round) => Math.max(6, 25 - 2 * (round - 1));

const math = (text) => { try { return toHTML(text); } catch { return `<span class="mono">${text}</span>`; } };

// ---------- configuración ----------

const saved = JSON.parse(localStorage.getItem("duelo-config") || "null");
const config = { families: ["lineal", "cuadratica", "modulo", "raiz"], level: "medio", time: 60, lives: 3, ...saved };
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
}

function readSetup() {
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
  startMatch();
};

// ---------- partida ----------

const plot = makePlot($("plot"));
let m = null; // estado de la partida
let tick = null;

function show(screen) {
  for (const id of ["setup", "match", "end"]) $(id).hidden = id !== screen;
  $("quit").hidden = screen !== "match";
  if (screen === "match") plot.resize();
}

function startMatch() {
  const level = LEVELS.find((l) => l.id === config.level);
  m = { level, lives: { you: config.lives, bot: config.lives }, round: 0, history: [], lastFamily: null };
  const botName = `Bot ${level.name.toLowerCase()}`;
  $("bot-name").textContent = botName;
  $("r-bot-name").textContent = botName;
  updateLives();
  show("match");
  nextRound();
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

function nextRound() {
  m.round++;
  let pool = config.families.map((id) => byId[id]);
  if (pool.length > 1) pool = pool.filter((f) => f.id !== m.lastFamily);
  const family = pool[Math.floor(Math.random() * pool.length)];
  m.lastFamily = family.id;

  let params;
  for (let tries = 0; tries < 40; tries++) {
    params = family.gen();
    const ok = visibleEnough(family.f(params), family.calc ? 40 : 60) &&
      (!family.given || visibleEnough(family.given(params), 40));
    if (ok) break;
  }

  // Lo que va a contestar el bot, y cuándo
  const lv = m.level;
  const botParams = Math.random() < lv.perfect ? { ...params }
    : perturb(family, params, lv.mag, Math.random() < 0.5 ? lv.changes : Math.max(1, lv.changes - 1));
  const botTime = Math.min(config.time - 2, lv.time[0] + Math.random() * (lv.time[1] - lv.time[0]));

  m.r = {
    family, params, target: family.f(params),
    given: family.given ? family.given(params) : null,
    bot: { params: botParams, f: family.f(botParams), at: botTime, done: false },
    you: null, started: performance.now(), over: false,
    margin: margin(m.round),
  };

  $("round-label").textContent = `Ronda ${m.round} · pierde vida con ${m.r.margin}+ de diferencia`;
  $("family-label").textContent = family.calc ? `${family.name}. ${family.prompt}` : family.name;
  if (family.given) {
    $("given").innerHTML = `<span class="lab">f(x) =</span> ${math(family.givenText(params))}`;
    $("given").hidden = false;
  } else {
    $("given").hidden = true;
  }
  $("eq-prefix").textContent = family.prefix || "y =";
  $("eq").value = "";
  $("eq").disabled = false;
  $("submit").disabled = false;
  $("eq-error").textContent = "";
  $("preview").innerHTML = "";
  $("play").hidden = false;
  $("result").hidden = true;
  $("bot-status").textContent = "El bot está pensando…";
  draw();
  $("eq").focus();

  clearInterval(tick);
  tick = setInterval(onTick, 100);
  onTick();
}

function elapsed() { return (performance.now() - m.r.started) / 1000; }

function onTick() {
  const r = m.r;
  const t = elapsed();
  const left = Math.max(0, config.time - t);
  const s = Math.ceil(left);
  $("timer").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  $("timer").classList.toggle("low", left <= 10);

  if (!r.bot.done && t >= r.bot.at) {
    r.bot.done = true;
    $("bot-status").textContent = `El bot respondió a los ${Math.round(r.bot.at)} s.`;
    if (r.you) endRound();
  }
  if (left <= 0 && !r.over) {
    if (!r.you) {
      let f = null;
      try { f = parse($("eq").value); } catch {}
      r.you = { f, text: f ? $("eq").value.trim() : "", at: config.time };
    }
    endRound();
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
  if (r.given) plot.curve(r.given, COLORS.given, 2.5);
  if (r.over || !r.given) plot.curve(r.target, COLORS.target, 3);
  if (r.over) {
    plot.curve(r.bot.shown, COLORS.bot, 2, [7, 5]);
    plot.curve(r.you && r.you.shown, COLORS.you, 2);
  } else {
    plot.curve(r.you ? r.you.f : currentGuess().f, COLORS.you, 2);
  }
  drawRoots();
}

$("eq").addEventListener("input", () => {
  if (m.r.you) return;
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
$("submit").onclick = submit;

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

function submit() {
  const r = m.r;
  if (r.you || r.over) return;
  const g = currentGuess();
  if (!g.f) { $("eq-error").textContent = g.err || "Escribí una función."; return; }
  r.you = { f: g.f, text: $("eq").value.trim(), at: elapsed() };
  $("eq").disabled = true;
  $("submit").disabled = true;
  if (!r.bot.done) $("bot-status").textContent = "Enviado. Esperando al bot…";
  if (r.bot.done) endRound();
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

function endRound() {
  const r = m.r;
  if (r.over) return;
  r.over = true;
  r.bot.done = true;
  clearInterval(tick);

  const you = score(r.you && r.you.f);
  const bot = score(r.bot.f);
  if (r.you) r.you.shown = you.shown;
  r.bot.shown = bot.shown;
  const diff = Math.abs(you.acc - bot.acc);

  let loser = null;
  if (diff >= r.margin) {
    loser = you.acc > bot.acc ? "bot" : "you";
    m.lives[loser]--;
  }

  const answer = r.family.text(r.params);
  const note = r.family.note ? r.family.note(r.params) : "";
  const plusC = r.family.shiftFree ? " + C" : "";
  m.history.push({ round: m.round, prefix: r.family.prefix || "y =", answer, note, plusC, youAcc: you.acc, botAcc: bot.acc, loser });

  $("r-answer").innerHTML = math(answer) + plusC + (note ? ` <span class="note">${note}</span>` : "");
  $("r-you").innerHTML = r.you && r.you.text ? math(r.you.text) : `<span class="note">sin respuesta</span>`;
  $("r-you-acc").textContent = `${you.acc.toFixed(1)}%`;
  $("r-bot").innerHTML = math(r.family.text(r.bot.params));
  $("r-bot-acc").textContent = `${bot.acc.toFixed(1)}%`;
  const d = diff.toFixed(1);
  $("r-damage").textContent = !loser
    ? `Diferencia de ${d}. Hacían falta ${r.margin} para perder una vida: nadie pierde.`
    : loser === "bot"
      ? `Le sacaste ${d} de ventaja: el bot pierde una vida.`
      : `El bot te sacó ${d} de ventaja: perdés una vida.`;

  const finished = m.lives.you <= 0 || m.lives.bot <= 0;
  $("next").textContent = finished ? "Ver resultado" : "Siguiente ronda";
  $("play").hidden = true;
  $("result").hidden = false;
  $("bot-status").textContent = "";
  updateLives();
  draw();
  $("next").focus();
}

function updateLives() {
  for (const who of ["you", "bot"]) {
    $(`lives-${who}`).innerHTML = Array.from({ length: config.lives }, (_, i) =>
      `<span class="life ${i < m.lives[who] ? "on" : ""}"></span>`).join("");
  }
}

$("next").onclick = () => {
  if (m.lives.you <= 0 || m.lives.bot <= 0) endMatch();
  else nextRound();
};

function endMatch() {
  const won = m.lives.bot <= 0;
  $("end-title").textContent = won ? "Ganaste." : "Perdiste.";
  const rondas = `${m.round} ${m.round === 1 ? "ronda" : "rondas"}`;
  $("end-sub").textContent = won
    ? `Le ganaste al bot ${m.level.name.toLowerCase()} en ${rondas}, con ${m.lives.you} ${m.lives.you === 1 ? "vida" : "vidas"} de sobra.`
    : `El bot ${m.level.name.toLowerCase()} te ganó en ${rondas}. Le quedaban ${m.lives.bot} ${m.lives.bot === 1 ? "vida" : "vidas"}.`;
  $("history").innerHTML = m.history.map((h) => `
    <tr>
      <td>${h.round}</td>
      <td><span class="note">${h.prefix}</span> ${math(h.answer)}${h.plusC}</td>
      <td class="${h.loser === "bot" ? "win" : ""}">${h.youAcc.toFixed(1)}%</td>
      <td class="${h.loser === "you" ? "win" : ""}">${h.botAcc.toFixed(1)}%</td>
      <td class="note">${h.loser ? (h.loser === "you" ? "perdiste una vida" : "el bot perdió una vida") : ""}</td>
    </tr>`).join("");
  show("end");
}

$("again").onclick = startMatch;
$("config").onclick = () => { renderSetup(); show("setup"); };
$("quit").onclick = () => {
  clearInterval(tick);
  renderSetup();
  show("setup");
};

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

window.addEventListener("resize", () => { if (m && !$("match").hidden) { plot.resize(); draw(); } });

renderSetup();
show("setup");
