import { expect, test } from "@playwright/test";
import { expectTouchTarget, type Measurable } from "./support/geometry";

function fake(...readings: ({ width: number; height: number } | null)[]): Measurable {
    let index = 0;
    return {
        boundingBox: () => Promise.resolve(readings[Math.min(index++, readings.length - 1)] ?? null),
    };
}

test.describe("expectTouchTarget", () => {
    test("acepta 43,99996 de ancho por 44 de alto", async () => {
        await expectTouchTarget(fake({ width: 43.99996, height: 44 }));
    });

    test("acepta 44 por 44", async () => {
        await expectTouchTarget(fake({ width: 44, height: 44 }));
    });

    test("rechaza 43,9 de ancho", async () => {
        await expect(expectTouchTarget(fake({ width: 43.9, height: 44 }))).rejects.toThrow();
    });

    test("rechaza 40 de ancho", async () => {
        await expect(expectTouchTarget(fake({ width: 40, height: 44 }))).rejects.toThrow();
    });

    test("rechaza un elemento sin caja", async () => {
        await expect(expectTouchTarget(fake(null))).rejects.toThrow();
    });

    test("espera a que el elemento alcance 44 px", async () => {
        await expectTouchTarget(fake({ width: 40, height: 44 }, { width: 42, height: 44 }, { width: 44, height: 44 }));
    });

    test("con el eje de alto ignora un ancho menor", async () => {
        await expectTouchTarget(fake({ width: 20, height: 44 }), { axis: "height" });
        await expect(expectTouchTarget(fake({ width: 44, height: 20 }), { axis: "height" })).rejects.toThrow();
    });
});
