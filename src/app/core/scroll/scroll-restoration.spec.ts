import { isAccessModeChange, isModalOnlyChange } from "./scroll-restoration";

describe("isModalOnlyChange", () => {
    it.each([
        ["/cuentas", "/cuentas(modal:cuenta/nueva)", true],
        ["/cuentas(modal:cuenta/nueva)", "/cuentas", true],
        ["/cuentas?x=1", "/cuentas(modal:cuenta/nueva)?x=1", true],
        ["/cuentas(modal:cuenta/nueva)", "/cuentas(modal:cuenta/abc/editar)", true],
        ["/cuentas", "/cuentas/abc", false],
        ["/cuentas", "/cuentas?x=1", false],
        ["/cuentas", "/cuentas", false],
        ["/cuentas(modal:cuenta/nueva)", "/tarjetas(modal:cuenta/nueva)", false],
    ])("%s -> %s: %s", (from, to, expected) => {
        expect(isModalOnlyChange(from, to)).toBe(expected);
    });
});

describe("isAccessModeChange", () => {
    it.each([
        ["/acceso", "/acceso?modo=registro", true],
        ["/acceso?modo=registro", "/acceso", true],
        ["/acceso?retorno=%2Fcuentas", "/acceso?retorno=%2Fcuentas&modo=registro", true],
        ["/acceso", "/acceso", false],
        ["/acceso", "/acceso?motivo=expirada", false],
        ["/acceso?modo=registro", "/", false],
        ["/cuentas", "/cuentas?modo=registro", false],
    ])("%s -> %s: %s", (from, to, expected) => {
        expect(isAccessModeChange(from, to)).toBe(expected);
    });
});
