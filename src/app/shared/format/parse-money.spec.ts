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
