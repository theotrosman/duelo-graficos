// Dibuja ejes, grilla y curvas en un canvas. Vista fija de -10 a 10.

export const VIEW = 10;

export function makePlot(canvas) {
  const ctx = canvas.getContext("2d");
  let size = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    size = canvas.clientWidth;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const sx = (x) => ((x + VIEW) / (2 * VIEW)) * size;
  const sy = (y) => ((VIEW - y) / (2 * VIEW)) * size;

  function grid() {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.lineWidth = 1;
    for (let i = -VIEW; i <= VIEW; i++) {
      ctx.strokeStyle = i === 0 ? "#8a8a8a" : i % 5 === 0 ? "#dcdcdc" : "#efefef";
      const p = Math.round(sx(i)) + 0.5;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
      const q = Math.round(sy(i)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, q); ctx.lineTo(size, q); ctx.stroke();
    }
    ctx.fillStyle = "#9a9a9a";
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = -VIEW + 2; i < VIEW; i += 2) {
      if (i === 0) continue;
      ctx.fillText(i, sx(i), sy(0) + 4);
    }
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = -VIEW + 2; i < VIEW; i += 2) {
      if (i === 0) continue;
      ctx.fillText(i, sx(0) - 5, sy(i));
    }
  }

  function curve(f, color, width = 2.5, dash = null) {
    if (!f) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    const steps = size * 2;
    let prev = null;
    for (let i = 0; i <= steps; i++) {
      const x = -VIEW + (2 * VIEW * i) / steps;
      let y;
      try { y = f(x); } catch { y = NaN; }
      const ok = Number.isFinite(y);
      if (!ok) { prev = null; continue; }
      const cy = Math.max(-VIEW * 3, Math.min(VIEW * 3, y));
      // corta en saltos grandes (asíntotas verticales)
      if (prev !== null && Math.abs(cy - prev) > VIEW * 1.5 && Math.sign(cy) !== Math.sign(prev)) prev = null;
      if (prev === null) ctx.moveTo(sx(x), sy(cy));
      else ctx.lineTo(sx(x), sy(cy));
      prev = cy;
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function dot(x, y, color) {
    if (Math.abs(x) > VIEW || Math.abs(y) > VIEW) return;
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx(x), sy(y), 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  resize();
  return { resize, grid, curve, dot };
}

// Precisión de 0 a 100: qué tan cerca queda la curva g de la curva f.
// lenient: no cuenta los puntos donde la respuesta correcta no existe.
export function accuracy(f, g, { lenient = false } = {}) {
  if (!g) return 0;
  const N = 800;
  const clamp = (v) => Math.max(-VIEW - 2, Math.min(VIEW + 2, v));
  let sum = 0, n = 0;
  for (let i = 0; i <= N; i++) {
    const x = -VIEW + (2 * VIEW * i) / N;
    let t, y;
    try { t = f(x); } catch { t = NaN; }
    try { y = g(x); } catch { y = NaN; }
    const tOk = Number.isFinite(t), yOk = Number.isFinite(y);
    if (!tOk && !yOk) continue;
    if (!tOk && lenient) continue;
    if (tOk !== yOk) {
      const v = tOk ? t : y;
      if (Math.abs(v) <= VIEW) { sum += 4; n++; }
      continue;
    }
    if (Math.abs(t) > VIEW && Math.abs(y) > VIEW && Math.sign(t) === Math.sign(y)) continue;
    sum += Math.min(6, Math.abs(clamp(t) - clamp(y)));
    n++;
  }
  if (n === 0) return 0;
  const mean = sum / n;
  if (mean < 0.003) return 100;
  return Math.min(99.9, Math.round(1000 * Math.exp(-mean / 3)) / 10);
}

// Para integrales: cuánto hay que subir o bajar g para que calce con f
// (la constante C no importa). Usa la mediana de la diferencia.
export function verticalOffset(f, g) {
  const d = [];
  for (let i = 0; i <= 400; i++) {
    const x = -VIEW + (2 * VIEW * i) / 400;
    let t, y;
    try { t = f(x); y = g(x); } catch { continue; }
    if (Number.isFinite(t) && Number.isFinite(y) && Math.abs(t) <= VIEW * 2) d.push(y - t);
  }
  if (!d.length) return 0;
  d.sort((a, b) => a - b);
  return d[Math.floor(d.length / 2)];
}
