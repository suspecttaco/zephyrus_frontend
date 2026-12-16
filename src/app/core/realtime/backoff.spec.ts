import { nextDelay } from "./backoff";

describe("nextDelay", () => {
    it.each([
        [0, 1000],
        [1, 2000],
        [2, 4000],
        [3, 8000],
        [4, 16_000],
        [5, 30_000],
        [6, 30_000],
        [20, 30_000],
    ])("intento %i con la variación al centro espera %i ms", (attempt, expected) => {
        expect(nextDelay(attempt, 0.5)).toBe(expected);
    });

    it.each([0, 1, 4, 5, 9])("el intento %i varía entre -20 % y +20 %", (attempt) => {
        const base = Math.min(30_000, 1000 * 2 ** attempt);
        expect(nextDelay(attempt, 0)).toBe(Math.round(base * 0.8));
        expect(nextDelay(attempt, 1)).toBe(Math.round(base * 1.2));
    });
});
