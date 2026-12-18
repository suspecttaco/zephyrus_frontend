import { formatCurrency, formatLocale, setFormat } from "./format-settings";
import { DEFAULT_CURRENCY, formatMoney } from "./money";
import { decimalSeparator, groupSeparator } from "./money-hints";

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

const CURRENCIES = [
    "ARS",
    "AUD",
    "BRL",
    "CAD",
    "CHF",
    "COP",
    "CRC",
    "DOP",
    "EUR",
    "GBP",
    "GTQ",
    "MXN",
    "PEN",
    "USD",
    "UYU",
];
const LOCALES = ["en-GB", "en-US", "es-AR", "es-CO", "es-ES", "es-MX", "pt-BR"];

function numericValue(text: string, locale: string): number {
    const run = /\d[\d.,\s\u00a0\u202f']*\d/.exec(text)?.[0] ?? "";
    const group = groupSeparator(locale);
    const decimal = decimalSeparator(locale);
    const plain = run
        .replace(/[\s\u00a0\u202f']/g, "")
        .replaceAll(group, "")
        .replace(decimal, ".");
    return Number(plain);
}

describe("formatMoney con moneda y locale de la preferencia", () => {
    const pairs = CURRENCIES.flatMap((currency) => LOCALES.map((locale) => [currency, locale] as const));

    it.each(pairs)("%s en %s: dos decimales, dígitos y valor intactos", (currency, locale) => {
        setFormat({ currency, locale });
        const text = formatMoney(123456);
        const decimal = decimalSeparator(locale).replace(".", "\\.");
        expect(text).toMatch(new RegExp(`${decimal}56(?!\\d)`));
        expect(text.replace(/\D/g, "")).toBe("123456");
        expect(numericValue(text, locale)).toBe(1234.56);
    });

    it("la matriz cubre 105 combinaciones", () => {
        expect(pairs).toHaveLength(105);
    });

    it("COP conserva los centavos que ICU descartaría por omisión", () => {
        setFormat({ currency: "COP", locale: "es-MX" });
        expect(formatMoney(123456)).toBe(`COP${NBSP}1,234.56`);
        expect(formatMoney(123456, { currency: "COP" })).toBe(`COP${NBSP}1,235`);
    });

    it("es-MX con MXN sigue siendo literal", () => {
        setFormat({ currency: "MXN", locale: "es-MX" });
        expect(formatMoney(123456)).toBe("$1,234.56");
        expect(formatMoney(-123456)).toBe("-$1,234.56");
    });

    it.each([
        ["en-US", "USD", "$1,234.56"],
        ["es-MX", "USD", `USD${NBSP}1,234.56`],
        ["pt-BR", "BRL", `R$${NBSP}1.234,56`],
    ])("%s con %s escribe %j", (locale, currency, expected) => {
        setFormat({ currency, locale });
        expect(formatMoney(123456)).toBe(expected);
    });

    it("sign always, cero, negativos y el tope seguro con otra preferencia", () => {
        setFormat({ currency: "USD", locale: "en-US" });
        expect(formatMoney(100, { sign: "always" })).toBe("+$1.00");
        expect(formatMoney(0, { sign: "always" })).toBe("$0.00");
        expect(formatMoney(-1)).toBe("-$0.01");
        expect(formatMoney(Number.MAX_SAFE_INTEGER)).toBe("$90,071,992,547,409.91");
    });

    it("las opciones explícitas mandan sobre la preferencia", () => {
        setFormat({ currency: "USD", locale: "en-US" });
        expect(formatMoney(123456, { currency: "MXN", locale: "es-MX" })).toBe("$1,234.56");
        expect(formatMoney(123456, { locale: "es-MX" })).toBe(`USD${NBSP}1,234.56`);
    });

    it("JPY explícito no fija decimales; fixedDecimals los fuerza", () => {
        expect(formatMoney(12345, { currency: "JPY" })).toBe(`JPY${NBSP}123`);
        expect(formatMoney(12345, { currency: "JPY", fixedDecimals: true })).toBe(`JPY${NBSP}123.45`);
    });

    it("reutiliza una sola instancia de Intl.NumberFormat por clave", () => {
        setFormat({ currency: "CHF", locale: "pt-BR" });
        formatMoney(100);
        const construct = vi.spyOn(Intl, "NumberFormat");
        for (let index = 0; index < 20; index++) {
            formatMoney(index * 100);
        }
        expect(construct).not.toHaveBeenCalled();
        construct.mockRestore();
    });

    it("lee la preferencia vigente en cada llamada", () => {
        expect(formatCurrency()).toBe("MXN");
        expect(formatLocale()).toBe("es-MX");
        setFormat({ currency: "EUR", locale: "es-ES" });
        expect(formatMoney(123456)).toContain("1234,56");
    });
});
