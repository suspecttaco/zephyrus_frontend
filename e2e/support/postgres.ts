import { execFileSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { fileURLToPath } from "node:url";

export const SPEC = "**/admin-release-notes.e2e.ts";

export const BACKEND_DIR =
    process.env["E2E_BACKEND_DIR"] ?? fileURLToPath(new URL("../../../backend", import.meta.url));

// Una base propia: las pruebas publican, crean cuentas y nombran administradores.
export const DATABASE_URL =
    process.env["E2E_DATABASE_URL"] ?? "postgres://postgres:postgrespassword@localhost:5432/zephyrus_e2e";

export function grantSystemAdmin(email: string): void {
    execFileSync("node", ["--import", "tsx", "src/infrastructure/admin/cli/admin.ts", "grant", email, "--confirm"], {
        cwd: BACKEND_DIR,
        env: { ...process.env, PERSISTENCE_DRIVER: "postgres", DATABASE_URL },
        stdio: ["ignore", "ignore", "inherit"],
    });
}

// Hay como máximo una novedad por fecha y la base conserva las de otras corridas.
export function unusedDate(): string {
    return new Date(Date.UTC(2100, 0, 1 + randomInt(200_000))).toISOString().slice(0, 10);
}
