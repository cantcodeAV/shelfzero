/*
 * ShelfZero — Optional ESP32 + DHT22 + Reed Door Sensor Node
 * Reads crate/chamber temperature (°C), relative humidity (%), and magnetic door switch
 * every 3 seconds and POSTs JSON telemetry to the ShelfZero FastAPI backend.
 *
 * Wiring:
 *   - DHT22 DATA -> GPIO 4
 *   - Magnetic Door Reed Switch -> GPIO 15 (INPUT_PULLUP; HIGH = Door Open)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>

#define DHTPIN 4
#define DHTTYPE DHT22
#define DOOR_PIN 15

const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* API_ENDPOINT  = "http://192.168.1.100:8000/api/telemetry/ingest";
const char* NODE_ID       = "TRK-01"; // or "CHM-PMP-EVAP1"

DHT dht(DHTPIN, DHTTYPE);
unsigned long doorOpenStartMs = 0;

void setup() {
  Serial.begin(115200);
  pinMode(DOOR_PIN, INPUT_PULLUP);
  dht.begin();

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected! IP: " + WiFi.localIP().toString());
}

void loop() {
  float rh = dht.readHumidity();
  float tempC = dht.readTemperature();
  bool doorOpen = digitalRead(DOOR_PIN) == HIGH;

  int doorOpenSec = 0;
  if (doorOpen) {
    if (doorOpenStartMs == 0) doorOpenStartMs = millis();
    doorOpenSec = (int)((millis() - doorOpenStartMs) / 1000UL);
  } else {
    doorOpenStartMs = 0;
  }

  if (!isnan(rh) && !isnan(tempC) && WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(API_ENDPOINT);
    http.addHeader("Content-Type", "application/json");

    String payload = String("{") +
      "\"node_id\":\"" + NODE_ID + "\"," +
      "\"temp_c\":" + String(tempC, 2) + "," +
      "\"rh_pct\":" + String(rh, 2) + "," +
      "\"door_open_sec\":" + String(doorOpenSec) +
      "}";

    int status = http.POST(payload);
    Serial.printf("[ShelfZero ESP32] POST %d -> %s\n", status, payload.c_str());
    http.end();
  }

  delay(3000);
}
