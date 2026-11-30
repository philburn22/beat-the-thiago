#include <Wire.h>
#include <MPU6050.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <math.h>

// WiFi + server
const char* SSID   = "YOUR_WIFI_NAME";
const char* PASS   = "YOUR_WIFI_PASSWORD";
const char* BROKER = "YOUR_RELAY_COMPUTER_LAN_IP";   // IP of the computer running server.js
const int   PORT   = 1883;

// This glove
const char* HAND         = "right";
const char* PUNCH_TOPIC  = "punch/right";
const char* STATUS_TOPIC = "punch/right/status";
const char* CLIENT_ID    = "thiago-glove-right";

// Punch tuning
const float TRIGGER_G     = 1.8;    // force that starts recording a punch
const float TRIGGER_DPS   = 450.0;  // or this much rotation
const float MIN_PEAK_G    = 2.2;    // weaker than this = not a punch
const float STRONG_G      = 12.0;   // force for max strength (10)
const float UPPERCUT_VERT = 0.55;   // how vertical a punch must be to be an uppercut
const float HOOK_YAW_DEG  = 40.0;   // how far it must swing sideways to be a hook
const unsigned long WINDOW_MS   = 220;  // length of one punch recording
const unsigned long COOLDOWN_MS = 200;  // wait time between punches

// Sensor settings
const unsigned long SAMPLE_US = 2000;  // 500 Hz
const float DT        = SAMPLE_US / 1e6f;
const float ACCEL_LSB = 2048.0f;       // +/-16 g
const float GYRO_LSB  = 16.4f;         // +/-2000 deg/s

MPU6050      mpu;
WiFiClient   espClient;
PubSubClient mqtt(espClient);

bool          mpuReady     = false;
unsigned long lastMpuTry   = 0;
unsigned long lastWifiTry  = 0;
unsigned long lastMqttTry  = 0;
bool          wifiWasUp    = false;
unsigned long lastSampleUs = 0;
unsigned long ledOffAt     = 0;
bool          ledOn        = false;

// Punch detection
enum State { IDLE, CAPTURE, COOLDOWN };
State state = IDLE;
unsigned long stateStart = 0;

float grav[3] = {0, 0, 1};  // which way gravity points (learned while still)
bool  gravInit = false;
float up[3]   = {0, 0, 1};  // "up" direction locked in when a punch starts

float peakLin, sumLin2, sumVert2, yawDeg;

bool initMpu() {
  mpu.initialize();
  if (!mpu.testConnection()) return false;
  mpu.setFullScaleAccelRange(MPU6050_ACCEL_FS_16);
  mpu.setFullScaleGyroRange(MPU6050_GYRO_FS_2000);
  mpu.setDLPFMode(MPU6050_DLPF_BW_98);
  return true;
}

void startCapture() {
  float n = sqrtf(grav[0] * grav[0] + grav[1] * grav[1] + grav[2] * grav[2]);
  if (n < 0.5f) n = 1.0f;
  for (int i = 0; i < 3; i++) up[i] = grav[i] / n;
  peakLin = sumLin2 = sumVert2 = yawDeg = 0;
  state = CAPTURE;
  stateStart = millis();
}

void finishCapture();

// a = accel (g), g = gyro (deg/s)
void processSample(const float a[3], const float g[3]) {
  float aMag = sqrtf(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  float gMag = sqrtf(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]);

  if (!gravInit) {
    for (int i = 0; i < 3; i++) grav[i] = a[i];
    gravInit = true;
  }

  // Motion with gravity removed
  float lin[3] = { a[0] - grav[0], a[1] - grav[1], a[2] - grav[2] };
  float linMag = sqrtf(lin[0] * lin[0] + lin[1] * lin[1] + lin[2] * lin[2]);

  switch (state) {
    case IDLE: {
      // Update gravity only when the hand is still
      bool still = fabsf(aMag - 1.0f) < 0.15f && gMag < 30.0f;
      if (still) for (int i = 0; i < 3; i++) grav[i] += 0.05f * (a[i] - grav[i]);

      if (linMag > TRIGGER_G || gMag > TRIGGER_DPS) startCapture();
      break;
    }

    case CAPTURE: {
      float vert    = lin[0] * up[0] + lin[1] * up[1] + lin[2] * up[2];  // up/down part
      float yawRate = g[0] * up[0] + g[1] * up[1] + g[2] * up[2];        // sideways swing
      if (linMag > peakLin) peakLin = linMag;
      sumLin2  += linMag * linMag;
      sumVert2 += vert * vert;
      yawDeg   += yawRate * DT;
      if (millis() - stateStart >= WINDOW_MS) finishCapture();
      break;
    }

    case COOLDOWN:
      if (millis() - stateStart >= COOLDOWN_MS) state = IDLE;
      break;
  }
}

void finishCapture() {
  state = COOLDOWN;
  stateStart = millis();

  if (peakLin < MIN_PEAK_G) return;

  // Pick the punch type
  float vertFrac = sumLin2 > 0 ? sumVert2 / sumLin2 : 0;
  const char* dir;
  if (vertFrac >= UPPERCUT_VERT)          dir = "uppercut";
  else if (fabsf(yawDeg) >= HOOK_YAW_DEG) dir = "hook";
  else                                    dir = "jab";

  // Strength 1-10
  float s = 1.0f + 9.0f * (peakLin - MIN_PEAK_G) / (STRONG_G - MIN_PEAK_G);
  int strength = constrain((int)lroundf(s), 1, 10);

  char buf[96];
  snprintf(buf, sizeof(buf), "{\"hand\":\"%s\",\"dir\":\"%s\",\"strength\":%d}", HAND, dir, strength);

  bool sent = mqtt.connected() && mqtt.publish(PUNCH_TOPIC, buf);
  Serial.printf("[%s] %-8s str:%2d peak:%5.2fg vert:%.2f yaw:%4.0f mqtt:%s\n",
                HAND, dir, strength, peakLin, vertFrac, yawDeg, sent ? "OK" : "FAIL");

  digitalWrite(LED_BUILTIN, HIGH);
  ledOn = true;
  ledOffAt = millis() + 60;
}

void sensorTask() {
  unsigned long nowUs = micros();
  if (nowUs - lastSampleUs < SAMPLE_US) return;
  if (nowUs - lastSampleUs > 10 * SAMPLE_US) lastSampleUs = nowUs;  // fell behind, resync
  else lastSampleUs += SAMPLE_US;

  int16_t ax, ay, az, gx, gy, gz;
  mpu.getMotion6(&ax, &ay, &az, &gx, &gy, &gz);
  const float a[3] = { ax / ACCEL_LSB, ay / ACCEL_LSB, az / ACCEL_LSB };
  const float g[3] = { gx / GYRO_LSB,  gy / GYRO_LSB,  gz / GYRO_LSB };
  processSample(a, g);
}

void networkTask() {
  unsigned long now = millis();

  // WiFi
  if (WiFi.status() != WL_CONNECTED) {
    if (wifiWasUp) { Serial.println("WiFi lost, reconnecting..."); wifiWasUp = false; }
    if (now - lastWifiTry > 10000) {
      lastWifiTry = now;
      WiFi.disconnect();
      WiFi.begin(SSID, PASS);
    }
    return;
  }
  if (!wifiWasUp) {
    wifiWasUp = true;
    Serial.print("WiFi OK: ");
    Serial.println(WiFi.localIP());
  }

  // MQTT
  if (!mqtt.connected()) {
    if (now - lastMqttTry > 2000) {
      lastMqttTry = now;
      // Server sees "offline" if this glove drops
      if (mqtt.connect(CLIENT_ID, nullptr, nullptr, STATUS_TOPIC, 0, true, "offline")) {
        espClient.setNoDelay(true);
        mqtt.publish(STATUS_TOPIC, "online", true);
        Serial.println("MQTT connected");
      } else {
        Serial.printf("MQTT failed rc=%d, retrying\n", mqtt.state());
      }
    }
    return;
  }
  mqtt.loop();
}

void ledTask() {
  unsigned long now = millis();
  if (!mpuReady) {  // fast blink = sensor not found
    digitalWrite(LED_BUILTIN, (now / 100) % 2);
    return;
  }
  if (ledOn && (long)(now - ledOffAt) >= 0) {
    digitalWrite(LED_BUILTIN, LOW);
    ledOn = false;
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.printf("\n=== Beat the Thiago: %s glove ===\n", HAND);

  Wire.begin();
  Wire.setClock(400000);
  mpuReady = initMpu();
  Serial.println(mpuReady ? "MPU6050 OK" : "MPU6050 not found, check wiring");

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // faster punches
  WiFi.setAutoReconnect(true);
  WiFi.begin(SSID, PASS);
  lastWifiTry = millis();

  mqtt.setServer(BROKER, PORT);
  mqtt.setKeepAlive(10);
  mqtt.setSocketTimeout(2);

  lastSampleUs = micros();
  Serial.println("Hold still for a second, then punch!");
}

void loop() {
  networkTask();

  if (mpuReady) {
    sensorTask();
  } else if (millis() - lastMpuTry > 1000) {  // retry the sensor
    lastMpuTry = millis();
    mpuReady = initMpu();
    if (mpuReady) Serial.println("MPU6050 OK");
  }

  ledTask();
}
