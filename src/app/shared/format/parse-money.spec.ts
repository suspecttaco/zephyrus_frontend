import { amountExample, currencySymbol, decimalSeparator, groupSeparator, moneyPlaceholder } from "./money-hints";
import { setFormat } from "./format-settings";
import { centsToInput, parseMoney } from "./parse-money";

describe("parseMoney", () => {
    it.each([
        ["1234", 123400],
        ["1234.5", 123450],
        ["1,234.50", 123450],
        ["$1,234.50", 123450],
        [" 19.99 ", 1999],
        ["0.30", 30],
        ["0.1", 10],
        ["90071992547409.91", 9007199254740991],
    ])("%j -> %j centavos", (text, cents) => {
        expect(parseMoney(text)).toBe(cents);
    });

    it.each(["90071992547409.92", "99999999999999999999", "", "  ", "0", "0.00", "-5", "1.234", "12,34", "1,2345.00"])(
        "rechaza %j",
        (text) => {
            expect(parseMoney(text)).toBeNull();
        },
    );

    it.each(["abc", "1e3", "1.2.3", ".5", "1.", "$", "1 000", "１２"])("rechaza %j", (text) => {
        expect(parseMoney(text)).toBeNull();
    });
});

describe("centsToInput", () => {
    it.each([
        [123450, "1234.50"],
        [5, "0.05"],
        [100, "1.00"],
        [9007199254740991, "90071992547409.91"],
    ])("%j -> %j", (cents, text) => {
        expect(centsToInput(cents)).toBe(text);
    });

    it("ida y vuelta con parseMoney", () => {
        expect(parseMoney(centsToInput(4_000_000))).toBe(4_000_000);
    });
});

const COMMA_LOCALES = ["es-ES", "es-AR", "es-CO", "pt-BR"];
const DOT_LOCALES = ["es-MX", "en-US", "en-GB"];
const ALL_LOCALES = [...DOT_LOCALES, ...COMMA_LOCALES];

describe("separadores por locale", () => {
    it.each(DOT_LOCALES)("%s: punto decimal y coma de miles", (locale) => {
        expect(decimalSeparator(locale)).toBe(".");
        expect(groupSeparator(locale)).toBe(",");
    });

    it.each(COMMA_LOCALES)("%s: coma decimal y punto de miles", (locale) => {
        expect(decimalSeparator(locale)).toBe(",");
        expect(groupSeparator(locale)).toBe(".");
    });

    it("marcadores y ejemplos", () => {
        expect(moneyPlaceholder("es-MX")).toBe("0.00");
        expect(moneyPlaceholder("es-ES")).toBe("0,00");
        expect(amountExample(125050, "es-MX")).toBe("1,250.50");
        expect(amountExample(125050, "es-ES")).toBe("1.250,50");
        expect(amountExample(59900, "es-MX")).toBe("599.00");
        expect(amountExample(59900, "pt-BR")).toBe("599,00");
    });

    it("símbolo estrecho por moneda", () => {
        expect(currencySymbol("MXN", "es-MX")).toBe("$");
        expect(currencySymbol("EUR", "es-ES")).toBe("€");
        expect(currencySymbol("CHF", "es-MX")).toBe("CHF");
        expect(currencySymbol("BRL", "pt-BR")).toBe("R$");
    });
});

describe("parseMoney con coma decimal", () => {
    it.each(COMMA_LOCALES)("%s acepta con y sin miles", (locale) => {
        expect(parseMoney("1250,50", locale)).toBe(125050);
        expect(parseMoney("1.250,50", locale)).toBe(125050);
        expect(parseMoney("12,5", locale)).toBe(1250);
        expect(parseMoney("1.250", locale)).toBe(125000);
        expect(parseMoney("1.234.567,89", locale)).toBe(123456789);
        expect(parseMoney(" 99 ", locale)).toBe(9900);
    });

    it.each(COMMA_LOCALES)("%s rechaza la gramática del otro convenio y los grupos mal formados", (locale) => {
        for (const text of [
            "1,250.50",
            "12.50",
            "1.25",
            "1.2500",
            "1.250,505",
            "1250,",
            ",5",
            "12..5",
            "1.25.0",
            "0,00",
            "",
        ]) {
            expect(parseMoney(text, locale), text).toBeNull();
        }
    });

    it("el símbolo inicial es opcional", () => {
        expect(parseMoney("€ 1.250,50", "es-ES")).toBe(125050);
        expect(parseMoney("R$ 1.250,50", "pt-BR")).toBe(125050);
        expect(parseMoney("USD 5", "es-MX")).toBe(500);
    });
});

describe("parseMoney con punto decimal conserva la gramática actual", () => {
    it.each(DOT_LOCALES)("%s", (locale) => {
        expect(parseMoney("1,250.50", locale)).toBe(125050);
        expect(parseMoney("1250.5", locale)).toBe(125050);
        expect(parseMoney("1,250", locale)).toBe(125000);
        for (const text of ["1.250,50", "12,34", "1,2345.00", "1.234", "0.00"]) {
            expect(parseMoney(text, locale), text).toBeNull();
        }
    });

    it("tope seguro", () => {
        expect(parseMoney("90071992547409.91", "en-US")).toBe(9007199254740991);
        expect(parseMoney("90071992547409.92", "en-US")).toBeNull();
        expect(parseMoney("90.071.992.547.409,92", "es-ES")).toBeNull();
    });
});

describe("ida y vuelta", () => {
    it.each(ALL_LOCALES.flatMap((locale) => [1, 99, 100, 125050, 1234567890].map((cents) => [locale, cents] as const)))(
        "%s %d",
        (locale, cents) => {
            expect(parseMoney(centsToInput(cents, locale), locale)).toBe(cents);
        },
    );

    it("centsToInput escribe el separador del locale y sin miles", () => {
        expect(centsToInput(125050, "es-MX")).toBe("1250.50");
        expect(centsToInput(125050, "es-ES")).toBe("1250,50");
        expect(centsToInput(5, "pt-BR")).toBe("0,05");
    });

    it("usa el locale vigente por defecto", () => {
        setFormat({ locale: "es-ES", currency: "EUR" });
        expect(parseMoney("1.250,50")).toBe(125050);
        expect(centsToInput(125050)).toBe("1250,50");
    });
});
