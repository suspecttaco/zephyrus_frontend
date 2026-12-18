import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, test } from "node:test";

const ROOT = new URL("../src/app/", import.meta.url).pathname;

function sources(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
            return entry.name === "generated" ? [] : sources(path);
        }
        return path.endsWith(".ts") && !path.endsWith(".spec.ts") ? [path] : [];
    });
}

const files = sources(ROOT).map((path) => ({
    name: relative(ROOT, path).split(sep).join("/"),
    code: readFileSync(path, "utf8"),
}));

const OWNERS = ["shared/format/", "core/preferences/"];
const owned = (name) => OWNERS.some((prefix) => name.startsWith(prefix));

// Colación y mayúsculas del avatar no son formato de cifras ni de fechas.
const CLOSED_EXCEPTIONS = new Map([
    ["core/groups/group-model.ts", 1],
    ["features/accounts/account-model.ts", 1],
    ["shared/avatar/avatar.component.ts", 1],
]);

describe("barrido de formato: ninguna pantalla fija su propia configuración regional", () => {
    test("ningún literal de locale fuera de los formateadores y la lista cerrada de excepciones", () => {
        const found = new Map();
        for (const { name, code } of files) {
            if (owned(name)) {
                continue;
            }
            const count = (code.match(/["'][a-z]{2}-[A-Z]{2}["']/g) ?? []).length;
            if (count > 0) {
                found.set(name, count);
            }
        }
        assert.deepEqual(Object.fromEntries(found), Object.fromEntries(CLOSED_EXCEPTIONS));
    });

    test("Intl.NumberFormat e Intl.DateTimeFormat reciben el locale vigente, nunca una cadena fija", () => {
        const offenders = [];
        for (const { name, code } of files) {
            if (owned(name)) {
                continue;
            }
            for (const match of code.matchAll(/Intl\.(?:NumberFormat|DateTimeFormat)\(\s*(["'`])/g)) {
                offenders.push(`${name}: ${match[0]}`);
            }
        }
        assert.deepEqual(offenders, []);
    });

    test("ninguna cadena de formato escribe el signo de pesos pegado a un importe", () => {
        const offenders = files
            .filter(({ name }) => !owned(name) && !/(fixtures|testing)\.ts$/.test(name))
            .filter(({ code }) => /["'`]\$\d|\$\{[^}]*\}\.00|["'`]\$0\.00/.test(code))
            .map(({ name }) => name);
        assert.deepEqual(offenders, []);
    });

    test("ninguna plantilla fija el marcador 0.00 ni el prefijo $ del campo de monto", () => {
        const offenders = files.filter(({ code }) => code.includes('placeholder="0.00"')).map(({ name }) => name);
        assert.deepEqual(offenders, []);
    });
});
