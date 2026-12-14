// Familias de funciones: cada una genera parámetros al azar,
// arma la función y la escribe como texto.

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const int = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

const num = (v) => {
  const r = Math.round(v * 100) / 100;
  return String(Math.abs(r));
};
// coeficiente delante de algo: 1 -> "", -1 -> "−", 2 -> "2"
const coef = (a) => (a === 1 ? "" : a === -1 ? "−" : (a < 0 ? "−" : "") + num(a));
// x − h
const shift = (h) => (h === 0 ? "x" : h > 0 ? `x − ${num(h)}` : `x + ${num(h)}`);
// + k
const tail = (k) => (k === 0 ? "" : k > 0 ? ` + ${num(k)}` : ` − ${num(k)}`);
const wrap = (h) => (h === 0 ? "x" : `(${shift(h)})`);

export const FAMILIES = [
  {
    id: "lineal",
    name: "Lineal",
    example: "2x − 3",
    gen: () => ({ a: pick([-3, -2, -1, -0.5, 0.5, 1, 2, 3]), k: int(-5, 5) }),
    f: ({ a, k }) => (x) => a * x + k,
    text: ({ a, k }) => `${coef(a)}x${tail(k)}`,
  },
  {
    id: "cuadratica",
    name: "Cuadrática",
    example: "(x − 1)² + 2",
    gen: () => ({ a: pick([-2, -1, -0.5, 0.5, 1, 2]), h: int(-4, 4), k: int(-5, 5) }),
    f: ({ a, h, k }) => (x) => a * (x - h) ** 2 + k,
    text: ({ a, h, k }) => `${coef(a)}${h === 0 ? "x" : wrap(h)}²${tail(k)}`,
  },
  {
    id: "modulo",
    name: "Módulo",
    example: "|x + 2| − 1",
    gen: () => ({ a: pick([-2, -1, -0.5, 0.5, 1, 2, 3]), h: int(-5, 5), k: int(-5, 5) }),
    f: ({ a, h, k }) => (x) => a * Math.abs(x - h) + k,
    text: ({ a, h, k }) => `${coef(a)}|${shift(h)}|${tail(k)}`,
  },
  {
    id: "raiz",
    name: "Raíz cuadrada",
    example: "√(x + 4) − 2",
    gen: () => ({ a: pick([-2, -1, 1, 2, 3]), h: int(-6, 3), k: int(-4, 4) }),
    f: ({ a, h, k }) => (x) => a * Math.sqrt(x - h) + k,
    text: ({ a, h, k }) => `${coef(a)}√${wrap(h)}${tail(k)}`,
  },
  {
    id: "racional",
    name: "Asíntotas",
    example: "2/(x − 3) + 1",
    gen: () => ({ a: pick([-4, -2, -1, 1, 2, 4]), h: int(-4, 4), k: int(-4, 4) }),
    f: ({ a, h, k }) => (x) => a / (x - h) + k,
    text: ({ a, h, k }) => `${a < 0 ? "−" : ""}${num(a)}/${wrap(h)}${tail(k)}`,
  },
  {
    id: "exponencial",
    name: "Exponencial",
    example: "2^(x − 1) − 3",
    gen: () => ({ a: pick([-1, 1, 1, 2]), b: pick([2, 2, 3, 0.5]), h: int(-3, 3), k: int(-5, 3) }),
    f: ({ a, b, h, k }) => (x) => a * b ** (x - h) + k,
    text: ({ a, b, h, k }) => `${coef(a)}${b === 0.5 ? "0.5" : b}^${wrap(h)}${tail(k)}`,
    fixed: ["b"],
  },
  {
    id: "logaritmo",
    name: "Logaritmo",
    example: "ln(x + 2) + 1",
    gen: () => ({ a: pick([-2, -1, 1, 2, 3]), h: int(-5, 3), k: int(-3, 3) }),
    f: ({ a, h, k }) => (x) => a * Math.log(x - h) + k,
    text: ({ a, h, k }) => `${coef(a)}ln(${shift(h)})${tail(k)}`,
  },
  {
    id: "trig",
    name: "Seno y coseno",
    example: "2sin(x) + 1",
    gen: () => ({ fn: pick(["sin", "cos"]), a: pick([-2, -1, 1, 2, 3]), b: pick([0.5, 1, 1, 2]), k: int(-3, 3) }),
    f: ({ fn, a, b, k }) => (x) => a * Math[fn](b * x) + k,
    text: ({ fn, a, b, k }) => `${coef(a)}${fn}(${b === 1 ? "" : num(b)}x)${tail(k)}`,
    fixed: ["fn"],
  },
  {
    id: "cubica",
    name: "Cúbica",
    example: "(x + 1)³ − 2",
    gen: () => ({ a: pick([-1, -0.5, 0.5, 1]), h: int(-3, 3), k: int(-4, 4) }),
    f: ({ a, h, k }) => (x) => a * (x - h) ** 3 + k,
    text: ({ a, h, k }) => `${coef(a)}${h === 0 ? "x" : wrap(h)}³${tail(k)}`,
  },
];

export const byId = Object.fromEntries(FAMILIES.map((f) => [f.id, f]));

// Una versión "equivocada" de los parámetros, como la escribiría alguien
// que casi la tiene. mag controla qué tan lejos se va.
export function perturb(family, params, mag, nChanges) {
  const keys = Object.keys(params).filter(
    (k) => typeof params[k] === "number" && !(family.fixed || []).includes(k)
  );
  const out = { ...params };
  const shuffled = keys.sort(() => Math.random() - 0.5).slice(0, nChanges);
  for (const key of shuffled) {
    const v = params[key];
    let delta;
    if (key === "a" || key === "b") {
      delta = (Math.random() < 0.5 ? -1 : 1) * Math.max(0.5, Math.round(mag * Math.abs(v) * 2) / 2);
      if (Math.random() < 0.15 * mag) delta = -2 * v; // signo cambiado
    } else {
      delta = (Math.random() < 0.5 ? -1 : 1) * Math.max(1, Math.round(mag * (1 + Math.random() * 2)));
    }
    out[key] = v + delta === 0 ? v - delta : v + delta;
  }
  return out;
}
