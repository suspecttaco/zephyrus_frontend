import { headerTitle } from "./header-title";
import { SHELL_NAV_ITEMS } from "./nav-items";

describe("headerTitle", () => {
    it.each([
        ["/", "Inicio"],
        ["/cuentas/abc", "Cuentas"],
        ["/gastos-grupo", "Gastos del grupo"],
        ["/grupo", "Grupo familiar"],
        ["/contactos", "Contactos"],
        ["/perfil", "Perfil"],
        ["/reportes", "Mis reportes"],
        ["/reportes-hogar?vista=analitica", "Reportes del hogar"],
        ["/movimientos/nuevo", "Movimientos"],
        ["/no-existe", "Zaldeo"],
    ])("%s muestra «%s»", (url, title) => {
        expect(headerTitle(SHELL_NAV_ITEMS, url)).toBe(title);
    });
});
