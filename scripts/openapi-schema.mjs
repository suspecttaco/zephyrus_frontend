import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export const SCHEMA_URL = process.env.API_SCHEMA_URL ?? "http://localhost:3000/api/docs-json";
export const SCHEMA_FILE = new URL("../src/app/core/api/generated/schema.d.ts", import.meta.url);

export async function generateToTemp() {
    let response;
    try {
        response = await fetch(SCHEMA_URL, { signal: AbortSignal.timeout(10_000) });
    } catch (cause) {
        throw new Error(
            `No se pudo descargar el OpenAPI de ${SCHEMA_URL}. Arranca el backend (cd ../backend && npm run dev) ` +
                `o define API_SCHEMA_URL. Causa: ${cause instanceof Error ? cause.message : String(cause)}`,
            { cause },
        );
    }
    if (!response.ok) {
        throw new Error(`El OpenAPI de ${SCHEMA_URL} respondió ${response.status}.`);
    }
    const dir = await mkdtemp(join(tmpdir(), "zx-api-"));
    const input = join(dir, "openapi.json");
    const output = join(dir, "schema.d.ts");
    await writeFile(input, await response.text());
    try {
        await run("npx", ["openapi-typescript", input, "--output", output], { cwd: new URL("..", import.meta.url) });
        return {
            output,
            contents: await readFile(output, "utf8"),
            cleanup: () => rm(dir, { recursive: true, force: true }),
        };
    } catch (error) {
        await rm(dir, { recursive: true, force: true });
        throw error;
    }
}
