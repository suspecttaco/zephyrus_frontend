import { isKnown, owedOf, splitDebt, splitFill, sumCards } from "./own-vs-owed";

describe("owedOf e isKnown", () => {
    it.each([
        [undefined, 0],
        [null, 0],
        [0, 0],
        [-5, 0],
        [Number.NaN, 0],
        [5_000, 5_000],
    ])("owedOf(%j) = %j", (value, expected) => {
        expect(owedOf(value)).toBe(expected);
    });

    it("isKnown distingue un número de la ausencia", () => {
        expect([isKnown(0), isKnown(7), isKnown(null), isKnown(undefined), isKnown(Number.NaN)]).toEqual([
            true,
            true,
            false,
            false,
            false,
        ]);
    });
});

describe("splitDebt", () => {
    it.each([
        ["ausente", 20_000, undefined, undefined],
        ["sin parte propia (débito, efectivo o ciclo cerrado)", 0, null, 5_000],
        ["por cobrar en cero", 20_000, 20_000, 0],
        ["por cobrar null", 20_000, 20_000, null],
        ["sin deuda", 0, 0, 5_000],
    ])("%s no tiene división", (_name, total, own, owed) => {
        expect(splitDebt(total, own, owed)).toBeNull();
    });

    it("15 000 de 20 000 con 5 000 por cobrar", () => {
        expect(splitDebt(20_000, 15_000, 5_000)).toEqual({ ownInCents: 15_000, owedInCents: 5_000 });
    });

    it("por cobrar mayor que la deuda: la parte propia es 0 y el tramo se acota a la deuda total", () => {
        expect(splitDebt(20_000, 0, 90_000)).toEqual({ ownInCents: 0, owedInCents: 20_000 });
    });
});

describe("splitFill", () => {
    it("reparte el relleno en proporción y suma el relleno exacto", () => {
        expect(splitFill(40, { ownInCents: 15_000, owedInCents: 5_000 })).toEqual({ ownPercent: 30, owedPercent: 10 });
    });

    it("el redondeo a dos decimales deja el resto en el tramo propio", () => {
        const result = splitFill(25, { ownInCents: 2, owedInCents: 1 });
        expect(result.owedPercent).toBe(8.33);
        expect(result.ownPercent).toBe(16.67);
        expect(result.ownPercent + result.owedPercent).toBeCloseTo(25, 10);
    });

    it("deuda cero o relleno cero devuelve ceros; el relleno se acota a 0-100", () => {
        expect(splitFill(50, { ownInCents: 0, owedInCents: 0 })).toEqual({ ownPercent: 0, owedPercent: 0 });
        expect(splitFill(0, { ownInCents: 1, owedInCents: 1 })).toEqual({ ownPercent: 0, owedPercent: 0 });
        expect(splitFill(180, { ownInCents: 1, owedInCents: 1 })).toEqual({ ownPercent: 50, owedPercent: 50 });
    });
});

describe("sumCards", () => {
    it("suma parte propia y por cobrar de dos tarjetas", () => {
        expect(
            sumCards([
                { totalDebtInCents: 20_000, ownShareInCents: 15_000, owedToMeInCents: 5_000 },
                { totalDebtInCents: 10_000, ownShareInCents: 4_000, owedToMeInCents: 6_000 },
            ]),
        ).toEqual({ ownInCents: 19_000, owedInCents: 11_000, debtInCents: 30_000 });
    });

    it("una tarjeta sin los campos se omite y el exceso se acota a la deuda", () => {
        expect(
            sumCards([
                { totalDebtInCents: 99_000 },
                { totalDebtInCents: 20_000, ownShareInCents: 0, owedToMeInCents: 90_000 },
            ]),
        ).toEqual({ ownInCents: 0, owedInCents: 20_000, debtInCents: 20_000 });
    });

    it("sin tarjetas devuelve ceros", () => {
        expect(sumCards([])).toEqual({ ownInCents: 0, owedInCents: 0, debtInCents: 0 });
    });
});
