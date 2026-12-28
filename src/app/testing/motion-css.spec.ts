import { readFileSync } from "node:fs";

const CSS = readFileSync("src/styles/motion.css", "utf8");
const MARKER = "@media (prefers-reduced-motion: reduce) {";
const split = CSS.indexOf(MARKER);
const BASE = CSS.slice(0, split);
const REDUCED = CSS.slice(split);

const classes = [...BASE.matchAll(/^\.(zx-[a-z-]+)\s*\{/gm)].map((match) => match[1]);

function rule(css: string, name: string): string {
    const found = new RegExp(String.raw`\.${name}\b[^{]*\{([^}]*)\}`).exec(css);
    return found?.[1] ?? "";
}

describe("motion.css", () => {
    it("declara las clases de movimiento esperadas", () => {
        expect(classes).toEqual(
            expect.arrayContaining([
                "zx-route-enter",
                "zx-surface-in",
                "zx-surface-out",
                "zx-scrim",
                "zx-sheet-panel",
                "zx-skeleton-block",
                "zx-field-shake",
                "zx-error-msg",
            ]),
        );
    });

    it("la hoja «Más» entra y sale por abajo con los tokens de superficie y el velo es el del sistema de diseño", () => {
        expect(rule(BASE, "zx-sheet-panel")).toContain(
            "zx-sheet-in var(--duration-surface-enter) var(--ease-surface-enter)",
        );
        expect(rule(BASE, "zx-sheet-out")).toContain(
            "zx-sheet-out var(--duration-surface-exit) var(--ease-surface-exit)",
        );
        expect(/@keyframes zx-sheet-in \{([\s\S]*?)\n\}/.exec(BASE)?.[1]).toContain("translateY(100%)");
        expect(BASE).toContain("--zx-scrim: rgb(24 24 27 / 0.5)");
        expect(BASE).not.toContain("zx-drawer");
    });

    it.each(classes)("%s tiene variante con prefers-reduced-motion", (name) => {
        expect(REDUCED).toMatch(new RegExp(String.raw`\.${name}\b`));
    });

    it("el pulso del esqueleto y la vibración quedan estáticos con movimiento reducido", () => {
        expect(REDUCED).toMatch(/\.zx-skeleton-block,\s*\.zx-bar-fill,\s*\.zx-field-shake\s*\{\s*animation:\s*none/);
    });

    it("las entradas escalonadas, la salida de elementos y el relleno de barra usan tokens y se reducen", () => {
        expect(rule(BASE, "zx-item-in")).toContain("var(--zx-stagger-step)");
        expect(rule(BASE, "zx-item-out")).toContain("var(--zx-ease-exit)");
        expect(rule(BASE, "zx-bar-fill")).toContain("var(--zx-duration-slow)");
        for (const name of ["zx-item-in", "zx-content-in", "zx-item-out"]) {
            expect(REDUCED).toMatch(new RegExp(String.raw`\.${name}\b`));
        }
        expect(REDUCED).toMatch(/\.zx-item-in\s*\{\s*animation-delay:\s*0ms/);
    });

    it("las entradas se reducen a un fundido de 100 ms sin traslación ni escala", () => {
        const entries = rule(REDUCED, "zx-route-enter");
        expect(entries).toContain("zx-fade-in var(--zx-duration-fast)");
        expect(entries).not.toMatch(/translate|scale/);
        expect(REDUCED).toMatch(/\.zx-error-msg\b/);
    });

    it("la vibración usa ±4px sobre transform y el mensaje aparece con opacity y translateY(-2px)", () => {
        expect(rule(BASE, "zx-field-shake")).toContain("var(--zx-duration-base) var(--zx-ease-standard)");
        const shake = /@keyframes zx-shake \{([\s\S]*?)\n\}/.exec(BASE)?.[1] ?? "";
        expect(shake).toContain("translateX(-4px)");
        expect(shake).toContain("translateX(4px)");
        const message = /@keyframes zx-error-in \{([\s\S]*?)\n\}/.exec(BASE)?.[1] ?? "";
        expect(message).toContain("translateY(-2px)");
        expect(message).toContain("opacity: 0");
        expect(rule(BASE, "zx-error-msg")).toContain("var(--zx-duration-base) var(--zx-ease-enter)");
    });

    it("solo anima transform y opacity: ninguna regla de keyframes toca width, height, top ni left", () => {
        // Única excepción, decidida el 27 dic: lo que aparece a mitad de un formulario se abre en alto (zx-reveal).
        const keyframes = [...BASE.matchAll(/@keyframes[\s\S]*?\n\}/g)]
            .map((match) => match[0])
            .filter((frames) => !frames.startsWith("@keyframes zx-reveal {"))
            .join("\n");
        expect(keyframes).not.toMatch(/\b(width|height|top|left)\s*:/);
        expect(keyframes).toMatch(/transform|opacity/);
    });

    it("zx-reveal, la excepción, solo abre la fila, compensa el hueco y funde", () => {
        const frames = /@keyframes zx-reveal \{([\s\S]*?)\n\}/.exec(BASE)?.[1] ?? "";
        const animated = new Set([...frames.matchAll(/^\s*([a-z-]+):/gm)].map((match) => match[1]));
        expect([...animated].sort()).toEqual(["grid-template-rows", "margin-top", "opacity"]);
    });

    it("zx-value-flash solo anima background-color con duración tokenizada y se acorta con movimiento reducido", () => {
        expect(classes).toContain("zx-value-flash");
        expect(rule(BASE, "zx-value-flash")).toContain("var(--zx-duration-slow) var(--zx-ease-standard)");
        const flash = /@keyframes zx-value-flash \{([\s\S]*?)\n\}/.exec(BASE)?.[1] ?? "";
        expect(flash).toContain("background-color");
        expect(flash).not.toMatch(/transform|translate|scale|opacity|width|height/);
        expect(rule(REDUCED, "zx-value-flash")).toContain("animation-duration: var(--zx-duration-fast)");
    });

    it("ya no existe la variable de la barra inferior", () => {
        expect(CSS).not.toContain("bottom-nav");
    });

    it("el velo usa un color propio y oscuro, no un token que se aclara en el tema oscuro", () => {
        expect(rule(BASE, "zx-scrim")).toContain("var(--zx-scrim)");
        expect(rule(BASE, "zx-scrim")).not.toContain("inverse-surface");
        const color = /--zx-scrim:\s*rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(CSS);
        const [r = 255, g = 255, b = 255, alpha = 0] = (color?.slice(1) ?? []).map(Number);
        expect(Math.max(r, g, b)).toBeLessThan(40);
        expect(alpha).toBeGreaterThanOrEqual(0.4);
    });
});

describe("motion.css de las gráficas", () => {
    it("la entrada solo usa opacity y transform y se reduce a un fundido", () => {
        const entry = /@keyframes zx-chart-in \{([\s\S]*?)\n\}/.exec(BASE)?.[1] ?? "";
        const grow = /@keyframes zx-chart-grow-y \{([\s\S]*?)\n\}/.exec(BASE)?.[1] ?? "";
        expect(entry).toMatch(/opacity: 0/);
        expect(grow).toContain("scaleY(0)");
        expect(`${entry}${grow}`).not.toMatch(/\b(width|height|stroke-dashoffset)\s*:/);
        for (const name of ["zx-chart-in", "zx-chart-grow-y", "zx-chart-grow-x"]) {
            expect(REDUCED).toMatch(new RegExp(String.raw`\.${name}\b`));
        }
        expect(rule(REDUCED, "zx-chart-in")).toContain("zx-fade-in");
    });
});

describe("motion.css del indicador indeterminado", () => {
    it("entra desde la izquierda con translateX(-100%)", () => {
        const frames = /@keyframes zx-indeterminate \{([\s\S]*?)\n\}/.exec(CSS)?.[1] ?? "";
        expect(frames).toMatch(/from \{\s*transform: translateX\(-100%\);/);
        expect(frames).not.toContain("translateY");
    });
});
