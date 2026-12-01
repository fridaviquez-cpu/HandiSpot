# HandiSpot hardware integration plan (not production firmware)

The current app uses a real dual-input truth table, but does not directly interface with hardware yet. There is no generic wiring sketch that works correctly for every magnetometer or radar module. Obtain exact models, electrical data sheets and installation permissions before writing firmware.

## Proposed physical arrangement

1. **Magnetometer:** monitor field changes relative to a calibrated baseline (compensate for local environment, temperature and nearby traffic). One magnetic-field change is *not* proof of an accessible permit.
2. **Radar:** independently detect whether a vehicle-size target is present in the parking space; measure/mitigate adjacent-lane false positives, snow and wet pavement.
3. **Controller:** ESP32 or industrial low-power IoT node, with watchdog, fail-safe, device identifier, timestamp, encrypted network connection and update/diagnostic strategy.
4. **Power:** weather-rated sealed enclosure, suitable battery, power calculations and monitored battery voltage. Public-ground installations require the owner's approval and qualified installation.
5. **Network:** secure Wi-Fi/LTE-M/LoRaWAN gateway as appropriate, TLS, per-device secret/certificate and replay prevention. Avoid placing long-lived common API keys in published firmware.

## Example HTTPS payload

```json
{
  "spotId":"HS-101",
  "deviceId":"PILOT-01",
  "magnetometerDetected":true,
  "radarDetected":true
}
```

`POST /api/sensors` with header `Content-Type: application/json` and a valid `x-api-key` (in local pilot). Accepted values are actual booleans. The server uses its own receive time, so it does not trust device clocks for freshness.

| Magnetometer | Radar | Displayed status |
|---|---|---|
| true | true | Occupied |
| false | false | Available |
| true | false | Unknown |
| false | true | Unknown |
| Sensor last updated > 3 min ago | Any | Unknown |

The table is an **initial software rule**, not a replacement for experimental calibration. Field studies may require debouncing, confidence scores, physical-vehicle tests, fault codes, blind zones and event-hysteresis rules.

## Edge camera: privacy-first future design

- Start **without** any camera at all. Two ground sensors can demonstrate occupancy.
- If an authorized later study shows that camera fusion is necessary, process frames on the edge device, keep only minimal anonymous status and discard images immediately.
- Do not have the camera automatically assert whether a person has a legal disability parking permit. A placard may not be visible, camera classifications can be wrong, and human/legal review is required.
- No image, license plate, person identity or placard data is part of the current backend API.

## Minimal test workflow

Start `node server.mjs`. In a second terminal run `bash tools/test-sensors.sh` and verify `occupied`, `unknown` and reset outcomes. Before a real pilot, set `DEMO_MODE=false`, configure TLS and secrets and add a proper sensor identity model and durable database. None of the demo labels establish actual accessible parking rights.
