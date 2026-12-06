#!/usr/bin/env bash
set -euo pipefail

# RUN_E2E=1 añade las pruebas end to end (arrancan o reutilizan el backend y `npm start`).
# RUN_CONTRACT=1 añade la comprobación del contrato (requiere el backend en http://localhost:3000).
npm run lint
npm run format:check
npm run build
npm test

if [ "${RUN_E2E:-0}" = "1" ]; then
  npm run e2e
fi

if [ "${RUN_CONTRACT:-0}" = "1" ]; then
  npm run api:check
fi
