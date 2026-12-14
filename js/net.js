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
    close: () => conn.close(),
  };
  conn.on("data", (d) => link.onMessage(d));
  conn.on("close", () => link.onClose());
  conn.on("error", () => link.onClose());
  return link;
}

const errorText = (e) => ({
  "unavailable-id": "Ese código de sala ya está en uso.",
  "peer-unavailable": "No existe esa sala, o ya se cerró.",
  network: "Se cortó la conexión con el servidor.",
  "browser-incompatible": "Este navegador no soporta el modo online.",
}[e.type] || `Problema de conexión (${e.type || e.message}).`);

// Crea la sala. onGuest(link) se llama cuando entra el rival.
// max: cuántos invitados acepta (1 en el duelo, más en el battle royale).
// accepting(): si devuelve false, rechaza (por ejemplo, partida ya empezada).
export async function hostRoom(code, { onGuest, onError, max = 1, accepting = () => true }) {
  await load();
  const peer = new window.Peer(PREFIX + code);
  let guests = 0;
  peer.on("error", (e) => onError(errorText(e)));
  peer.on("connection", (conn) => {
    conn.on("open", () => {
      if (guests >= max || !accepting()) { conn.send({ t: "full" }); setTimeout(() => conn.close(), 300); return; }
      guests++;
      const link = wrap(conn);
      conn.on("close", () => guests--);
      onGuest(link);
    });
  });
  await new Promise((resolve) => peer.on("open", resolve));
  return peer;
}

// Entra a una sala existente.
export async function joinRoom(code, { onError }) {
  await load();
  const peer = new window.Peer();
  peer.on("error", (e) => onError(errorText(e)));
  await new Promise((resolve) => peer.on("open", resolve));
  const conn = peer.connect(PREFIX + code, { reliable: true });
  await new Promise((resolve) => conn.on("open", resolve));
  return { peer, link: wrap(conn) };
}
