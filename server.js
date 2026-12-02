const express = require("express");
const mqtt = require("mqtt");
const path = require("path");
const os = require("os");
const net = require("net");
const crypto = require("crypto");
const { Pool } = require("pg");

const PORT = process.env.PORT || 3000;
const MQTT_PORT = Number(process.env.MQTT_PORT) || 1883;
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN || "";
const USE_BUILTIN_BROKER = !process.env.MQTT_URL && !BRIDGE_TOKEN;
const MQTT_URL = process.env.MQTT_URL || (USE_BUILTIN_BROKER ? "mqtt://127.0.0.1:" + MQTT_PORT : "");
const db = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;

const HANDS = ["left", "right"];
const VALID_DIRS = ["jab", "hook", "uppercut"];

// MQTT broker for the gloves
if (USE_BUILTIN_BROKER) {
  const aedes = require("aedes")();
  const broker = net.createServer(aedes.handle);

  broker.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error("Port " + MQTT_PORT + " is already in use. Is Mosquitto running?");
    } else {
      console.error("Broker error: " + err.message);
    }
    process.exit(1);
  });

  broker.listen(MQTT_PORT, () => {
    console.log("MQTT broker on port " + MQTT_PORT + ". Glove BROKER IP:");
    for (const list of Object.values(os.networkInterfaces())) {
      for (const addr of list) {
        if (addr.family === "IPv4" && !addr.internal) console.log("  " + addr.address);
      }
    }
  });

  aedes.on("client", (c) => {
    if (c.id.startsWith("thiago-glove")) console.log("Glove connected: " + c.id);
  });
  aedes.on("clientDisconnect", (c) => {
    if (c.id.startsWith("thiago-glove")) console.log("Glove disconnected: " + c.id);
  });
}

// Website
const app = express();
app.use(express.static(path.join(__dirname, "public")));
app.use(express.json({ limit: "8kb" }));
require("./progression").registerProgression(app, db);

app.get("/api/health", async (req, res) => {
  if (!db) return res.json({ ok: true, database: "not configured" });
  try {
    await db.query("SELECT 1");
    res.json({ ok: true, database: "connected" });
  } catch (err) {
    console.error("Database health check failed:", err.message);
    res.status(503).json({ ok: false, database: "unavailable" });
  }
});

// Glove status
let brokerConnected = false;
const gloves = {
  left:  { online: false, lastPunch: null },
  right: { online: false, lastPunch: null }
};

function getStatus() {
  return { broker: brokerConnected, gloves: gloves };
}

app.get("/api/gloves", (req, res) => res.json(getStatus()));

// Live punch stream to the browser (Server-Sent Events)
const listeners = new Set();

function broadcast(event, data) {
  const message = "event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n";
  for (const res of listeners) res.write(message);
}

app.get("/api/punches/stream", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no"
  });
  res.flushHeaders();
  res.write("retry: 2000\n\n");
  res.write("event: status\ndata: " + JSON.stringify(getStatus()) + "\n\n");

  listeners.add(res);
  req.on("close", () => listeners.delete(res));
});

// Keep idle connections open
setInterval(() => {
  for (const res of listeners) res.write(": ping\n\n");
}, 15000);

// Punches from the gloves
function receiveGloveMessage(topic, payload) {
  const parts = topic.split("/");
  const hand = parts[1];
  if (!HANDS.includes(hand) || parts.length < 2 || parts.length > 3) return false;

  if (parts.length === 3) {
    if (parts[2] !== "status" || !["online", "offline"].includes(payload)) return false;
    gloves[hand].online = payload === "online";
    broadcast("status", getStatus());
    return true;
  }

  let data;
  try { data = JSON.parse(payload); } catch { return false; }
  if (!VALID_DIRS.includes(data.dir)) return false;
  const punch = {
    hand,
    dir: data.dir,
    strength: Math.min(10, Math.max(1, Math.round(Number(data.strength) || 1)))
  };
  if (!gloves[hand].online) {
    gloves[hand].online = true;
    broadcast("status", getStatus());
  }
  gloves[hand].lastPunch = Date.now();
  console.log(hand + " " + punch.dir + " (strength " + punch.strength + ")");
  broadcast("punch", punch);
  return true;
}

// In cloud mode, the relay posts glove MQTT messages over HTTPS.
// Never expose this endpoint without a secret token.
if (BRIDGE_TOKEN) {
  brokerConnected = true; // HTTPS relay is the glove transport in this mode.
  app.post("/api/gloves/events", (req, res) => {
    const supplied = req.get("x-bridge-token") || "";
    const expected = Buffer.from(BRIDGE_TOKEN);
    const received = Buffer.from(supplied);
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
      return res.status(401).json({ error: "unauthorized" });
    }
    const { topic, payload } = req.body || {};
    if (typeof topic !== "string" || typeof payload !== "string" || !receiveGloveMessage(topic, payload)) {
      return res.status(400).json({ error: "invalid glove event" });
    }
    res.status(204).end();
  });
}

if (MQTT_URL) {
  const client = mqtt.connect(MQTT_URL, {
    clientId: "thiago-server-" + Math.random().toString(16).slice(2, 8),
    reconnectPeriod: 2000,
    connectTimeout: 5000
  });
  client.on("connect", () => {
    brokerConnected = true;
    console.log("Server connected to MQTT");
    client.subscribe(["punch/+", "punch/+/status"]);
    broadcast("status", getStatus());
  });
  client.on("close", () => {
    if (brokerConnected) console.log("MQTT disconnected, retrying...");
    brokerConnected = false;
    broadcast("status", getStatus());
  });
  client.on("error", (err) => console.error("MQTT error: " + err.message));
  client.on("message", (topic, buffer) => receiveGloveMessage(topic, buffer.toString()));
}

app.listen(PORT, () => {
  console.log("Beat the Thiago running at http://localhost:" + PORT);
});
