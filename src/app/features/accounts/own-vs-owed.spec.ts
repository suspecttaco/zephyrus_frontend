import { isKnown, owedOf } from "./own-vs-owed";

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
