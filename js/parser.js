// Lee un texto como "y = 2|x - 3| + 1" y lo convierte en un árbol.
// Con el árbol se puede evaluar (compile) o dibujar lindo (toHTML).
// Soporta + - * / ^, multiplicación implícita (2x, 3(x+1), 2sin x),
// |...| para módulo y las funciones de FUNCS.

const FUNCS = {
  sqrt: Math.sqrt, raiz: Math.sqrt, cbrt: Math.cbrt,
  abs: Math.abs,
  sin: Math.sin, sen: Math.sin, cos: Math.cos, tan: Math.tan, tg: Math.tan,
  ln: Math.log, log: Math.log10, exp: Math.exp,
};
const ALIAS = { raiz: "sqrt", sen: "sin", tg: "tan" };
const CONSTS = { pi: Math.PI, e: Math.E };
const WORDS = Object.keys(FUNCS).concat(Object.keys(CONSTS), ["x"]).sort((a, b) => b.length - a.length);

function tokenize(src) {
  const s = src
    .toLowerCase()
    // teclados en español: el ^ es tecla muerta y se pega a la vocal (^e = ê)
    .replace(/[âêîôû]/g, (c) => "^" + "aeiou"["âêîôû".indexOf(c)])
    .replace(/\*\*/g, "^")
    .replace(/\s+/g, "")
    .replace(/√/g, "sqrt")
    .replace(/∛/g, "cbrt")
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
      // separa palabras pegadas: "xsin" -> x, sin ; "pix" -> pi, x
      let word = s.slice(i, j);
      while (word.length) {
        const name = WORDS.find((k) => word.startsWith(k));
        if (!name) throw new Error(`No entiendo "${word}"`);
        if (name === "x") out.push({ t: "x" });
        else if (name in CONSTS) out.push({ t: "const", v: name });
        else out.push({ t: "fn", v: ALIAS[name] || name });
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

export function parseTree(src) {
  let text = src.trim();
  const eq = text.indexOf("=");
  if (eq !== -1) text = text.slice(eq + 1); // "y =", "f'(x) =", "F(x) =" ...
  if (!text.trim()) throw new Error("Vacío");

  const toks = tokenize(text);
  let pos = 0;
  let absDepth = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];
  const expect = (t) => {
    if (!peek() || peek().t !== t) throw new Error(`Falta cerrar "${t}"`);
    pos++;
  };
  const startsFactor = (tok) =>
    tok && ["num", "x", "const", "fn", "("].includes(tok.t) || (tok && tok.t === "|" && absDepth === 0);

  function expr() {
    let left = term();
    while (peek() && (peek().t === "+" || peek().t === "-")) {
      const op = next().t;
      left = { k: op, a: left, b: term() };
    }
    return left;
  }

  function term() {
    let left = unary();
    for (;;) {
      const tok = peek();
      if (tok && (tok.t === "*" || tok.t === "/")) {
        next();
        left = { k: tok.t, a: left, b: unary() };
      } else if (startsFactor(tok)) {
        left = { k: "*", a: left, b: power() };
      } else break;
    }
    return left;
  }

  function unary() {
    if (peek() && peek().t === "-") { next(); return { k: "neg", a: unary() }; }
    if (peek() && peek().t === "+") { next(); return unary(); }
    return power();
  }

  function power() {
    const base = primary();
    if (peek() && peek().t === "^") { next(); return { k: "^", a: base, b: unary() }; }
    return base;
  }

  function primary() {
    const tok = next();
    if (!tok) throw new Error("Falta completar");
    if (tok.t === "num") return { k: "num", v: tok.v };
    if (tok.t === "const") return { k: "const", v: tok.v };
    if (tok.t === "x") return { k: "x" };
    if (tok.t === "(") {
      if (peek() && peek().t === ")") throw new Error("Paréntesis vacío");
      const a = expr(); expect(")"); return a;
    }
    if (tok.t === "|") {
      absDepth++;
      const a = expr();
      absDepth--;
      expect("|");
      return { k: "fn", f: "abs", a };
    }
    if (tok.t === "fn") {
      let p = null; // sin^2(x)
      if (peek() && peek().t === "^") { next(); p = primary(); }
      const a = peek() && (peek().t === "(" || peek().t === "|") ? primary() : power();
      return { k: "fn", f: tok.v, a, p };
    }
    throw new Error("Expresión mal formada");
  }

  const tree = expr();
  if (pos < toks.length) {
    const t = toks[pos].t;
    throw new Error(t === ")" ? "Sobra un paréntesis" : "Sobra algo al final");
  }
  return tree;
}

function powf(b, e) {
  // raíces impares de negativos: x^(1/3)
  if (b < 0 && !Number.isInteger(e)) {
    const inv = 1 / e;
    if (Math.abs(inv - Math.round(inv)) < 1e-9 && Math.round(inv) % 2 !== 0) return -Math.pow(-b, e);
  }
  return Math.pow(b, e);
}

export function compile(n) {
  switch (n.k) {
    case "num": { const v = n.v; return () => v; }
    case "const": { const v = CONSTS[n.v]; return () => v; }
    case "x": return (x) => x;
    case "neg": { const a = compile(n.a); return (x) => -a(x); }
    case "fn": {
      const f = FUNCS[n.f], a = compile(n.a);
      if (n.p) { const p = compile(n.p); return (x) => Math.pow(f(a(x)), p(x)); }
      return (x) => f(a(x));
    }
  }
  const a = compile(n.a), b = compile(n.b);
  switch (n.k) {
    case "+": return (x) => a(x) + b(x);
    case "-": return (x) => a(x) - b(x);
    case "*": return (x) => a(x) * b(x);
    case "/": return (x) => a(x) / b(x);
    case "^": return (x) => powf(a(x), b(x));
  }
}

export function parse(src) {
  const fn = compile(parseTree(src));
  fn(1.2345);
  return fn;
}

// ---------- dibujo ----------

const fmt = (v) => String(Math.round(v * 1000) / 1000);
const paren = (h) => `<span class="p">(</span>${h}<span class="p">)</span>`;

// Devuelve [html, precedencia]. 1 suma, 2 producto, 4 potencia, 5 átomo.
function render(n) {
  switch (n.k) {
    case "num": return [fmt(n.v), 5];
    case "const": return [n.v === "pi" ? "π" : "e", 5];
    case "x": return ["<i>x</i>", 5];
    case "neg": {
      const [h, p] = render(n.a);
      return ["−" + (p <= 2 && n.a.k !== "/" ? paren(h) : h), 2];
    }
    case "+": case "-": {
      const [ha] = render(n.a);
      let [hb, pb] = render(n.b);
      let op = n.k === "+" ? "+" : "−";
      // a + −b  ->  a − b  (también a + −2x)
      const lead = n.b.k === "neg" ? n.b.a : n.b.k === "*" && n.b.a.k === "neg" ? { k: "*", a: n.b.a.a, b: n.b.b } : null;
      if (lead) {
        op = op === "+" ? "−" : "+";
        [hb, pb] = render(lead);
        if (pb <= 1) hb = paren(hb);
      } else if (n.k === "-" && pb <= 1) hb = paren(hb);
      return [`${ha} ${op} ${hb}`, 1];
    }
    case "*": {
      let [ha, pa] = render(n.a);
      let [hb, pb] = render(n.b);
      if (pa < 2) ha = paren(ha);
      if (pb <= 2 && n.b.k !== "/") hb = paren(hb);
      // 2x, 3sin(x), 2(x+1): sin punto; 2·3, x·2: con punto
      const startsWithNumber = (m) => m.k === "num" || (m.k === "^" && startsWithNumber(m.a)) || m.k === "neg";
      const dot = startsWithNumber(n.b) || (n.a.k === "x" && n.b.k === "x") ? "·" : "";
      return [ha + dot + hb, 2];
    }
    case "/": {
      const [ha] = render(n.a);
      const [hb] = render(n.b);
      return [`<span class="frac"><span>${ha}</span><span>${hb}</span></span>`, 5];
    }
    case "^": {
      let [ha, pa] = render(n.a);
      const [hb] = render(n.b);
      if (pa < 5 || n.a.k === "/" || n.a.k === "^") ha = paren(ha);
      return [`${ha}<sup>${hb}</sup>`, 4];
    }
    case "fn": {
      const [h] = render(n.a);
      if (n.f === "abs") return [`|${h}|`, 5];
      if (n.f === "sqrt" || n.f === "cbrt") {
        return [`<span class="root">${n.f === "cbrt" ? "∛" : "√"}<span>${h}</span></span>`, 5];
      }
      const name = n.f + (n.p ? `<sup>${render(n.p)[0]}</sup>` : "");
      return [`${name}${paren(h)}`, 5];
    }
  }
}

export function toHTML(src) {
  return `<span class="math">${render(parseTree(src))[0]}</span>`;
}
