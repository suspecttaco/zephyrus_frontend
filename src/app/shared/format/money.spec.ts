import { DEFAULT_CURRENCY, formatMoney } from "./money";

const NBSP = " ";

describe("formatMoney", () => {
    it.each([
        [0, "$0.00"],
        [-0, "$0.00"],
        [1, "$0.01"],
        [9, "$0.09"],
        [10, "$0.10"],
        [99, "$0.99"],
        [100, "$1.00"],
        [101, "$1.01"],
        [1005, "$10.05"],
        [123456, "$1,234.56"],
        [-1, "-$0.01"],
        [-99, "-$0.99"],
        [-125000, "-$1,250.00"],
        [100000000, "$1,000,000.00"],
        [Number.MAX_SAFE_INTEGER, "$90,071,992,547,409.91"],
        [-Number.MAX_SAFE_INTEGER, "-$90,071,992,547,409.91"],
    ])("MXN %s → %s", (cents, expected) => {
        expect(formatMoney(cents)).toBe(expected);
    });

    it("no divide entre 100: 1005 con coma flotante daría 10.049999…", () => {
        expect(1005 / 100).toBe(10.05);
        expect(1.005 * 100).not.toBe(100.5);
        expect(formatMoney(1005)).toBe("$10.05");
        expect(formatMoney(Number.MAX_SAFE_INTEGER - 1)).toBe("$90,071,992,547,409.90");
    });

    it("sign always: positivo con +, negativo con -, cero sin signo", () => {
        expect(formatMoney(125000, { sign: "always" })).toBe("+$1,250.00");
        expect(formatMoney(-125000, { sign: "always" })).toBe("-$1,250.00");
        expect(formatMoney(0, { sign: "always" })).toBe("$0.00");
        expect(formatMoney(125000, { sign: "auto" })).toBe("$1,250.00");
    });

    it("la moneda por defecto es MXN y equivale a pasarla", () => {
        expect(DEFAULT_CURRENCY).toBe("MXN");
        expect(formatMoney(100, { currency: "MXN" })).toBe(formatMoney(100));
    });

    it.each([
        ["JPY", 12345, `JPY${NBSP}123`],
        ["JPY", -12350, `-JPY${NBSP}124`],
        ["JPY", -1, `JPY${NBSP}0`],
        ["JPY", -49, `JPY${NBSP}0`],
        ["JPY", -50, `-JPY${NBSP}1`],
        ["USD", 123450, `USD${NBSP}1,234.50`],
        ["EUR", 5, `EUR${NBSP}0.05`],
        ["KWD", 123000, `KWD${NBSP}1,230.000`],
    ])("%s con el ICU del entorno: %s → %s", (currency, cents, expected) => {
        expect(formatMoney(cents, { currency })).toBe(expected);
    });

    it("un importe que se redondea a cero no lleva signo ni con sign always", () => {
        expect(formatMoney(1, { currency: "JPY", sign: "always" })).toBe(`JPY${NBSP}0`);
        expect(formatMoney(-1, { currency: "JPY", sign: "always" })).toBe(`JPY${NBSP}0`);
    });

    it("ninguna salida de otra moneda contiene MXN ni pesos", () => {
        for (const currency of ["JPY", "USD", "EUR", "KWD"]) {
            const text = formatMoney(123456, { currency });
            expect(text).not.toContain("MXN");
            expect(text.toLowerCase()).not.toContain("peso");
        }
    });

    it.each(["mxn", "XX1", "ZZZ", "", "MXNN"])("código inválido %j lanza RangeError con mensaje claro", (currency) => {
        expect(() => formatMoney(100, { currency })).toThrow(RangeError);
        expect(() => formatMoney(100, { currency })).toThrow(/código de moneda no válido/);
    });

    it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
        "monto inválido %s lanza RangeError",
        (cents) => {
            expect(() => formatMoney(cents)).toThrow(RangeError);
        },
    );
});
