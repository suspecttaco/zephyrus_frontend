import { defineConfig, devices } from "@playwright/test";

// Los puertos se pueden cambiar (E2E_BACKEND_PORT, E2E_FRONTEND_PORT) para aislar la suite de otros servidores en marcha.
const backendPort = process.env["E2E_BACKEND_PORT"] ?? "3000";
const frontendPort = process.env["E2E_FRONTEND_PORT"] ?? "4200";
const defaultPorts = backendPort === "3000" && frontendPort === "4200";

export default defineConfig({
    testDir: "e2e",
    testMatch: "**/*.e2e.ts",
    fullyParallel: true,
    forbidOnly: !!process.env["CI"],
    reporter: process.env["CI"] ? "github" : "list",
    use: {
        baseURL: `http://localhost:${frontendPort}`,
        trace: "retain-on-failure",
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
            command: "node --import tsx src/server.ts",
            cwd: "../backend",
            url: `http://localhost:${backendPort}/api/v1/health`,
            env: {
                PORT: backendPort,
                PERSISTENCE_DRIVER: "memory",
                QUEUE_DRIVER: "memory",
                LOG_LEVEL: "warn",
                LOGIN_RATE_LIMIT_IP_MAX: "1000",
                REFRESH_REUSE_GRACE_SECONDS: "3",
                REFRESH_RATE_LIMIT_MAX: "1000",
            },
            reuseExistingServer: !process.env["CI"],
            timeout: 120_000,
        },
        {
            command: defaultPorts
                ? "npm start"
                : `npx ng serve --port ${frontendPort} --proxy-config e2e/support/proxy.conf.cjs`,
            url: `http://localhost:${frontendPort}`,
            ...(defaultPorts ? {} : { env: { E2E_BACKEND_PORT: backendPort, NG_BUILD_CACHE: "false" } }),
            reuseExistingServer: !process.env["CI"],
            timeout: 120_000,
        },
    ],
});
