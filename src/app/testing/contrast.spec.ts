import { readFileSync } from "node:fs";
import { PALETTES } from "../core/theme/theme.service";
import { parseBlocks, resolveTokens } from "./theme-css";

const BLOCKS = parseBlocks(
    `${readFileSync("src/styles/theme.css", "utf8")}\n${readFileSync("public/themes.css", "utf8")}`,
);
const COMBINATIONS = PALETTES.flatMap((palette) =>
    (["light", "dark"] as const).map(
        (mode) =>
            [`${palette} ${mode === "light" ? "claro" : "oscuro"}`, resolveTokens(BLOCKS, palette, mode)] as const,
    ),
);

function channel(value: number): number {
    const s = value / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
    const n = Number.parseInt(hex.slice(1), 16);
    return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function ratio(foreground: string, background: string): number {
    const lighter = Math.max(luminance(foreground), luminance(background));
    const darker = Math.min(luminance(foreground), luminance(background));
    return (lighter + 0.05) / (darker + 0.05);
}

const PAIRS: [string, string, string][] = [
    ["texto activo de navegación", "--zx-primary", "--zx-surface-container-low"],
    ["píldora activa de la cabecera", "--zx-on-surface", "--zx-surface-container"],
    ["destino inactivo de la cabecera", "--zx-on-surface-variant", "--zx-surface"],
    ["pestaña activa de la barra inferior", "--zx-primary", "--zx-surface"],
    ["entrada de la hoja «Más»", "--zx-on-surface", "--zx-surface-container-low"],
    ["texto secundario de la hoja", "--zx-on-surface-variant", "--zx-surface"],
    ["cerrar sesión", "--zx-error", "--zx-surface"],
    ["texto del cuerpo", "--zx-on-surface", "--zx-surface-container"],
    ["texto secundario", "--zx-on-surface-variant", "--zx-surface-container-low"],
    ["insignia de la campana", "--zx-on-error", "--zx-error"],
    ["botón primario", "--zx-on-primary", "--zx-primary"],
    ["píldora de éxito", "--zx-on-success-container", "--zx-success-container"],
    ["píldora de aviso", "--zx-on-warning-container", "--zx-warning-container"],
    ["píldora de error", "--zx-on-error-container", "--zx-error-container"],
    ["píldora secundaria", "--zx-on-secondary-container", "--zx-secondary-container"],
    ["aviso verde del mes", "--zx-on-primary-container", "--zx-primary-container"],
    ["texto secundario sobre la superficie", "--zx-secondary", "--zx-surface"],
    ["total de «Te deben»", "--zx-primary", "--zx-surface"],
    ["texto de las filas de agenda", "--zx-on-surface-variant", "--zx-surface"],
    ["acción primaria de la agenda", "--zx-on-primary", "--zx-primary"],
    ["uso del límite en aviso", "--zx-warning", "--zx-surface"],
    ["saldo a favor", "--zx-success", "--zx-surface"],
    ["deuda cargada sobre la tarjeta", "--zx-error", "--zx-surface-container-low"],
    ["subtotal de sección", "--zx-success", "--zx-surface-container-low"],
    ["título de tarjeta del hogar", "--zx-on-surface", "--zx-surface"],
    ["cifra de fila del hogar", "--zx-on-surface", "--zx-surface-container-low"],
    ["texto secundario en la barra de pestañas", "--zx-on-surface-variant", "--zx-surface-container"],
    ["texto secundario en un selector resaltado", "--zx-on-surface-variant", "--zx-surface-container-high"],
    ["pestaña activa de contactos", "--zx-primary", "--zx-surface-container"],
    ["saldo a favor en una barra", "--zx-success", "--zx-surface-container"],
    ["error de campo sobre el contenedor", "--zx-error", "--zx-surface-container-high"],
    ["texto de la portada", "--zx-on-surface", "--zx-background"],
    ["texto del cuerpo de la página", "--zx-on-background", "--zx-background"],
    ["texto secundario de la portada", "--zx-on-surface-variant", "--zx-background"],
    ["rótulo de paso en la portada", "--zx-primary", "--zx-background"],
    ["título de aviso sin leer", "--zx-on-surface", "--zx-primary-container"],
    ["texto de aviso sin leer", "--zx-on-surface-variant", "--zx-primary-container"],
    ["texto de ejemplo de acceso", "--zx-placeholder", "--zx-surface"],
    ["texto de ejemplo de acceso en móvil", "--zx-placeholder", "--zx-surface-container-low"],
];

const STATES = ["success", "error", "warning", "info"];

const STATE_PAIRS: [string, string, string][] = [
    ...STATES.flatMap((state): [string, string, string][] => [
        [`texto sobre ${state}`, `--zx-on-${state}`, `--zx-${state}`],
        [`texto sobre ${state}-container`, `--zx-on-${state}-container`, `--zx-${state}-container`],
        [`${state} sobre la superficie`, `--zx-${state}`, "--zx-surface"],
        [`${state} sobre el contenedor bajo`, `--zx-${state}`, "--zx-surface-container-low"],
        [`${state} sobre el fondo`, `--zx-${state}`, "--zx-background"],
    ]),
    ["success sobre el contenedor", "--zx-success", "--zx-surface-container"],
    ["error sobre el contenedor", "--zx-error", "--zx-surface-container"],
    ["cifra o icono de éxito sobre su contenedor", "--zx-success", "--zx-success-container"],
    ["texto sobre secondary", "--zx-on-secondary", "--zx-secondary"],
    ["texto sobre tertiary", "--zx-on-tertiary", "--zx-tertiary"],
    ["texto sobre tertiary-container", "--zx-on-tertiary-container", "--zx-tertiary-container"],
    ["texto invertido", "--zx-inverse-on-surface", "--zx-inverse-surface"],
    ["acento invertido", "--zx-inverse-primary", "--zx-inverse-surface"],
];

const GRAPHIC_PAIRS: [string, string, string][] = [
    ...[1, 2, 3, 4, 5, 6].flatMap((n): [string, string, string][] => [
        [`serie ${String(n)} sobre la superficie`, `--zx-chart-${String(n)}`, "--zx-surface"],
        [`serie ${String(n)} sobre su contenedor`, `--zx-chart-${String(n)}`, "--zx-surface-container"],
    ]),
    ["borde de controles sobre la superficie", "--zx-outline", "--zx-surface"],
    ["interruptor apagado sobre la pista", "--zx-on-surface-variant", "--zx-surface-container"],
];

it("la matriz cubre las ocho combinaciones de paleta y modo", () => {
    expect(COMBINATIONS).toHaveLength(8);
    expect(PAIRS).toHaveLength(39);
});

describe.each(COMBINATIONS)("contraste en %s", (_name, tokens) => {
    const check = (foreground: string, background: string, minimum: number) => {
        const fg = tokens[foreground];
        const bg = tokens[background];
        expect(fg, foreground).toBeDefined();
        expect(bg, background).toBeDefined();
        expect(ratio(fg, bg)).toBeGreaterThanOrEqual(minimum);
    };

    it.each([...PAIRS, ...STATE_PAIRS])("%s ≥ 4.5:1", (_pair, foreground, background) => {
        check(foreground, background, 4.5);
    });

    it.each(GRAPHIC_PAIRS)("%s ≥ 3:1", (_pair, foreground, background) => {
        check(foreground, background, 3);
    });
});
