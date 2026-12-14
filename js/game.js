import { parse } from "./parser.js";
import { FAMILIES, byId, perturb } from "./families.js";
import { makePlot, accuracy, VIEW } from "./plot.js";

const $ = (id) => document.getElementById(id);

const LEVELS = [
  { id: "facil", name: "Fácil", desc: "Se equivoca seguido", perfect: 0.12, mag: 1.6, changes: 2, time: [28, 50] },
  { id: "medio", name: "Medio", desc: "Casi siempre cerca", perfect: 0.35, mag: 1, changes: 1, time: [18, 38] },
  { id: "dificil", name: "Difícil", desc: "Rápido y preciso", perfect: 0.62, mag: 0.6, changes: 1, time: [11, 26] },
  { id: "imposible", name: "Imposible", desc: "Casi nunca falla", perfect: 0.88, mag: 0.4, changes: 1, time: [6, 14] },
];
const TIMES = [45, 60, 90, 120];
const MULTS = [1, 1, 1.5, 2, 3, 4, 6, 8, 10];
const COLORS = { target: "#161616", you: "#1d5bd6", bot: "#d2502a" };

// ---------- configuración ----------

const saved = JSON.parse(localStorage.getItem("duelo-config") || "null");
const config = saved || { families: ["lineal", "cuadratica", "modulo", "raiz"], level: "medio", time: 60 };

function renderSetup() {
  $("families").innerHTML = FAMILIES.map((f) => `
    <label>
      <input type="checkbox" value="${f.id}" ${config.families.includes(f.id) ? "checked" : ""}>
      <span>${f.name}<small>${f.example}</small></span>
    </label>`).join("");
  $("levels").innerHTML = LEVELS.map((l) => `
    <label><input type="radio" name="level" value="${l.id}" ${config.level === l.id ? "checked" : ""}>
      ${l.name}<small>${l.desc}</small></label>`).join("");
  $("times").innerHTML = TIMES.map((t) => `
    <label><input type="radio" name="time" value="${t}" ${config.time === t ? "checked" : ""}>
      ${t} segundos</label>`).join("");
}

function readSetup() {
  config.families = [...document.querySelectorAll("#families input:checked")].map((i) => i.value);
  config.level = document.querySelector("input[name=level]:checked").value;
  config.time = Number(document.querySelector("input[name=time]:checked").value);
  localStorage.setItem("duelo-config", JSON.stringify(config));
}

$("all").onclick = () => document.querySelectorAll("#families input").forEach((i) => (i.checked = true));
$("none").onclick = () => document.querySelectorAll("#families input").forEach((i) => (i.checked = false));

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
  m = { level, hp: { you: 100, bot: 100 }, round: 0, history: [], lastFamily: null };
  $("bot-name").textContent = `Bot ${level.name.toLowerCase()}`;
  $("r-bot-name").textContent = `Bot ${level.name.toLowerCase()}`;
  updateHp();
  show("match");
  nextRound();
}

// Que la curva se vea bien dentro del cuadro
function visibleEnough(f) {
  let inside = 0;
  for (let i = 0; i <= 200; i++) {
    const y = f(-VIEW + (2 * VIEW * i) / 200);
    if (Number.isFinite(y) && Math.abs(y) < VIEW - 0.5) inside++;
  }
  return inside > 60;
}

function nextRound() {
  m.round++;
  let pool = config.families.map((id) => byId[id]);
  if (pool.length > 1) pool = pool.filter((f) => f.id !== m.lastFamily);
  const family = pool[Math.floor(Math.random() * pool.length)];
  m.lastFamily = family.id;

  let params;
  for (let tries = 0; tries < 30; tries++) {
    params = family.gen();
    if (visibleEnough(family.f(params))) break;
  }

  // Lo que va a contestar el bot, y cuándo
  const lv = m.level;
  const botParams = Math.random() < lv.perfect ? { ...params }
    : perturb(family, params, lv.mag, Math.random() < 0.5 ? lv.changes : Math.max(1, lv.changes - 1));
  const botTime = Math.min(config.time - 2, lv.time[0] + Math.random() * (lv.time[1] - lv.time[0]));

  m.r = {
    family, params, target: family.f(params),
    bot: { params: botParams, f: family.f(botParams), at: botTime, done: false },
    you: null, started: performance.now(), over: false,
  };

  const mult = MULTS[Math.min(m.round - 1, MULTS.length - 1)];
  m.r.mult = mult;
  $("round-label").textContent = `Ronda ${m.round} · daño ×${mult}`;
  $("family-label").textContent = family.name;
  $("eq").value = "";
  $("eq").disabled = false;
  $("submit").disabled = false;
  $("eq-error").textContent = "";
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
  plot.grid();
  plot.curve(m.r.target, COLORS.target, 3);
  if (m.r.over) {
    plot.curve(m.r.bot.f, COLORS.bot, 2, [7, 5]);
    plot.curve(m.r.you && m.r.you.f, COLORS.you, 2);
  } else if (!m.r.you) {
    plot.curve(currentGuess().f, COLORS.you, 2);
  } else {
    plot.curve(m.r.you.f, COLORS.you, 2);
  }
}

$("eq").addEventListener("input", () => {
  if (m.r.you) return;
  $("eq-error").textContent = "";
  draw();
});

$("eq").addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
$("submit").onclick = submit;

document.querySelectorAll(".keys button").forEach((b) => {
  b.addEventListener("mousedown", (e) => e.preventDefault()); // no robar el foco
  b.onclick = () => {
    const input = $("eq");
    if (input.disabled) return;
    const k = b.dataset.k;
    const a = input.selectionStart, z = input.selectionEnd;
    input.setRangeText(k, a, z, "end");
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
  $("bot-status").textContent = r.bot.done
    ? $("bot-status").textContent
    : "Enviado. Esperando al bot…";
  if (r.bot.done) endRound();
}

function endRound() {
  const r = m.r;
  if (r.over) return;
  r.over = true;
  r.bot.done = true;
  clearInterval(tick);

  const youAcc = r.you && r.you.f ? accuracy(r.target, r.you.f) : 0;
  const botAcc = accuracy(r.target, r.bot.f);
  const diff = Math.abs(youAcc - botAcc);

  let loser = null, dmg = 0, why = "";
  if (diff >= 0.5) {
    loser = youAcc > botAcc ? "bot" : "you";
    dmg = Math.round(diff * r.mult);
  } else if (youAcc > 0) {
    // empate: pierde el más lento
    const youAt = r.you ? r.you.at : config.time;
    loser = youAt <= r.bot.at ? "bot" : "you";
    dmg = Math.round(5 * r.mult);
    why = " por velocidad";
  }
  if (loser) m.hp[loser] = Math.max(0, m.hp[loser] - dmg);

  m.history.push({
    round: m.round, family: r.family.name, answer: r.family.text(r.params),
    youAcc, botAcc, loser, dmg,
  });

  $("r-answer").textContent = "y = " + r.family.text(r.params);
  $("r-you").textContent = r.you && r.you.text ? r.you.text : "sin respuesta";
  $("r-you-acc").textContent = `${youAcc.toFixed(1)}%`;
  $("r-bot").textContent = r.family.text(r.bot.params);
  $("r-bot-acc").textContent = `${botAcc.toFixed(1)}%`;
  $("r-damage").textContent = !loser ? "Empate, nadie recibe daño."
    : loser === "bot" ? `Ganaste la ronda${why}: el bot pierde ${dmg} de vida.`
    : `El bot ganó la ronda${why}: perdés ${dmg} de vida.`;

  const finished = m.hp.you <= 0 || m.hp.bot <= 0;
  $("next").textContent = finished ? "Ver resultado" : "Siguiente ronda";
  $("play").hidden = true;
  $("result").hidden = false;
  $("bot-status").textContent = "";
  updateHp();
  draw();
  $("next").focus();
}

function updateHp() {
  $("hp-you").style.width = m.hp.you + "%";
  $("hp-bot").style.width = m.hp.bot + "%";
  $("hp-you-n").textContent = m.hp.you;
  $("hp-bot-n").textContent = m.hp.bot;
}

$("next").onclick = () => {
  if (m.hp.you <= 0 || m.hp.bot <= 0) endMatch();
  else nextRound();
};

function endMatch() {
  const won = m.hp.bot <= 0;
  $("end-title").textContent = won ? "Ganaste." : "Perdiste.";
  $("end-sub").textContent = `${m.round} ${m.round === 1 ? "ronda" : "rondas"} contra el bot ${m.level.name.toLowerCase()}. Vida final: vos ${m.hp.you}, bot ${m.hp.bot}.`;
  $("history").innerHTML = m.history.map((h) => `
    <tr>
      <td>${h.round}</td>
      <td class="mono">y = ${h.answer}</td>
      <td class="${h.loser === "bot" ? "win" : ""}">${h.youAcc.toFixed(1)}%</td>
      <td class="${h.loser === "you" ? "win" : ""}">${h.botAcc.toFixed(1)}%</td>
      <td>${h.loser ? `${h.dmg} a ${h.loser === "you" ? "vos" : "bot"}` : "—"}</td>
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

window.addEventListener("resize", () => { if (m && !$("match").hidden) { plot.resize(); draw(); } });

renderSetup();
show("setup");
