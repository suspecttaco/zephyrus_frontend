import { withoutModal } from "./current-url";

describe("withoutModal", () => {
    it.each([
        ["/cuentas(modal:cuenta/nueva)", "/cuentas"],
        ["/cuentas/abc(modal:cuenta/abc/editar)?vista=ciclo", "/cuentas/abc?vista=ciclo"],
        ["/(modal:cuenta/nueva;tipo=CASH)", "/"],
        ["/cuentas?vista=plazos", "/cuentas?vista=plazos"],
        ["/cuentas", "/cuentas"],
    ])("%s -> %s", (url, expected) => {
        expect(withoutModal(url)).toBe(expected);
    });
});
