#!/usr/bin/env bash
set -euo pipefail

# Siempre: typecheck (pruebas unitarias, e2e y playwright.config.ts), lint, formato, build, pruebas unitarias y pruebas de los scripts de CI.
# RUN_E2E=1 añade las pruebas end to end (arrancan o reutilizan el backend y `npm start`).
# RUN_CONTRACT=1 añade la comprobación del contrato y la de los mensajes de validación (api:check requiere el backend en http://localhost:3000; api:messages lee backend/src).
npm run typecheck
npm run lint
npm run format:check
npm run build
npm test
npm run test:scripts

if [ "${RUN_E2E:-0}" = "1" ]; then
  npm run e2e
fi

if [ "${RUN_CONTRACT:-0}" = "1" ]; then
  npm run api:check
  npm run api:messages
fi
