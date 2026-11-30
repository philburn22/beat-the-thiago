# Cloud deployment — Beat the Thiago (Render)

## Your contribution
The original app has a **frontend** in `public/`, a **Node/Express backend** in `server.js`, and local MQTT support for the ESP32 gloves. This update adds:

- `render.yaml`: cloud configuration for Render (web app + managed PostgreSQL).
- `/api/health`: verifies that the backend is running and can connect to PostgreSQL.
- `relay.js`: forwards physical glove messages securely from a local LAN to the cloud server over HTTPS.
- `BRIDGE_TOKEN` authorization for the cloud event endpoint.
- Updated ESP32 sketches with Wi-Fi credential placeholders (the original ZIP had a real password embedded).

**Important division of work:** This provisions and checks the PostgreSQL database, but does **not** create game tables or save scores. Your database teammate still needs to integrate their database code/schema with `DATABASE_URL`.

## 1. Publish the repository to GitHub

1. Unzip this package. Open the inner `beat-the-thiago` directory (this must be the repository root).
2. Make a new GitHub repository. Upload the contents **of that directory** (including `render.yaml` and `package.json`), not the outer ZIP.
3. Use a private repository if you are unsure whether other code contains secrets. Do not add passwords, `.env` files, API keys, or Render tokens to Git.
4. Coordinate with your teammates so their code is merged before the final deployment.

## 2. Deploy on Render

1. Log in to https://dashboard.render.com/ and connect your GitHub account.
2. Choose **New > Blueprint**, select the repo containing `render.yaml`, and deploy the Blueprint.
3. The Blueprint requests one free **Web Service** (frontend + backend) and one free **PostgreSQL** database. Render creates the secret `BRIDGE_TOKEN` and injects the database connection string as `DATABASE_URL`.
4. Open the Web Service’s assigned `https://....onrender.com` link. The game should load; pressing **A** or **L** should simulate punches.
5. Open `https://YOUR-APP.onrender.com/api/health`. Expect `{"ok":true,"database":"connected"}` once PostgreSQL is reachable.
6. Check `/api/gloves` — the bridge mode will show its transport as available, but both physical gloves remain offline until connected.

**Pricing note:** Render's free Postgres databases expire after 30 days. Free web services can sleep and may be slow to wake. Confirm your presentation/deadline timing and upgrade or recreate resources if needed.

## 3. If you need the REAL ESP32 gloves to work with the cloud game

Render web services expose HTTPS publicly, **not raw MQTT port 1883**. Pointing the ESP32 `BROKER` at the Render URL will not work. Use a laptop on the same Wi-Fi as the gloves as an MQTT-to-HTTPS bridge:

1. On that laptop, install Node.js 18+ and open a terminal in this project folder; run `npm install`.
2. Get the secret from Render dashboard > your web service > **Environment** > `BRIDGE_TOKEN`. Do not post it in Discord or commit it to GitHub.
3. In **PowerShell**, set these variables, substituting the actual values:

   ```powershell
   $env:CLOUD_URL="https://YOUR-APP.onrender.com"
   $env:BRIDGE_TOKEN="PASTE_RENDER_BRIDGE_TOKEN_HERE"
   node relay.js
   ```

4. The terminal displays your local LAN IP. In both `gloves/Left/Left.ino` and `gloves/Right/Right.ino`, set `SSID`, `PASS` and `BROKER` to the actual local Wi-Fi name, password and **relay laptop LAN IP**. Keep `PORT=1883`. Upload the sketches again.
5. Allow the local MQTT relay through the firewall on private networks if prompted. The two gloves and relay laptop must be on the same LAN with working outbound HTTPS. Keep the relay running during the demo.
6. Open the **cloud** Render URL in a browser; gloves should update the game. If no physical gloves are available, keyboard **A** and **L** still work without the relay.

The relay is intentionally a demonstration solution. It depends on a running local laptop, reliable Wi-Fi, and a hosted web service that does not sleep during active use. For a fully cloud-native IoT setup, consider a managed TLS MQTT broker with suitable ESP32 support.

## 4. Database teammate — integration contract

Render injects `DATABASE_URL` automatically into `server.js`. It is a PostgreSQL connection string. The web server checks it with `SELECT 1` on `/api/health`. Your teammate can use the existing `pg` dependency and the `DATABASE_URL` env var to implement tables and queries. Keep database credentials out of frontend JS and out of source control. **Do not mistake a successful health check for completed application data persistence.**

## 5. Deployment evidence for the professor

- Render dashboard showing the Web Service as live.
- Browser showing the hosted game at the `onrender.com` URL.
- `/api/health` showing `database: connected`.
- Render dashboard showing the Postgres resource provisioned (hide credentials).
- When available: show data being saved/retrieved with your database partner's code.
- If physical gloves are needed: record glove events reaching the cloud game via the bridge.

## Changed files (to simplify teammate merging)

- **Changed** `server.js`, `package.json`, `.gitignore`, `gloves/Left/Left.ino`, `gloves/Right/Right.ino`, `README.md`.
- **Added** `render.yaml`, `relay.js`, `.env.example`, `CLOUD_DEPLOYMENT_GUIDE.md`.
- **Unchanged** `public/` frontend and game controls.

## Security follow-up

The original uploaded glove sketches contained a real Wi-Fi password. The copies in this package use placeholders. Change that Wi-Fi password if it is still valid, and remove it from any public repositories or past commits. Never share `BRIDGE_TOKEN` or `DATABASE_URL` publicly.
