import { expect } from "@playwright/test";

export const TOUCH_TARGET_MIN = 44;
// boundingBox() devuelve 43,99996-43,99998 mientras una animación de entrada termina o por el redondeo de subpíxeles.
export const TOUCH_TARGET_TOLERANCE = 0.05;

export interface Measurable {
    boundingBox(): Promise<{ width: number; height: number } | null>;
}

export type TouchAxis = "width" | "height" | "both";

// Desde 768 px el tablero copia las medidas del mockup (botones y chips de 32 px); en móvil rige el piso de 44 px.
export const DESKTOP_CONTROL_MIN = 32;

export function controlMin(project: string): number {
    return project === "mobile" ? TOUCH_TARGET_MIN : DESKTOP_CONTROL_MIN;
}

export async function expectTouchTarget(
    target: Measurable,
    options: { axis?: TouchAxis; minimum?: number } = {},
): Promise<void> {
    const axis = options.axis ?? "both";
    const minimum = options.minimum ?? TOUCH_TARGET_MIN;
    await expect
        .poll(
            async () => {
                const box = await target.boundingBox();
                if (!box) {
                    return 0;
                }
                if (axis === "width") {
                    return box.width;
                }
                if (axis === "height") {
                    return box.height;
                }
                return Math.min(box.width, box.height);
            },
            { message: `el objetivo táctil mide menos de ${String(minimum)} px en ${axis}`, timeout: 5000 },
        )
        .toBeGreaterThanOrEqual(minimum - TOUCH_TARGET_TOLERANCE);
}
