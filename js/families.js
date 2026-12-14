// Familias de funciones: cada una genera parámetros al azar,
// arma la función y la escribe como texto.
//
// Las familias de cálculo (derivadas, inversas, integrales) muestran una
// función dada (given) y piden otra (text/f).

import { parse } from "./parser.js";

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
// polinomio a partir de [[coeficiente, potencia], ...]
const poly = (terms) => {
  let s = "";
  for (const [c, p] of terms) {
    if (Math.abs(c) < 1e-9) continue;
    const ac = Math.abs(c);
    const body = p === 0 ? num(ac) : (ac === 1 ? "" : num(ac)) + ["", "x", "x²", "x³"][p];
    s += s ? (c < 0 ? " − " : " + ") + body : (c < 0 ? "−" : "") + body;
  }
  return s || "0";
};
const bx = (b) => (b === 1 ? "x" : `${num(b)}x`);
const frac = (a, den) => `${a < 0 ? "−" : ""}${num(a)}/${den}`;
const fromText = (text) => (p) => parse(text(p));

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
    text: ({ a, b, h, k }) => `${Math.abs(a) === 1 ? coef(a) : coef(a) + "·"}${b === 0.5 ? "0.5" : b}^${wrap(h)}${tail(k)}`,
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
  derivadas(),
  inversas(),
  integrales(),
];

// ---------- cálculo ----------

function derivadas() {
  const T = {
    p2: {
      gen: () => ({ a: pick([-2, -1, -0.5, 0.5, 1, 2]), b: int(-4, 4), c: int(-3, 3) }),
      given: ({ a, b, c }) => poly([[a, 2], [b, 1], [c, 0]]),
      text: ({ a, b }) => poly([[2 * a, 1], [b, 0]]),
    },
    p3: {
      gen: () => ({ a: pick([-1, -0.5, 0.5, 1]), b: pick([-1, 0, 1]), c: int(-4, 4) }),
      given: ({ a, b, c }) => poly([[a, 3], [b, 2], [c, 1]]),
      text: ({ a, b, c }) => poly([[3 * a, 2], [2 * b, 1], [c, 0]]),
    },
    sin: {
      gen: () => ({ a: pick([-2, -1, 1, 2, 3]), b: pick([0.5, 1, 2]) }),
      given: ({ a, b }) => `${coef(a)}sin(${bx(b)})`,
      text: ({ a, b }) => `${coef(a * b)}cos(${bx(b)})`,
    },
    cos: {
      gen: () => ({ a: pick([-2, -1, 1, 2, 3]), b: pick([0.5, 1, 2]) }),
      given: ({ a, b }) => `${coef(a)}cos(${bx(b)})`,
      text: ({ a, b }) => `${coef(-a * b)}sin(${bx(b)})`,
    },
    ln: {
      gen: () => ({ a: pick([-4, -2, -1, 1, 2, 4]), c: int(-3, 3) }),
      given: ({ a, c }) => `${coef(a)}ln(x)${tail(c)}`,
      text: ({ a }) => frac(a, "x"),
    },
    exp: {
      gen: () => ({ a: pick([-2, -1, 1, 2]), b: pick([0.5, 1, -0.5]) }),
      given: ({ a, b }) => `${coef(a)}e^(${bx(b)})`,
      text: ({ a, b }) => `${coef(a * b)}e^(${bx(b)})`,
    },
    sqrt: {
      gen: () => ({ a: pick([-4, -2, 2, 4, 6]) }),
      given: ({ a }) => `${coef(a)}√x`,
      text: ({ a }) => frac(a / 2, "√x"),
    },
  };
  return calc("derivadas", "Derivadas", "x³ → 3x²", T, {
    prefix: "f′(x) =",
    title: "Derivada",
    prompt: "Te dan f(x). Escribí su derivada f′(x).",
    what: "la derivada",
  });
}

function inversas() {
  const T = {
    lin: {
      gen: () => ({ a: pick([-2, -1, -0.5, 0.5, 2, 4]), k: int(-4, 4) }),
      given: ({ a, k }) => `${coef(a)}x${tail(k)}`,
      text: ({ a, k }) => `${coef(1 / a)}${a === 1 ? shift(k) : wrap(k)}`,
    },
    exp: {
      gen: () => ({ h: int(-3, 3), k: int(-4, 2) }),
      given: ({ h, k }) => `e^${wrap(h)}${tail(k)}`,
      text: ({ h, k }) => `ln(${shift(k)})${tail(h)}`,
    },
    ln: {
      gen: () => ({ h: int(-4, 2), k: int(-3, 3) }),
      given: ({ h, k }) => `ln(${shift(h)})${tail(k)}`,
      text: ({ h, k }) => `e^${wrap(k)}${tail(h)}`,
    },
    sqrt: {
      gen: () => ({ h: int(-5, 2), k: int(-4, 3) }),
      given: ({ h, k }) => `√${wrap(h)}${tail(k)}`,
      text: ({ h, k }) => `${k === 0 ? "x" : wrap(k)}²${tail(h)}`,
      // la inversa solo existe donde la raíz tiene imagen
      f: (p) => { const g = parse(T.sqrt.text(p)); return (x) => (x >= p.k ? g(x) : NaN); },
      note: ({ k }) => `para x ≥ ${k}`,
    },
    cub: {
      gen: () => ({ a: pick([-1, 1]), h: int(-3, 3), k: int(-3, 3) }),
      given: ({ a, h, k }) => `${coef(a)}${h === 0 ? "x" : wrap(h)}³${tail(k)}`,
      text: ({ a, h, k }) => `${coef(a)}∛${wrap(k)}${tail(h)}`,
    },
    rac: {
      gen: () => ({ a: pick([-4, -2, -1, 1, 2, 4]), h: int(-4, 4), k: int(-4, 4) }),
      given: ({ a, h, k }) => `${frac(a, wrap(h))}${tail(k)}`,
      text: ({ a, h, k }) => `${frac(a, wrap(k))}${tail(h)}`,
    },
  };
  return calc("inversas", "Inversas", "eˣ → ln x", T, {
    prefix: "f⁻¹(x) =",
    title: "Inversa",
    prompt: "Te dan f(x). Escribí su inversa f⁻¹(x).",
    what: "la inversa",
    mirror: true,
  });
}

function integrales() {
  // a es el coeficiente de la primitiva, así quedan números lindos
  const T = {
    lin: {
      gen: () => ({ a: pick([-2, -1, -0.5, 0.5, 1, 2]), c: int(-3, 3) }),
      given: ({ a, c }) => poly([[2 * a, 1], [c, 0]]),
      text: ({ a, c }) => poly([[a, 2], [c, 1]]),
    },
    cuad: {
      gen: () => ({ a: pick([-1, -0.5, 0.5, 1]), c: int(-4, 4) }),
      given: ({ a, c }) => poly([[3 * a, 2], [c, 0]]),
      text: ({ a, c }) => poly([[a, 3], [c, 1]]),
    },
    cos: {
      gen: () => ({ a: pick([-2, -1, 1, 2, 3]), b: pick([0.5, 1, 2]) }),
      given: ({ a, b }) => `${coef(a * b)}cos(${bx(b)})`,
      text: ({ a, b }) => `${coef(a)}sin(${bx(b)})`,
    },
    sin: {
      gen: () => ({ a: pick([-2, -1, 1, 2, 3]), b: pick([0.5, 1, 2]) }),
      given: ({ a, b }) => `${coef(a * b)}sin(${bx(b)})`,
      text: ({ a, b }) => `${coef(-a)}cos(${bx(b)})`,
    },
    exp: {
      gen: () => ({ a: pick([-2, -1, 1, 2]), b: pick([0.5, 1]) }),
      given: ({ a, b }) => `${coef(a * b)}e^(${bx(b)})`,
      text: ({ a, b }) => `${coef(a)}e^(${bx(b)})`,
    },
    recip: {
      gen: () => ({ a: pick([-3, -2, -1, 1, 2, 3]) }),
      given: ({ a }) => frac(a, "x"),
      text: ({ a }) => `${coef(a)}ln|x|`,
    },
    sqrt: {
      gen: () => ({ a: pick([-1, 1, 2]) }),
      given: ({ a }) => `${coef(1.5 * a)}√x`,
      text: ({ a }) => `${coef(a)}x^(3/2)`,
    },
  };
  return calc("integrales", "Integrales", "2x → x²", T, {
    prefix: "F(x) =",
    title: "Integral",
    prompt: "Te dan f(x). Escribí una primitiva F(x). La constante no importa.",
    what: "una primitiva",
    shiftFree: true,
  });
}

// Arma una familia de cálculo a partir de varios tipos (T).
function calc(id, name, example, T, extra) {
  const kind = (p) => T[p.kind];
  return {
    id, name, example, calc: true, lenient: true, ...extra,
    fixed: ["kind"],
    gen: () => {
      const k = pick(Object.keys(T));
      return { kind: k, ...T[k].gen() };
    },
    given: (p) => parse(kind(p).given(p)),
    givenText: (p) => kind(p).given(p),
    f: (p) => (kind(p).f ? kind(p).f(p) : parse(kind(p).text(p))),
    text: (p) => kind(p).text(p),
    note: (p) => (kind(p).note ? kind(p).note(p) : ""),
  };
}

// Dos funciones en el mismo gráfico: se escriben las dos (en cualquier orden).
// El texto junta las dos respuestas con " ; ".
{
  const parts = FAMILIES.filter((f) => !f.calc && f.id !== "trig");
  const fam = (id) => parts.find((f) => f.id === id);
  FAMILIES.push({
    id: "doble",
    name: "Dos funciones",
    example: "x² ; 2x + 1",
    double: true,
    gen: () => {
      const A = pick(parts);
      const B = pick(parts.filter((f) => f.id !== A.id));
      return { fa: A.id, pa: A.gen(), fb: B.id, pb: B.gen() };
    },
    f: ({ fa, pa, fb, pb }) => [fam(fa).f(pa), fam(fb).f(pb)],
    text: ({ fa, pa, fb, pb }) => `${fam(fa).text(pa)} ; ${fam(fb).text(pb)}`,
    // el bot se equivoca en una de las dos
    perturb: (p, mag, n) => Math.random() < 0.5
      ? { ...p, pa: perturb(fam(p.fa), p.pa, mag, n) }
      : { ...p, pb: perturb(fam(p.fb), p.pb, mag, n) },
  });
}

export const byId = Object.fromEntries(FAMILIES.map((f) => [f.id, f]));

// Una versión "equivocada" de los parámetros, como la escribiría alguien
// que casi la tiene. mag controla qué tan lejos se va.
export function perturb(family, params, mag, nChanges) {
  if (family.perturb) return family.perturb(params, mag, nChanges);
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
