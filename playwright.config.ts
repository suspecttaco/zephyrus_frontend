import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
    testDir: "e2e",
    testMatch: "**/*.e2e.ts",
    fullyParallel: true,
    forbidOnly: !!process.env["CI"],
    reporter: process.env["CI"] ? "github" : "list",
    use: {
        baseURL: "http://localhost:4200",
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
            url: "http://localhost:3000/api/v1/health",
            env: {
                PORT: "3000",
                PERSISTENCE_DRIVER: "memory",
                QUEUE_DRIVER: "memory",
                LOG_LEVEL: "warn",
                LOGIN_RATE_LIMIT_IP_MAX: "1000",
            },
            reuseExistingServer: !process.env["CI"],
            timeout: 120_000,
        },
        {
            command: "npm start",
            url: "http://localhost:4200",
            reuseExistingServer: !process.env["CI"],
            timeout: 120_000,
        },
    ],
});
