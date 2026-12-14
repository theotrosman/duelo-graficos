// Perfil del jugador: nombre, foto, experiencia, estadísticas, tiempos de
// práctica y logros. Se guarda en el navegador (localStorage).

const KEY = "duelo-perfil";

const blank = () => ({
  name: "",
  avatar: null,
  xp: 0,
  stats: {
    matches: 0, wins: 0, losses: 0,
    online: 0, onlineWins: 0,
    rounds: 0, perfects: 0, accSum: 0,
    streak: 0, bestStreak: 0,
    botWins: { facil: 0, medio: 0, dificil: 0, imposible: 0 },
  },
  practice: {}, // id de familia -> { solved, best, total } (segundos)
  achievements: {}, // id -> fecha
});

function load() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY));
    if (!p) return blank();
    const b = blank();
    return { ...b, ...p, stats: { ...b.stats, ...p.stats, botWins: { ...b.stats.botWins, ...(p.stats || {}).botWins } } };
  } catch { return blank(); }
}

const ANIMALS = ["Carpincho", "Yaguareté", "Hornero", "Tatú", "Puma", "Cóndor", "Zorro", "Guanaco", "Ñandú", "Pingüino", "Lobo marino", "Chajá"];
const TRAITS = ["Lineal", "Cuadrático", "Asintótico", "Exponencial", "Logarítmico", "Derivable", "Continuo", "Acotado", "Periódico", "Integrable", "Racional", "Creciente"];
export const randomName = () =>
  `${ANIMALS[Math.floor(Math.random() * ANIMALS.length)]} ${TRAITS[Math.floor(Math.random() * TRAITS.length)]}`;

export const profile = load();
// Cada uno arranca con un nombre al azar (se puede cambiar en el perfil)
if (!profile.name.trim()) {
  profile.name = randomName();
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch {}
}
export const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); }
  catch { toast("No se pudo guardar el perfil (¿foto muy pesada?)."); }
};
export const displayName = () => profile.name.trim() || "Jugador";

// ---------- niveles ----------

// Nivel n necesita 100·n de experiencia para pasar al siguiente.
export function levelOf(xp) {
  let level = 1, rem = xp;
  while (rem >= 100 * level) { rem -= 100 * level; level++; }
  return { level, into: rem, need: 100 * level };
}

const listeners = [];
export const onChange = (fn) => listeners.push(fn);
const changed = () => listeners.forEach((fn) => fn());

export function addXp(n) {
  const before = levelOf(profile.xp).level;
  profile.xp += Math.max(0, Math.round(n));
  const after = levelOf(profile.xp).level;
  if (after > before) toast(`Subiste a nivel ${after}`);
  check();
  save();
  changed();
  return after > before ? after : 0;
}

// ---------- logros ----------

export const ACHIEVEMENTS = [
  { id: "primera", name: "Primer duelo", desc: "Jugá una partida." },
  { id: "victoria", name: "Primera victoria", desc: "Ganá una partida." },
  { id: "perfecto", name: "Perfecto", desc: "Hacé una ronda con 100%." },
  { id: "perfectos10", name: "Ojo clínico", desc: "Juntá 10 rondas perfectas." },
  { id: "rayo", name: "Rayo", desc: "Ronda perfecta en menos de 10 segundos." },
  { id: "facil", name: "Calentando", desc: "Ganale al bot fácil." },
  { id: "medio", name: "En forma", desc: "Ganale al bot medio." },
  { id: "dificil", name: "Duro de matar", desc: "Ganale al bot difícil." },
  { id: "imposible", name: "Imposible", desc: "Ganale al bot imposible." },
  { id: "intacto", name: "Intocable", desc: "Ganá sin perder ninguna vida." },
  { id: "remontada", name: "Al límite", desc: "Ganá con una sola vida." },
  { id: "racha3", name: "Racha", desc: "Ganá 3 partidas seguidas." },
  { id: "online", name: "Cara a cara", desc: "Jugá una partida online." },
  { id: "onlineWin", name: "Campeón del barrio", desc: "Ganá una partida online." },
  { id: "derivada", name: "Derivador", desc: "Ronda perfecta de derivadas." },
  { id: "inversa", name: "Al revés", desc: "Ronda perfecta de inversas." },
  { id: "integral", name: "Integrador", desc: "Ronda perfecta de integrales." },
  { id: "royale", name: "Último en pie", desc: "Ganá un battle royale." },
  { id: "punteria", name: "Puntería", desc: "Eliminá a alguien en el battle royale." },
  { id: "practica10", name: "Constancia", desc: "Resolvé 10 gráficos en práctica." },
  { id: "practicaTodo", name: "Todoterreno", desc: "Resolvé uno de cada tipo en práctica." },
  { id: "foto", name: "Con cara", desc: "Poné una foto de perfil." },
  { id: "nivel5", name: "Nivel 5", desc: "Llegá a nivel 5." },
  { id: "nivel10", name: "Nivel 10", desc: "Llegá a nivel 10." },
];

export function unlock(id) {
  if (profile.achievements[id]) return;
  profile.achievements[id] = Date.now();
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (a) toast(`Logro: ${a.name}`, a.desc);
  unlockedNow.push(id);
  save();
  changed();
}

// logros que se ganan este partido (para mostrarlos al final)
export const unlockedNow = [];

// Revisa los logros que salen de las estadísticas
export function check(familyIds = []) {
  const s = profile.stats;
  const lvl = levelOf(profile.xp).level;
  if (s.matches >= 1) unlock("primera");
  if (s.wins >= 1) unlock("victoria");
  if (s.perfects >= 1) unlock("perfecto");
  if (s.perfects >= 10) unlock("perfectos10");
  for (const k of ["facil", "medio", "dificil", "imposible"]) if (s.botWins[k] > 0) unlock(k);
  if (s.bestStreak >= 3) unlock("racha3");
  if (s.online >= 1) unlock("online");
  if (s.onlineWins >= 1) unlock("onlineWin");
  if (profile.avatar) unlock("foto");
  if (lvl >= 5) unlock("nivel5");
  if (lvl >= 10) unlock("nivel10");
  const solved = Object.values(profile.practice).reduce((n, p) => n + p.solved, 0);
  if (solved >= 10) unlock("practica10");
  if (familyIds.length && familyIds.every((id) => profile.practice[id] && profile.practice[id].solved > 0)) unlock("practicaTodo");
}

// ---------- registro de partidas ----------

export function recordRound({ acc, family, at }) {
  const s = profile.stats;
  s.rounds++;
  s.accSum += acc;
  let xp = acc / 10;
  if (acc >= 100) {
    s.perfects++;
    xp += 5;
    if (at < 10) unlock("rayo");
    if (family === "derivadas") unlock("derivada");
    if (family === "inversas") unlock("inversa");
    if (family === "integrales") unlock("integral");
  }
  addXp(xp);
  return Math.round(xp);
}

const WIN_XP = { facil: 20, medio: 40, dificil: 70, imposible: 120, online: 80 };

export function recordMatch({ won, online, level, livesLeft, livesTotal }) {
  const s = profile.stats;
  s.matches++;
  if (online) s.online++;
  if (won) {
    s.wins++;
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    if (online) s.onlineWins++;
    else s.botWins[level]++;
    if (livesLeft === livesTotal) unlock("intacto");
    if (livesLeft === 1) unlock("remontada");
  } else {
    s.losses++;
    s.streak = 0;
  }
  const xp = won ? WIN_XP[online ? "online" : level] : 10;
  addXp(xp);
  return xp;
}

export function recordRoyale({ won, kills, place, players }) {
  const s = profile.stats;
  s.royales = (s.royales || 0) + 1;
  if (won) s.royaleWins = (s.royaleWins || 0) + 1;
  if (won) unlock("royale");
  if (kills > 0) unlock("punteria");
  const xp = 10 + kills * 15 + Math.round(40 * (players - place) / Math.max(1, players - 1)) + (won ? 40 : 0);
  addXp(xp);
  return xp;
}

export function recordPractice(familyId, seconds, allIds) {
  const p = profile.practice[familyId] || { solved: 0, best: null, total: 0 };
  const isBest = p.best === null || seconds < p.best;
  p.solved++;
  p.total += seconds;
  if (isBest) p.best = seconds;
  profile.practice[familyId] = p;
  addXp(5);
  check(allIds);
  save();
  return { best: p.best, isBest };
}

// ---------- foto ----------

// Recorta la imagen al centro y la achica a 160×160 (JPEG), para que entre en localStorage
export function readAvatar(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 160, c = document.createElement("canvas");
      c.width = c.height = size;
      const s = Math.min(img.width, img.height);
      c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("No se pudo leer la imagen."));
    img.src = URL.createObjectURL(file);
  });
}

// Acepta solo imágenes en data URL (lo que manda un rival también pasa por acá)
export const safeAvatar = (v) =>
  typeof v === "string" && v.length < 200000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null;

// Avatar como elemento: foto o iniciales
export function avatarEl(src, name, size = 40) {
  const el = document.createElement("span");
  el.className = "avatar";
  el.style.width = el.style.height = size + "px";
  el.style.fontSize = Math.round(size * 0.4) + "px";
  if (src) {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    el.append(img);
  } else {
    el.textContent = (name || "?").trim().slice(0, 1).toUpperCase() || "?";
  }
  return el;
}

// ---------- avisos ----------

export function toast(title, text = "") {
  let box = document.getElementById("toasts");
  if (!box) {
    box = document.createElement("div");
    box.id = "toasts";
    document.body.append(box);
  }
  const t = document.createElement("div");
  t.className = "toast";
  const b = document.createElement("strong");
  b.textContent = title;
  t.append(b);
  if (text) { const s = document.createElement("span"); s.textContent = text; t.append(s); }
  box.append(t);
  setTimeout(() => t.classList.add("out"), 3200);
  setTimeout(() => t.remove(), 3600);
}
