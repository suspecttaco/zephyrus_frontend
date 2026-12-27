import { readFileSync } from "node:fs";
import { PALETTE_TOKENS } from "../../../e2e/tokens";
import { PALETTES, THEME_COLORS } from "../core/theme/theme.service";
import { parseBlocks, resolveTokens } from "./theme-css";

const THEME = readFileSync("src/styles/theme.css", "utf8");
const THEMES = readFileSync("public/themes.css", "utf8");
const BLOCKS = parseBlocks(`${THEME}\n${THEMES}`);
const MODES = ["light", "dark"] as const;
const VARIANTS = PALETTES.filter((palette) => palette !== "bosque");

const tokensOf = (palette: (typeof PALETTES)[number], mode: "light" | "dark") => {
    const { "--zx-scrim": _scrim, ...tokens } = PALETTE_TOKENS[palette][mode];
    return tokens;
};
const block = (selector: string) => BLOCKS.get(selector) ?? {};
const colorsOf = (tokens: Record<string, string>) =>
    Object.fromEntries(Object.entries(tokens).filter(([name]) => !name.startsWith("--zx-swatch-")));

describe("public/themes.css", () => {
    it("ofrece exactamente las cuatro paletas, con la base sin atributo", () => {
        expect(PALETTES).toEqual(["bosque", "marino", "arcilla", "ciruela"]);
        const named = [...THEMES.matchAll(/data-palette="([a-z]+)"/g)].map((match) => match[1]);
        expect([...new Set(named)]).toEqual(VARIANTS);
    });

    it.each(PALETTES.flatMap((palette) => MODES.map((mode) => [palette, mode] as const)))(
        "%s en %s resuelve los tokens esperados",
        (palette, mode) => {
            expect(colorsOf(resolveTokens(BLOCKS, palette, mode))).toEqual(tokensOf(palette, mode));
        },
    );

    it.each([
        ["bosque", "#143d2b", "#b45309", "#f8f6f1", "#6ee7b7", "#fbbf24", "#121412"],
        ["marino", "#022448", "#a53c19", "#f8f9ff", "#adc8f5", "#ffb59f", "#031427"],
        ["arcilla", "#6e2517", "#37675a", "#fff8f5", "#ffb4a5", "#9fd1c0", "#17130f"],
        ["ciruela", "#32102f", "#176967", "#fbf8ff", "#ebb7df", "#8bd3d0", "#121319"],
    ] as const)(
        "%s lleva primary, secondary y background del sistema de diseño y su theme-color",
        (palette, ...colors) => {
            const read = (mode: "light" | "dark") => {
                const tokens = resolveTokens(BLOCKS, palette, mode);
                return ["--zx-primary", "--zx-secondary", "--zx-background"].map((name) => tokens[name]);
            };
            expect([...read("light"), ...read("dark")]).toEqual(colors);
            expect(THEME_COLORS[palette]).toEqual([colors[2].toUpperCase(), colors[5].toUpperCase()]);
        },
    );

    it.each(VARIANTS)("%s redefine en oscuro cada token que redefine en claro", (palette) => {
        const light = Object.keys(block(`:root[data-palette="${palette}"]`));
        const dark = Object.keys(block(`:root[data-palette="${palette}"][data-theme="dark"]`));
        expect(light.length).toBeGreaterThan(30);
        expect(dark).toEqual(light);
    });

    it("el oscuro base cubre todos los colores del claro y ya no está en theme.css", () => {
        const dark = block(':root[data-theme="dark"]');
        const light = Object.keys(parseBlocks(THEME).get(":root") ?? {});
        expect(Object.keys(dark)).toEqual(expect.arrayContaining(light));
        expect(THEME).not.toContain(':root[data-theme="dark"]');
        expect(THEMES).toContain("color-scheme: dark;");
    });

    it("el oscuro base va antes que las paletas para que estas lo pisen", () => {
        expect(THEMES.indexOf(':root[data-theme="dark"]')).toBeLessThan(THEMES.indexOf("data-palette"));
    });

    it.each(VARIANTS)("%s no toca éxito, error, advertencia ni información", (palette) => {
        for (const selector of [
            `:root[data-palette="${palette}"]`,
            `:root[data-palette="${palette}"][data-theme="dark"]`,
        ]) {
            expect(Object.keys(block(selector)).filter((name) => /success|error|warning|info/.test(name))).toEqual([]);
        }
    });

    it.each(MODES)("las muestras en %s son el primary y el secondary de cada paleta", (mode) => {
        const swatches = resolveTokens(BLOCKS, "bosque", mode);
        for (const palette of PALETTES) {
            const tokens = resolveTokens(BLOCKS, palette, mode);
            expect(swatches[`--zx-swatch-${palette}-1`]).toBe(tokens["--zx-primary"]);
            expect(swatches[`--zx-swatch-${palette}-2`]).toBe(tokens["--zx-secondary"]);
        }
    });

    const colorNames = Object.keys(resolveTokens(BLOCKS, "bosque", "light"));

    it("registra como <color> heredable cada token de color que cambia con el tema o la paleta", () => {
        const registered = [...THEMES.matchAll(/@property (--zx-[a-z0-9-]+) \{([^}]*)\}/g)];
        expect(registered.map((match) => match[1]).sort()).toEqual([...colorNames].sort());
        for (const [, name, body] of registered) {
            expect(body, name).toContain('syntax: "<color>";');
            expect(body, name).toContain("inherits: true;");
        }
    });

    it("el fundido transiciona solo esas variables en la raíz, no los elementos", () => {
        const rule = /:root\.zx-theme-fade \{([^}]*)\}/.exec(THEMES)?.[1] ?? "";
        const listed = /transition-property:([^;]*);/.exec(rule)?.[1] ?? "";
        expect(
            listed
                .split(",")
                .map((name) => name.trim())
                .sort(),
        ).toEqual([...colorNames].sort());
        expect(rule).toContain("transition-duration: var(--zx-duration-slow);");
        expect(THEMES).not.toMatch(/zx-theme-fade\s*(\*|,)/);
        expect(THEMES).not.toContain("view-transition");
    });

    it("index.html lo enlaza bloqueante, sin CSS crítico y antes del script del tema", () => {
        const index = readFileSync("src/index.html", "utf8");
        const link = '<link rel="stylesheet" href="themes.css" data-beasties-skip />';
        expect(index).toContain(link);
        expect(index.indexOf(link)).toBeLessThan(index.indexOf('<script src="theme-init.js">'));
    });
});
