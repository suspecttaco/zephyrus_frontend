import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { PALETTES, PALETTE_KEY, THEME_COLORS, THEME_KEY } from "./theme.service";

const SCRIPT = readFileSync("public/theme-init.js", "utf8");

function run(storage: () => Storage): { attribute: string | null; palette: string | null; color: string } {
    const root = document.documentElement;
    root.removeAttribute("data-theme");
    root.removeAttribute("data-palette");
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = THEME_COLORS.bosque[0];
    document.head.append(meta);
    const sandbox = { document };
    Object.defineProperty(sandbox, "localStorage", { get: storage });
    try {
        runInNewContext(SCRIPT, sandbox);
        return {
            attribute: root.getAttribute("data-theme"),
            palette: root.getAttribute("data-palette"),
            color: meta.content,
        };
    } finally {
        meta.remove();
        root.removeAttribute("data-theme");
        root.removeAttribute("data-palette");
    }
}

function storageWith(theme: string | null, palette: string | null = null): () => Storage {
    const values: Record<string, string | null> = { [THEME_KEY]: theme, [PALETTE_KEY]: palette };
    return () => ({ getItem: (key: string) => values[key] ?? null }) as Storage;
}

const BASE = { attribute: null, palette: null, color: THEME_COLORS.bosque[0] };

describe("public/theme-init.js", () => {
    it("con «dark» guardado fija el atributo y el color oscuro", () => {
        expect(run(storageWith("dark"))).toEqual({
            attribute: "dark",
            palette: null,
            color: THEME_COLORS.bosque[1],
        });
    });

    it.each([null, "light", "otro"])("con %j no cambia nada (claro)", (value) => {
        expect(run(storageWith(value))).toEqual(BASE);
    });

    it.each(PALETTES)("con la paleta %s fija su atributo y su color en claro y en oscuro", (palette) => {
        const attribute = palette === "bosque" ? null : palette;
        expect(run(storageWith(null, palette))).toEqual({
            attribute: null,
            palette: attribute,
            color: THEME_COLORS[palette][0],
        });
        expect(run(storageWith("dark", palette))).toEqual({
            attribute: "dark",
            palette: attribute,
            color: THEME_COLORS[palette][1],
        });
    });

    it.each(["MARINO", "bbva", "", "toString", "__proto__"])("la paleta desconocida %j cae en la base", (value) => {
        expect(run(storageWith(null, value))).toEqual(BASE);
        expect(run(storageWith("dark", value))).toEqual({
            attribute: "dark",
            palette: null,
            color: THEME_COLORS.bosque[1],
        });
    });

    it("con localStorage que lanza no falla y deja el claro base", () => {
        const throwing = () => {
            throw new Error("denegado");
        };
        expect(run(throwing)).toEqual(BASE);
    });

    it("las claves y los colores del script coinciden con los del servicio", () => {
        expect(SCRIPT).toContain(`"${THEME_KEY}"`);
        expect(SCRIPT).toContain(`"${PALETTE_KEY}"`);
        for (const palette of PALETTES) {
            expect(SCRIPT).toContain(`${palette}: ["${THEME_COLORS[palette][0]}", "${THEME_COLORS[palette][1]}"]`);
        }
    });
});
