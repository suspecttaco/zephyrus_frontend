import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./ci-flaky-summary.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "flaky-"));
after(() => rmSync(dir, { recursive: true, force: true }));

function entry(title, line, results, projectName = "desktop") {
    return {
        title,
        file: "e2e/a.e2e.ts",
        line,
        tests: [{ projectName, results: results.map((status) => ({ status })) }],
    };
}

function report(...specs) {
    return { suites: [{ title: "e2e/a.e2e.ts", file: "e2e/a.e2e.ts", suites: [{ title: "grupo", specs }] }] };
}

function run(path, summaryName = "summary.md") {
    const summary = join(dir, summaryName);
    writeFileSync(summary, "");
    const result = spawnSync(process.execPath, [script, path], {
        encoding: "utf8",
        env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
    });
    return { ...result, summary: readFileSync(summary, "utf8") };
}

function write(name, content) {
    const path = join(dir, name);
    writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content));
    return path;
}

describe("ci-flaky-summary", () => {
    test("lista una prueba intermitente con aviso y fila en el resumen", () => {
        const path = write("flaky.json", report(entry("abre el menú", 12, ["failed", "passed"])));
        const result = run(path);
        assert.equal(result.status, 0);
        assert.match(
            result.stdout,
            /::warning file=e2e\/a\.e2e\.ts,line=12::grupo › abre el menú \(desktop\) pasó solo tras un reintento/,
        );
        assert.match(result.summary, /\| e2e\/a\.e2e\.ts:12 \| grupo › abre el menú \| desktop \| 2 \|/);
    });

    test("sin intermitentes lo dice y no emite avisos", () => {
        const path = write("clean.json", report(entry("estable", 3, ["passed"])));
        const result = run(path);
        assert.equal(result.status, 0);
        assert.match(result.summary, /Sin pruebas intermitentes\./);
        assert.doesNotMatch(result.stdout, /::warning/);
    });

    test("un informe inexistente termina en 0 sin error", () => {
        const result = run(join(dir, "missing.json"));
        assert.equal(result.status, 0);
        assert.equal(result.stderr, "");
        assert.match(result.summary, /Sin informe de pruebas\./);
    });

    test("un informe mal formado termina en 0 sin error", () => {
        const result = run(write("broken.json", "{ no es json"));
        assert.equal(result.status, 0);
        assert.equal(result.stderr, "");
        assert.match(result.summary, /Sin informe de pruebas\./);
    });

    test("las pruebas omitidas no cuentan como intermitentes", () => {
        const path = write("skipped.json", report(entry("omitida", 5, ["skipped"])));
        const result = run(path);
        assert.match(result.summary, /Sin pruebas intermitentes\./);
        assert.doesNotMatch(result.stdout, /::warning/);
    });

    test("una prueba que falla tras el reintento no es intermitente", () => {
        const path = write("failed.json", report(entry("rota", 9, ["failed", "failed"])));
        const result = run(path);
        assert.equal(result.status, 0);
        assert.match(result.summary, /Sin pruebas intermitentes\./);
        assert.doesNotMatch(result.stdout, /::warning/);
    });

    test("antepone e2e/ a las rutas que el informe da relativas a testDir", () => {
        const spec = entry("abre", 4, ["failed", "passed"]);
        spec.file = "a.e2e.ts";
        const result = run(write("relative.json", report(spec)));
        assert.match(result.stdout, /::warning file=e2e\/a\.e2e\.ts,line=4::/);
    });

    test("sin GITHUB_STEP_SUMMARY escribe solo en la salida", () => {
        const path = write("nosummary.json", report(entry("abre", 1, ["failed", "passed"])));
        const env = { ...process.env };
        delete env.GITHUB_STEP_SUMMARY;
        const result = spawnSync(process.execPath, [script, path], { encoding: "utf8", env });
        assert.equal(result.status, 0);
        assert.match(result.stdout, /::warning/);
    });
});
