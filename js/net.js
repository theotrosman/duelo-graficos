// Conexión directa entre dos navegadores con PeerJS (WebRTC).
// El que crea la sala registra el id PREFIX + código; el otro se conecta a ese id.
// No hace falta servidor propio: PeerJS usa su servidor público solo para
// presentar a los dos navegadores.

const PEERJS = "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js";
const PREFIX = "duelo-graficos-v1-";
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function load() {
  if (window.Peer) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = PEERJS;
    s.onload = resolve;
    s.onerror = () => reject(new Error("No se pudo cargar la conexión. ¿Tenés internet?"));
    document.head.append(s);
  });
}

export function newCode() {
  let c = "";
  for (let i = 0; i < 5; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return c;
}

export const cleanCode = (s) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

function wrap(conn) {
  const link = {
    onMessage: () => {},
    onClose: () => {},
    send: (msg) => { if (conn.open) conn.send(msg); },
    close: () => { link.onClose = () => {}; conn.close(); },
  };
  conn.on("data", (d) => link.onMessage(d));
  let closed = false;
  const closeOnce = () => { if (!closed) { closed = true; link.onClose(); } };
  conn.on("close", closeOnce);
  conn.on("error", closeOnce);
  return link;
}

const errorText = (e) => ({
  "unavailable-id": "Ese código de sala ya está en uso.",
  "peer-unavailable": "No existe esa sala, o ya se cerró.",
  network: "Se cortó la conexión con el servidor.",
  timeout: "No se pudo conectar con la sala.",
  "browser-incompatible": "Este navegador no soporta el modo online.",
}[e.type] || e.message || `Problema de conexión (${e.type}).`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Si se corta la conexión con el servidor de PeerJS (por ejemplo, la pestaña
// quedó en segundo plano), vuelve a conectarse sola.
function keepAlive(peer) {
  peer.on("disconnected", () => {
    setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 1000);
  });
  peer.on("error", () => {}); // los errores de red se arreglan con la reconexión
}

// Crea la sala. onGuest(link) se llama cada vez que entra alguien.
// max: cuántos invitados a la vez (1 en el duelo, más en el battle royale).
// retries: si el código está tomado (por ejemplo, recargaste la página y el
// servidor todavía no soltó la sala vieja), reintenta.
export async function hostRoom(code, { onGuest, max = 1, retries = 0 }) {
  await load();
  for (let attempt = 0; ; attempt++) {
    const peer = new window.Peer(PREFIX + code);
    try {
      await new Promise((resolve, reject) => {
        peer.on("open", resolve);
        peer.on("error", reject);
      });
    } catch (e) {
      peer.destroy();
      if (e.type === "unavailable-id" && attempt < retries) { await sleep(2000); continue; }
      throw new Error(errorText(e));
    }
    keepAlive(peer);
    let guests = 0;
    peer.on("connection", (conn) => {
      conn.on("open", () => {
        if (guests >= max) { conn.send({ t: "full" }); setTimeout(() => conn.close(), 300); return; }
        guests++;
        let counted = true;
        const release = () => { if (counted) { counted = false; guests--; } };
        conn.on("close", release);
        conn.on("error", release);
        onGuest(wrap(conn));
      });
    });
    return peer;
  }
}

// Entra a una sala existente.
export async function joinRoom(code, { timeout = 12000 } = {}) {
  await load();
  const peer = new window.Peer();
  try {
    await new Promise((resolve, reject) => {
      peer.on("open", resolve);
      peer.on("error", reject);
    });
    const conn = peer.connect(PREFIX + code, { reliable: true });
    await new Promise((resolve, reject) => {
      conn.on("open", resolve);
      peer.on("error", reject);
      setTimeout(() => reject({ type: "timeout" }), timeout);
    });
    keepAlive(peer);
    return { peer, link: wrap(conn) };
  } catch (e) {
    peer.destroy();
    throw new Error(errorText(e));
  }
}
