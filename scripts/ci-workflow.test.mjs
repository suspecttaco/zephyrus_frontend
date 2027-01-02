import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
const playwright = readFileSync(new URL("../playwright.config.ts", import.meta.url), "utf8");
const code = workflow
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

function block(startPattern, endPattern) {
    const start = code.search(startPattern);
    assert.notEqual(start, -1, `no existe ${startPattern}`);
    const rest = code.slice(start);
    const afterFirstLine = rest.slice(rest.indexOf("\n") + 1);
    const end = afterFirstLine.search(endPattern);
    return end === -1 ? afterFirstLine : afterFirstLine.slice(0, end);
}

function jobs() {
    const body = code.slice(code.indexOf("\njobs:\n") + 7);
    const result = {};
    const names = [...body.matchAll(/^ {2}([a-z0-9-]+):\n/gm)];
    names.forEach((match, index) => {
        const end = names[index + 1]?.index ?? body.length;
        result[match[1]] = body.slice(match.index, end);
    });
    return result;
}

describe("ci.yml", () => {
    test("solo dispara push y pull_request a dev y main", () => {
        const on = block(/^on:\n/m, /^\S/m);
        assert.deepEqual(
            [...on.matchAll(/^ {2}(\w+):$/gm)].map((m) => m[1]),
            ["push", "pull_request"],
        );
        assert.equal([...on.matchAll(/branches: \[dev, main\]/g)].length, 2);
        assert.doesNotMatch(code, /feat\/|chore\/|pull_request_target|workflow_run|schedule:|workflow_dispatch/);
    });

    test("los permisos son exactamente contents: read", () => {
        assert.equal([...code.matchAll(/^\s*permissions:/gm)].length, 1);
        assert.match(code, /^permissions:\n {2}contents: read\n/m);
    });

    test("no usa secretos ni escribe ni publica", () => {
        assert.doesNotMatch(code, /secrets\./);
        assert.doesNotMatch(code, /\bwrite\b/);
        assert.doesNotMatch(code, /\b(release|deploy|publish)\b|docker push|gh release|git push/i);
    });

    test("todo checkout lleva persist-credentials: false", () => {
        const checkouts = [...code.matchAll(/uses: actions\/checkout@v\d+\n((?: {8,}.*\n)+)/g)];
        assert.ok(checkouts.length >= 5);
        for (const checkout of checkouts) {
            assert.match(checkout[1], /persist-credentials: false/);
        }
    });

    test("BACKEND_REF es un commit completo y todos los checkouts del backend lo usan", () => {
        assert.match(code, /^ {2}BACKEND_REF: [0-9a-f]{40}$/m);
        assert.equal([...code.matchAll(/ref: \$\{\{ env\.BACKEND_REF \}\}/g)].length, 3);
        assert.equal([...code.matchAll(/repository: \$\{\{ env\.BACKEND_REPOSITORY \}\}/g)].length, 3);
    });

    test("e2e arranca el doble de Google del backend y apunta la API a él", () => {
        assert.match(playwright, /command: "npm run google:fake",\n\s+cwd: backendDir,/);
        assert.match(playwright, /GOOGLE_AUTH_ISSUER_URL: googleIssuer,/);
        assert.doesNotMatch(jobs()["e2e"], /GOOGLE_/);
    });

    test("e2e desactiva el freno de invitaciones: la suite entera sale de una sola IP", () => {
        assert.match(playwright, /INVITATION_RATE_LIMIT_USER_HOUR: "0",\n\s+INVITATION_RATE_LIMIT_IP_HOUR: "0",/);
    });

    test("las pruebas con PostgreSQL usan su propia base y quedan fuera de la suite principal", () => {
        const job = jobs()["e2e-postgres"];
        assert.match(job, /image: postgres:16-alpine/);
        assert.match(job, /POSTGRES_DB: zephyrus_e2e/);
        assert.match(job, /E2E_DATABASE_URL: postgres:\/\/\S+@localhost:5432\/zephyrus_e2e$/m);
        assert.match(job, /run: npm run e2e:postgres$/m);
        assert.match(playwright, /testIgnore: POSTGRES_SPEC,/);
    });

    test("no usa pgrep ni pkill", () => {
        assert.doesNotMatch(code, /pgrep|pkill/);
    });

    test("los seis jobs existen y todos llevan timeout-minutes", () => {
        const all = jobs();
        assert.deepEqual(Object.keys(all), ["static", "build", "unit", "contract", "e2e", "e2e-postgres"]);
        for (const [name, text] of Object.entries(all)) {
            assert.match(text, /^ {4}timeout-minutes: \d+$/m, `${name} sin timeout-minutes`);
            assert.match(text, /^ {4}runs-on: ubuntu-latest$/m);
        }
    });

    test("la subida de artefactos solo ocurre en fallos y con retención de 7 días", () => {
        const uploads = [...code.matchAll(/^( {6}- name: .*\n(?: {8}.*\n)+)/gm)].filter((m) =>
            m[1].includes("upload-artifact"),
        );
        assert.equal(uploads.length, 3);
        for (const upload of uploads) {
            assert.match(upload[1], /if: failure\(\)/);
            assert.doesNotMatch(upload[1], /always\(\)/);
            assert.match(upload[1], /retention-days: 7/);
            assert.match(upload[1], /if-no-files-found: ignore/);
        }
    });

    test("instala sin scripts, con Node 26 y sin ejecutar husky", () => {
        const installs = [...code.matchAll(/run: npm (ci|install)\b.*$/gm)].map((m) => m[0]);
        assert.ok(installs.length >= 7);
        for (const install of installs) {
            assert.match(install, /npm ci --ignore-scripts$/);
        }
        assert.equal([...code.matchAll(/node-version: "26"/g)].length, 6);
    });

    test("e2e usa la matriz mobile y desktop sin cancelar la hermana", () => {
        const e2e = jobs()["e2e"];
        assert.match(e2e, /fail-fast: false/);
        assert.match(e2e, /project: \[mobile, desktop\]/);
        assert.match(e2e, /shard: \[1, 2, 3, 4\]/);
        assert.match(e2e, /name: e2e \(\$\{\{ matrix\.project \}\} \$\{\{ matrix\.shard \}\}\/4\)/);
        assert.match(e2e, /--project=\$\{\{ matrix\.project \}\} --shard=\$\{\{ matrix\.shard \}\}\/4$/m);
        assert.match(e2e, /name: playwright-\$\{\{ matrix\.project \}\}-\$\{\{ matrix\.shard \}\}$/m);
        assert.doesNotMatch(e2e, /E2E_BACKEND_PORT|E2E_FRONTEND_PORT/);
    });

    test("el contrato apaga el backend por PID aunque falle algo", () => {
        const contract = jobs()["contract"];
        assert.match(contract, /if: always\(\)\n\s+run: kill "\$\(cat "\$RUNNER_TEMP\/backend\.pid"\)"/);
    });
});
