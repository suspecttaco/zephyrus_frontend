import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { SPEC as POSTGRES_SPEC } from "./e2e/support/postgres";

// Los puertos se pueden cambiar (E2E_BACKEND_PORT, E2E_FRONTEND_PORT) para aislar la suite de otros servidores en marcha.
const backendPort = process.env["E2E_BACKEND_PORT"] ?? "3000";
const frontendPort = process.env["E2E_FRONTEND_PORT"] ?? "4200";
// E2E_BACKEND_DIR permite probar contra otra copia del backend sin tocar ../backend.
const backendDir = process.env["E2E_BACKEND_DIR"] ?? "../backend";
const googlePort = process.env["E2E_GOOGLE_PORT"] ?? "4599";
// Otro sitio que la app, como el Google real: la cookie de la vuelta cruza igual que en producción.
const googleIssuer = `http://127.0.0.1:${googlePort}`;
const googleClient = { GOOGLE_AUTH_CLIENT_ID: "fake-client", GOOGLE_AUTH_CLIENT_SECRET: "fake-secret" };
const defaultPorts = backendPort === "3000" && frontendPort === "4200";
const ci = !!process.env["CI"];
// En tmp/ (ignorado por git y fuera de los artefactos): los correos llevan enlaces que abren cuentas.
const mailOutbox = fileURLToPath(new URL("./tmp/mail-outbox", import.meta.url));

export default defineConfig({
    testDir: "e2e",
    testMatch: "**/*.e2e.ts",
    // Necesita PostgreSQL: corre con playwright.postgres.config.ts.
    testIgnore: POSTGRES_SPEC,
    fullyParallel: true,
    forbidOnly: ci,
    retries: ci ? 1 : 0,
    workers: ci ? 2 : undefined,
    reporter: ci
        ? [["github"], ["html", { open: "never" }], ["json", { outputFile: "ci-report/results.json" }]]
        : "list",
    use: {
        baseURL: `http://localhost:${frontendPort}`,
        // Las pruebas calculan «hoy» en esta zona (e2e/support/accounts.ts); sin fijarla al navegador, un equipo en UTC desfasa el día cada noche.
        timezoneId: "America/Mexico_City",
        // Las trazas llevan Authorization, cookies y contraseñas; los artefactos de un repositorio público los puede bajar cualquiera.
        trace: ci ? "off" : "retain-on-failure",
        video: "off",
        screenshot: ci ? "only-on-failure" : "off",
    },
    projects: [
        {
            name: "mobile",
            use: {
                ...devices["Desktop Chrome"],
                viewport: { width: 412, height: 915 },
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
            command: "npm run google:fake",
            cwd: backendDir,
            url: `${googleIssuer}/certs`,
            env: { GOOGLE_FAKE_PORT: googlePort, ...googleClient },
            reuseExistingServer: false,
            timeout: 120_000,
        },
        {
            command: "node --import tsx src/server.ts",
            cwd: backendDir,
            url: `http://localhost:${backendPort}/api/v1/health`,
            env: {
                PORT: backendPort,
                PERSISTENCE_DRIVER: "memory",
                QUEUE_DRIVER: "memory",
                LOG_LEVEL: "warn",
                LOGIN_RATE_LIMIT_IP_MAX: "1000",
                REFRESH_REUSE_GRACE_SECONDS: "3",
                REFRESH_RATE_LIMIT_MAX: "1000",
                MAIL_DRIVER: "file",
                MAIL_OUTBOX_DIR: mailOutbox,
                APP_PUBLIC_URL: `http://localhost:${frontendPort}`,
                // La suite da de alta cientos de cuentas desde la misma IP y cada alta manda un correo.
                ACCOUNT_EMAIL_RATE_LIMIT_IP_MAX: "100000",
                MAIL_DAILY_CAP: "100000",
                // Frenos de producto que la suite entera, desde una IP, agotaría.
                USER_WRITE_QUOTA_PER_DAY: "0",
                REGISTER_RATE_LIMIT_IP_HOUR: "0",
                REGISTER_RATE_LIMIT_IP_DAY: "0",
                INVITATION_RATE_LIMIT_USER_HOUR: "0",
                INVITATION_RATE_LIMIT_IP_HOUR: "0",
                ...googleClient,
                GOOGLE_AUTH_ISSUER_URL: googleIssuer,
                GOOGLE_AUTH_RATE_LIMIT_IP_MAX: "100000",
            },
            // Un backend ya encendido no tendría el buzón de archivo.
            reuseExistingServer: false,
            timeout: 120_000,
        },
        {
            command: defaultPorts
                ? "npm start"
                : `npx ng serve --port ${frontendPort} --proxy-config e2e/support/proxy.conf.cjs`,
            url: `http://localhost:${frontendPort}`,
            ...(defaultPorts ? {} : { env: { E2E_BACKEND_PORT: backendPort, NG_BUILD_CACHE: "false" } }),
            reuseExistingServer: !ci,
            timeout: 120_000,
        },
    ],
});
