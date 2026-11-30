// Run on the same LAN as the ESP32 gloves: node relay.js
// Set CLOUD_URL and BRIDGE_TOKEN in this computer's environment first.
const net = require("net");
const os = require("os");
const aedes = require("aedes")();
const port = Number(process.env.MQTT_PORT) || 1883;
const baseUrl = (process.env.CLOUD_URL || "").replace(/\/$/, "");
const token = process.env.BRIDGE_TOKEN || "";
if (!/^https:\/\/[^/]+/.test(baseUrl) || !token) {
  console.error("Set CLOUD_URL=https://your-app.onrender.com and BRIDGE_TOKEN first.");
  process.exit(1);
}

// Process events in order to avoid punches arriving out of sequence.
let queue = Promise.resolve();
function sendEvent(topic, payload) {
  queue = queue.catch(() => {}).then(async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(baseUrl + "/api/gloves/events", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-bridge-token": token },
          body: JSON.stringify({ topic, payload }),
          signal: AbortSignal.timeout(10000)
        });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return;
      } catch (e) {
        console.error("Cloud forwarding failed (attempt " + attempt + "):", e.message);
        if (attempt < 3) await new Promise(r => setTimeout(r, 500 * attempt));
      }
    }
  });
}

aedes.on("publish", (packet, client) => {
  if (!client) return; // ignore retained packets re-emitted internally
  const topic = packet.topic;
  if (/^punch\/(left|right)(\/status)?$/.test(topic)) {
    sendEvent(topic, packet.payload.toString());
  }
});
aedes.on("clientDisconnect", client => {
  if (client.id === "thiago-glove-left" || client.id === "thiago-glove-right") {
    const hand = client.id.endsWith("left") ? "left" : "right";
    sendEvent("punch/" + hand + "/status", "offline");
  }
});
const server = net.createServer(aedes.handle);
server.listen(port, "0.0.0.0", () => {
  console.log("Local glove MQTT relay listening on port", port);
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const x of entries) if (x.family === "IPv4" && !x.internal) console.log("Glove BROKER IP:", x.address);
  }
});
