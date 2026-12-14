// Convierte un texto como "y = 2|x - 3| + 1" en una función f(x).
// Soporta + - * / ^, multiplicación implícita (2x, 3(x+1), 2sin x),
// |...| para módulo y las funciones de FUNCS.

const FUNCS = {
  sqrt: Math.sqrt, raiz: Math.sqrt, cbrt: Math.cbrt,
  abs: Math.abs,
  sin: Math.sin, sen: Math.sin, cos: Math.cos, tan: Math.tan, tg: Math.tan,
  ln: Math.log, log: Math.log10, exp: Math.exp,
};
const CONSTS = { pi: Math.PI, e: Math.E };

function tokenize(src) {
  const s = src
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/√/g, "sqrt")
    .replace(/π/g, "pi")
    .replace(/[·×]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/,/g, ".");
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const n = Number(s.slice(i, j));
      if (Number.isNaN(n)) throw new Error("Número mal escrito");
      out.push({ t: "num", v: n });
      i = j;
    } else if (/[a-z]/.test(c)) {
      let j = i;
      while (j < s.length && /[a-z]/.test(s[j])) j++;
      // Separa palabras pegadas: "2xsin" -> x, sin ; "pix" -> pi, x
      let word = s.slice(i, j);
      while (word.length) {
        const name = Object.keys(FUNCS).concat(Object.keys(CONSTS), ["x"])
          .filter((k) => word.startsWith(k))
          .sort((a, b) => b.length - a.length)[0];
        if (!name) throw new Error(`No entiendo "${word}"`);
        if (name === "x") out.push({ t: "x" });
        else if (name in CONSTS) out.push({ t: "num", v: CONSTS[name] });
        else out.push({ t: "fn", v: FUNCS[name] });
        word = word.slice(name.length);
      }
      i = j;
    } else if ("+-*/^()|".includes(c)) {
      out.push({ t: c });
      i++;
    } else {
      throw new Error(`Carácter no válido: ${c}`);
    }
  }
  return out;
}

export function parse(src) {
  let text = src.trim();
  const eq = text.indexOf("=");
  if (eq !== -1) {
    const left = text.slice(0, eq).trim().toLowerCase();
    if (left !== "y" && left !== "f(x)") throw new Error("Escribí y = ...");
    text = text.slice(eq + 1);
  }
  if (!text.trim()) throw new Error("Vacío");

  const toks = tokenize(text);
  let pos = 0;
  let absDepth = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];
  const expect = (t) => {
    if (!peek() || peek().t !== t) throw new Error(`Falta "${t === "|" ? "|" : t}"`);
    pos++;
  };

  // ¿El siguiente token puede empezar un factor? (para multiplicación implícita)
  const startsFactor = (tok) =>
    tok && (tok.t === "num" || tok.t === "x" || tok.t === "fn" || tok.t === "(" ||
      (tok.t === "|" && absDepth === 0));

  function expr() {
    let left = term();
    while (peek() && (peek().t === "+" || peek().t === "-")) {
      const op = next().t;
      const a = left, b = term();
      left = op === "+" ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return left;
  }

  function term() {
    let left = unary();
    for (;;) {
      const tok = peek();
      if (tok && (tok.t === "*" || tok.t === "/")) {
        next();
        const a = left, b = unary();
        left = tok.t === "*" ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (startsFactor(tok)) {
        const a = left, b = power();
        left = (x) => a(x) * b(x);
      } else break;
    }
    return left;
  }

  function unary() {
    if (peek() && peek().t === "-") { next(); const a = unary(); return (x) => -a(x); }
    if (peek() && peek().t === "+") { next(); return unary(); }
    return power();
  }

  function power() {
    const base = primary();
    if (peek() && peek().t === "^") {
      next();
      const ex = unary(); // derecha-asociativo, admite x^-1
      return (x) => {
        const b = base(x), e = ex(x);
        // raíces impares de negativos: x^(1/3)
        if (b < 0 && !Number.isInteger(e)) {
          const inv = 1 / e;
          if (Math.abs(inv - Math.round(inv)) < 1e-9 && Math.round(inv) % 2 !== 0) {
            return -Math.pow(-b, e);
          }
        }
        return Math.pow(b, e);
      };
    }
    return base;
  }

  function primary() {
    const tok = next();
    if (!tok) throw new Error("Expresión incompleta");
    if (tok.t === "num") { const v = tok.v; return () => v; }
    if (tok.t === "x") return (x) => x;
    if (tok.t === "(") { const a = expr(); expect(")"); return a; }
    if (tok.t === "|") {
      absDepth++;
      const a = expr();
      absDepth--;
      expect("|");
      return (x) => Math.abs(a(x));
    }
    if (tok.t === "fn") {
      const f = tok.v;
      // sin(x), sin x, sqrt(x-1), sin^2(x)
      let ex = null;
      if (peek() && peek().t === "^") { next(); ex = primary(); }
      const arg = peek() && (peek().t === "(" || peek().t === "|") ? primary() : power();
      if (ex) return (x) => Math.pow(f(arg(x)), ex(x));
      return (x) => f(arg(x));
    }
    throw new Error("Expresión mal formada");
  }

  const fn = expr();
  if (pos < toks.length) throw new Error("Sobra algo al final");
  fn(1.2345); // se rompe acá si algo no está definido
  return fn;
}
