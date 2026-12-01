#!/usr/bin/env bash
set -euo pipefail
HOST_URL="${1:-http://127.0.0.1:3000}"
echo 'Testing dual sensor agreement...'
curl -fsS -X POST "$HOST_URL/api/demo/simulate" -H 'Content-Type: application/json' -d '{"spotId":"HS-101","magnetometerDetected":true,"radarDetected":true}'
echo
echo 'Testing disagreement -> unknown...'
curl -fsS -X POST "$HOST_URL/api/demo/simulate" -H 'Content-Type: application/json' -d '{"spotId":"HS-101","magnetometerDetected":true,"radarDetected":false}'
echo
echo 'Resetting sample data...'
curl -fsS -X POST "$HOST_URL/api/demo/reset"
echo
