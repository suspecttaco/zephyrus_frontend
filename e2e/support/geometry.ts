import { expect } from "@playwright/test";

export const TOUCH_TARGET_MIN = 44;
// boundingBox() devuelve 43,99996-43,99998 mientras una animación de entrada termina o por el redondeo de subpíxeles.
export const TOUCH_TARGET_TOLERANCE = 0.05;

export interface Measurable {
    boundingBox(): Promise<{ width: number; height: number } | null>;
}

export type TouchAxis = "width" | "height" | "both";

export async function expectTouchTarget(target: Measurable, options: { axis?: TouchAxis } = {}): Promise<void> {
    const axis = options.axis ?? "both";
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
            { message: `el objetivo táctil mide menos de ${String(TOUCH_TARGET_MIN)} px en ${axis}`, timeout: 5000 },
        )
        .toBeGreaterThanOrEqual(TOUCH_TARGET_MIN - TOUCH_TARGET_TOLERANCE);
}
