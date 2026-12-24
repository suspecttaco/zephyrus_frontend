import { DARK_TOKENS, LIGHT_TOKENS } from "../../../e2e/tokens";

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

describe.each([
    ["claro", LIGHT_TOKENS],
    ["oscuro", DARK_TOKENS],
])("contraste AA en el tema %s", (_theme, tokens) => {
    it.each(PAIRS)("%s ≥ 4.5:1", (_name, foreground, background) => {
        const fg = tokens[foreground];
        const bg = tokens[background];
        expect(fg, foreground).toBeDefined();
        expect(bg, background).toBeDefined();
        expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });
});

describe.each([
    ["claro", LIGHT_TOKENS],
    ["oscuro", DARK_TOKENS],
])("colores de serie de las gráficas en el tema %s", (_theme, tokens) => {
    it.each([1, 2, 3, 4, 5, 6])("--zx-chart-%i ≥ 3:1 contra la superficie y su contenedor", (n) => {
        const color = tokens[`--zx-chart-${String(n)}`];
        expect(color).toBeDefined();
        expect(ratio(color, tokens["--zx-surface"])).toBeGreaterThanOrEqual(3);
        expect(ratio(color, tokens["--zx-surface-container"])).toBeGreaterThanOrEqual(3);
    });
});

describe.each([
    ["claro", LIGHT_TOKENS],
    ["oscuro", DARK_TOKENS],
])("interruptor apagado en el tema %s", (_theme, tokens) => {
    it.each([
        ["borde sobre la superficie", "--zx-outline", "--zx-surface"],
        ["botón sobre la pista", "--zx-on-surface-variant", "--zx-surface-container"],
    ])("%s ≥ 3:1", (_name, foreground, background) => {
        expect(ratio(tokens[foreground] ?? "", tokens[background] ?? "")).toBeGreaterThanOrEqual(3);
    });
});
