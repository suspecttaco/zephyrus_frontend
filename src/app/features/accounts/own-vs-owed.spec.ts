import { owedOf } from "./own-vs-owed";

describe("owedOf", () => {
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
});
