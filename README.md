# Beat the Thiago

A punching game where you fight Professor Thiago using two ESP32 + MPU6050 accelerometer gloves.
Each glove detects jabs, hooks, and uppercuts and sends them to the game in real time.

```
Left glove  --\
               >-- MQTT --> server.js --> browser
Right glove --/
```

## Project files
| Path | Description |
|---|---|
| `server.js` | Node.js backend: MQTT broker, website, live punch stream |
| `public/` | Game frontend (HTML, CSS, JS, Bootstrap) |
| `gloves/Left/Left.ino` | Left glove firmware |
| `gloves/Right/Right.ino` | Right glove firmware |

## Run the game
```
npm install
node server.js
```
Open http://localhost:3000

The server prints this computer's IP address. Put it in `BROKER` at the top of both glove sketches.
If Windows Firewall asks about Node.js, click **Allow**.

## Set up the gloves
1. Install the Arduino libraries **MPU6050** (Electronic Cats) and **PubSubClient** (Nick O'Leary).
2. Select the board **Adafruit Feather ESP32**.
3. Upload `Left.ino` to the left glove and `Right.ino` to the right glove.
4. Strap each board on the back of the hand. Hold still for a second after it powers on.

The gloves and the computer must be on the same 2.4 GHz WiFi network.
When a glove connects, its dot on the game page turns green.

## Wiring (MPU6050 to Feather ESP32)
| MPU6050 | Feather |
|---|---|
| VCC | 3V |
| GND | GND |
| SDA | SDA (23) |
| SCL | SCL (22) |
| AD0 | GND |

## Tuning
The Serial Monitor (115200 baud) shows every punch:
```
[left] hook     str: 6 peak: 7.10g vert:0.18 yaw:  74 mqtt:OK
```
Adjust the values under `Punch tuning` in the sketch:
- Uppercuts not detected: lower `UPPERCUT_VERT`
- Hooks detected as jabs: lower `HOOK_YAW_DEG`
- Jabs detected as hooks: raise `HOOK_YAW_DEG`
- Too sensitive or not sensitive enough: change `TRIGGER_G` and `MIN_PEAK_G`

## Without gloves
Press **A** (left) and **L** (right), use the buttons under the arena, or click Thiago.

## Render cloud deployment

See [CLOUD_DEPLOYMENT_GUIDE.md](CLOUD_DEPLOYMENT_GUIDE.md) for deploying the frontend/backend and PostgreSQL, plus the local MQTT-to-HTTPS relay for the physical gloves.
