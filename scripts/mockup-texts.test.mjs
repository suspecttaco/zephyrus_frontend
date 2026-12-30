import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { missingStrings, mockupStrings } from "./mockup-texts.mjs";

const script = fileURLToPath(new URL("./mockup-texts.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "mockup-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const HTML = `<html><head><title>Panel  — Demo</title><style>.a{}</style></head><body>
<nav class="hidden md:flex"><a>Inicio</a></nav>
<button aria-label="Actualizar saldos" title="Recargar"><span class="material-symbols-outlined">refresh</span></button>
<input placeholder="Buscar" />
<p>
    Sin    gastos
</p>
<img alt="Logo" /><script>const x = "no";</script>
</body></html>`;

describe("mockupStrings", () => {
    test("reúne título, nodos, atributos y variantes responsivas, sin guiones ni estilos", () => {
        const found = mockupStrings(HTML);
        assert.deepEqual(
            found.map((entry) => [entry.kind, entry.text, entry.variant]),
            [
                ["titulo", "Panel — Demo", ""],
                ["texto", "Inicio", "hidden md:flex"],
                ["icono", "refresh", ""],
                ["texto", "Sin gastos", ""],
                ["aria-label", "Actualizar saldos", ""],
                ["title", "Recargar", ""],
                ["placeholder", "Buscar", ""],
                ["alt", "Logo", ""],
            ],
        );
    });

    test("señala lo que la app no tiene, sin distinguir mayúsculas y sin contar iconos", () => {
        const missing = missingStrings(mockupStrings(HTML), "panel — demo\nSIN GASTOS\nBuscar\nInicio");
        assert.deepEqual(
            missing.map((entry) => entry.text),
            ["Actualizar saldos", "Recargar", "Logo"],
        );
    });

    test("la orden acepta la carpeta del mockup y falla sin argumentos", () => {
        writeFileSync(join(dir, "code.html"), HTML);
        const listed = spawnSync(process.execPath, [script, dir], { encoding: "utf8" });
        assert.equal(listed.status, 0);
        assert.match(listed.stdout, /^texto\tInicio\t\[hidden md:flex\]$/m);
        assert.equal(spawnSync(process.execPath, [script], { encoding: "utf8" }).status, 1);
    });
});
