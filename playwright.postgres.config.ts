import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { BACKEND_DIR, DATABASE_URL, SPEC } from "./e2e/support/postgres";

// Aparte de la suite principal: publicar una novedad hace saltar el aviso a las cuentas de otras pruebas, y solo
// PostgreSQL permite tener un administrador del sistema real.
const backendPort = process.env["E2E_PG_BACKEND_PORT"] ?? "3100";
const frontendPort = process.env["E2E_PG_FRONTEND_PORT"] ?? "4300";
const ci = !!process.env["CI"];
const mailOutbox = fileURLToPath(new URL("./tmp/mail-outbox", import.meta.url));

export default defineConfig({
    testDir: "e2e",
    testMatch: SPEC,
    forbidOnly: ci,
    retries: ci ? 1 : 0,
    workers: 1,
    reporter: ci
        ? [["github"], ["html", { open: "never" }], ["json", { outputFile: "ci-report/results.json" }]]
        : "list",
    use: {
        baseURL: `http://localhost:${frontendPort}`,
        timezoneId: "America/Mexico_City",
        trace: ci ? "off" : "retain-on-failure",
        video: "off",
        screenshot: ci ? "only-on-failure" : "off",
    },
    projects: [
        {
            name: "mobile",
            use: {
                ...devices["Desktop Chrome"],
                viewport: { width: 390, height: 844 },
                isMobile: true,
                hasTouch: true,
            },
        },
        {
            name: "desktop",
            use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
        },
    ],
    webServer: [
        {
            // Sin los scripts de npm del backend: cargan .env y apuntarían a la base de desarrollo.
            command:
                "node --import tsx src/infrastructure/postgres/cli/db.ts migrate && node --import tsx src/server.ts",
            cwd: BACKEND_DIR,
            url: `http://localhost:${backendPort}/api/v1/health`,
            env: {
                PORT: backendPort,
                PERSISTENCE_DRIVER: "postgres",
                DATABASE_URL,
                QUEUE_DRIVER: "memory",
                LOG_LEVEL: "warn",
                LOGIN_RATE_LIMIT_IP_MAX: "1000",
                REFRESH_RATE_LIMIT_MAX: "1000",
                USER_WRITE_QUOTA_PER_DAY: "0",
                REGISTER_RATE_LIMIT_IP_HOUR: "0",
                REGISTER_RATE_LIMIT_IP_DAY: "0",
                // Solo se nombra administrador a un correo confirmado: el enlace sale de este buzón.
                MAIL_DRIVER: "file",
                MAIL_OUTBOX_DIR: mailOutbox,
                APP_PUBLIC_URL: `http://localhost:${frontendPort}`,
                ACCOUNT_EMAIL_RATE_LIMIT_IP_MAX: "100000",
                MAIL_DAILY_CAP: "100000",
            },
            reuseExistingServer: false,
            timeout: 180_000,
        },
        {
            command: `npx ng serve --port ${frontendPort} --proxy-config e2e/support/proxy.conf.cjs`,
            url: `http://localhost:${frontendPort}`,
            env: { E2E_BACKEND_PORT: backendPort, NG_BUILD_CACHE: "false" },
            reuseExistingServer: false,
            timeout: 120_000,
        },
    ],
});
