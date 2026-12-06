import { safeReturnUrl } from "./return-url";

describe("safeReturnUrl", () => {
    it.each(["/", "/cuentas", "/cuentas?x=1", "/grupos/3/gastos#top", "/accesorios"])("acepta %s", (url) => {
        expect(safeReturnUrl(url)).toBe(url);
    });

    it.each([
        ["//evil.com"],
        ["/\\evil.com"],
        ["https://evil.com"],
        ["javascript:alert(1)"],
        [""],
        ["cuentas"],
        ["/con espacio"],
        ["/con\ttab"],
        ["/con\u0000nulo"],
        ["/con\nsalto"],
        ["/acceso"],
        ["/acceso?modo=registro"],
        ["/acceso/otra"],
        ["/acceso#x"],
        ["/" + "a".repeat(2048)],
        ["/\\/evil.com"],
        ["///evil.com"],
    ])("rechaza %j", (url) => {
        expect(safeReturnUrl(url)).toBeNull();
    });

    it("acepta exactamente 2048 caracteres", () => {
        const url = "/" + "a".repeat(2047);
        expect(safeReturnUrl(url)).toBe(url);
    });

    it("rechaza null, undefined y valores que no son cadena", () => {
        expect(safeReturnUrl(null)).toBeNull();
        expect(safeReturnUrl(undefined)).toBeNull();
        expect(safeReturnUrl(["/a", "/b"] as unknown as string)).toBeNull();
    });
});
