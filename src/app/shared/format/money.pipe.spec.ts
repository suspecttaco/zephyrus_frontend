import { MoneyPipe } from "./money.pipe";

describe("MoneyPipe", () => {
    const pipe = new MoneyPipe();

    it.each([null, undefined])("%s muestra —", (value) => {
        expect(pipe.transform(value)).toBe("—");
    });

    it("delega en formatMoney con MXN por defecto", () => {
        expect(pipe.transform(123456)).toBe("$1,234.56");
        expect(pipe.transform(0)).toBe("$0.00");
    });

    it("acepta currency y sign", () => {
        expect(pipe.transform(12345, "JPY")).toBe("JPY 123");
        expect(pipe.transform(100, undefined, "always")).toBe("+$1.00");
    });

    it("propaga el RangeError de una moneda inválida", () => {
        expect(() => pipe.transform(100, "mxn")).toThrow(RangeError);
    });
});
