// Raíces de una función: busca cambios de signo y mínimos de |f| que
// tocan el cero, y los refina. Funciona con cualquier cosa que entienda
// el parser, no solo con cuadráticas.

import { parseTree, compile } from "./parser.js";

export function rootsOf(src) {
  // "x² − 4", "y = x² − 4" o una ecuación "x² = 4"
  let parts = src.split("=");
  if (parts.length > 1 && /^\s*(y|f\(x\))\s*$/i.test(parts[0])) parts = parts.slice(1);
  if (parts.length > 2) throw new Error("Demasiados =");
  const [left, right = "0"] = parts;
  const f = compile(parseTree(left));
  const g = compile(parseTree(right));
  const h = (x) => f(x) - g(x);

  const LO = -50, HI = 50, N = 20000;
  const found = [];
  const add = (x) => {
    if (!found.some((r) => Math.abs(r - x) < 1e-6)) found.push(x);
  };

  let px = LO, py = h(LO);
  let ppy = NaN;
  for (let i = 1; i <= N; i++) {
    const x = LO + ((HI - LO) * i) / N;
    const y = h(x);
    if (Number.isFinite(y) && y === 0) add(x);
    if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(y) && py * y < 0) {
      // bisección
      let a = px, b = x, fa = py;
      for (let k = 0; k < 80; k++) {
        const mid = (a + b) / 2, fm = h(mid);
        if (!Number.isFinite(fm)) break;
        if (fa * fm <= 0) b = mid; else { a = mid; fa = fm; }
      }
      const r = (a + b) / 2;
      if (Math.abs(h(r)) < 1e-6) add(r); // si no, era una asíntota
    }
    // raíz doble: |h| tiene un mínimo que toca el cero
    if (Number.isFinite(ppy) && Number.isFinite(py) && Number.isFinite(y) &&
        Math.abs(py) < Math.abs(ppy) && Math.abs(py) <= Math.abs(y) && Math.abs(py) < 0.05) {
      let a = px - (HI - LO) / N, b = x;
      for (let k = 0; k < 100; k++) {
        const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3;
        if (Math.abs(h(m1)) < Math.abs(h(m2))) b = m2; else a = m1;
      }
      const r = (a + b) / 2;
      if (Math.abs(h(r)) < 1e-9) add(r);
    }
    ppy = py; px = x; py = y;
  }
  return found.sort((a, b) => a - b).map(clean);
}

function clean(x) {
  const r = Math.round(x);
  return Math.abs(x - r) < 1e-7 ? r : x;
}

// 0.5 -> "1/2", 1.4142 -> "1.4142"
export function pretty(x) {
  if (Number.isInteger(x)) return String(x).replace("-", "−");
  for (const d of [2, 3, 4, 5, 6, 8]) {
    const n = Math.round(x * d);
    if (Math.abs(x - n / d) < 1e-7) return `${n < 0 ? "−" : ""}${Math.abs(n)}/${d}`;
  }
  return (Math.round(x * 10000) / 10000).toString().replace("-", "−");
}
