import { SHOPPING_MESSAGES, SHOPPING_TEXTS } from "./shopping-texts";

function collect(value: unknown, into: string[]): void {
    if (typeof value === "string") {
        into.push(value);
    } else if (typeof value === "function") {
        into.push((value as (...args: unknown[]) => string)(...Array.from({ length: value.length }, () => "x")));
    } else if (typeof value === "object" && value !== null) {
        Object.values(value).forEach((item) => {
            collect(item, into);
        });
    }
}

describe("SHOPPING_TEXTS (R11)", () => {
    it("ninguna frase deja placeholders sin resolver ni valores indefinidos", () => {
        const phrases: string[] = [];
        collect(SHOPPING_TEXTS, phrases);
        expect(phrases.length).toBeGreaterThan(80);
        for (const phrase of phrases) {
            expect(phrase).not.toMatch(/\$\{|undefined|NaN|\[object/);
        }
    });

    it("avance y plurales", () => {
        expect(SHOPPING_TEXTS.index.progress(2, 5)).toBe("2 de 5 comprados");
        expect(SHOPPING_TEXTS.index.progress(1, 1)).toBe("1 de 1 comprado");
        expect(SHOPPING_TEXTS.detail.progress(5, 5)).toBe("5 de 5 comprados");
        expect(SHOPPING_TEXTS.detail.itemsCount(1)).toBe("1 producto");
        expect(SHOPPING_TEXTS.detail.itemsCount(2)).toBe("2 productos");
        expect(SHOPPING_TEXTS.purchase.priceHelp(1)).toBe(
            "El total por el producto completo (1 unidad), no por pieza.",
        );
        expect(SHOPPING_TEXTS.purchase.priceHelp(2)).toBe(
            "El total por el producto completo (2 unidades), no por pieza.",
        );
    });

    it("las frases fijas del spec", () => {
        expect(SHOPPING_TEXTS.notes.limits).toBe(
            "Las listas y los productos no se editan ni se eliminan, y una compra no se deshace.",
        );
        expect(SHOPPING_TEXTS.purchase.definitive).toBe("La compra es definitiva: no se puede deshacer ni editar.");
        expect(SHOPPING_TEXTS.errors.buyConflict).toBe(
            "Ese producto ya estaba comprado o la lista ya no está abierta.",
        );
    });

    it("los mensajes de validación cubren los cuatro campos del servidor", () => {
        expect(Object.keys(SHOPPING_MESSAGES.fields ?? {}).sort()).toEqual([
            "estimatedPriceInCents",
            "name",
            "priceInCents",
            "quantity",
        ]);
    });
});
