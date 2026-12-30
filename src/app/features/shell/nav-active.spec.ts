import { required } from "@app/testing/dom";
import { activeIds, itemMatches } from "./nav-active";
import { NAV_ITEMS, SHELL_NAV_ITEMS } from "./nav-items";

const ids = (url: string) => [...activeIds(SHELL_NAV_ITEMS, url).ids].sort();

describe("activeIds", () => {
    it.each([
        ["/", ["home"]],
        ["/?dias=7", ["home"]],
        ["/cuentas", ["accounts"]],
        ["/cuentas/abc/editar", ["accounts"]],
        ["/movimientos", ["movements"]],
        ["/movimientos?tipo=EGRESO", ["movements"]],
        ["/movimientos/nuevo", []],
        ["/movimientos?vista=plazos", ["cards", "movements"]],
        ["/movimientos?vista=plazos&estado=todas", ["cards", "movements"]],
        ["/tarjetas/abc", ["cards"]],
        ["/cortes/abc/pagar", ["cutoffs"]],
        ["/grupo/abc/miembros/nuevo", ["household"]],
        ["/gastos-grupo?mes=2026-11", ["group-expenses"]],
        ["/inversiones", ["investments"]],
        ["/prestamos/nuevo", ["loans"]],
        ["/contactos", ["people"]],
        ["/administracion", ["admin"]],
        ["/no-existe", []],
    ])("%s activa %j", (url, expected) => {
        expect(ids(url)).toEqual([...expected].sort());
    });

    it("los menús Pagos y Hogar se marcan con cualquiera de sus entradas, incluidas las de Seguimiento", () => {
        const menus = (url: string) => [...activeIds(SHELL_NAV_ITEMS, url).menus].sort();
        expect(menus("/cortes")).toEqual(["pagos"]);
        expect(menus("/movimientos?vista=plazos")).toEqual([]);
        expect(menus("/tarjetas/abc")).toEqual([]);
        expect(menus("/movimientos")).toEqual([]);
        expect(menus("/balances/mi-parte")).toEqual(["hogar"]);
        for (const path of ["prestamos", "inversiones", "presupuestos", "reportes-hogar", "actividad"]) {
            expect(menus(`/${path}`), path).toEqual(["hogar"]);
        }
        expect(menus("/cuentas")).toEqual([]);
        expect(menus("/contactos")).toEqual([]);
        expect(menus("/reportes")).toEqual([]);
        expect(activeIds(SHELL_NAV_ITEMS, "/reportes").tab).toBe("more");
        expect([...activeIds(SHELL_NAV_ITEMS, "/reportes-hogar").ids]).toEqual(["household-reports"]);
    });

    it("el enlace «Hogar» de la barra cubre todas las rutas del hogar y «Pagos» las dos de pagos", () => {
        const menus = (url: string) => [...activeIds(SHELL_NAV_ITEMS, url).menus];
        for (const url of [
            "/grupo",
            "/grupo/abc",
            "/gastos-grupo",
            "/balances",
            "/liquidaciones",
            "/deudas",
            "/listas",
            "/prestamos",
            "/inversiones",
            "/presupuestos",
            "/reportes-hogar",
            "/actividad",
        ]) {
            expect(menus(url), url).toEqual(["hogar"]);
        }
        expect(menus("/cortes")).toEqual(["pagos"]);
        expect(menus("/pagos-recurrentes")).toEqual(["pagos"]);
    });

    it("la pestaña activa de la barra es el destino, Hogar para su sección y Más para lo que solo vive en la hoja", () => {
        const tab = (url: string) => activeIds(SHELL_NAV_ITEMS, url).tab;
        expect(tab("/")).toBe("home");
        expect(tab("/cuentas/nueva")).toBe("accounts");
        expect(tab("/movimientos?x=1")).toBe("movements");
        expect(tab("/grupo")).toBe("household");
        expect(tab("/liquidaciones")).toBe("household");
        expect(tab("/movimientos?vista=plazos")).toBe("movements");
        for (const url of [
            "/pagos-recurrentes",
            "/inversiones",
            "/actividad",
            "/contactos",
            "/perfil",
            "/notificaciones",
            "/administracion",
        ]) {
            expect(tab(url), url).toBe("more");
        }
        expect(tab("/movimientos/nuevo")).toBeNull();
        expect(tab("/no-existe")).toBeNull();
    });
});

describe("itemMatches", () => {
    it("Inicio y Movimientos son exactos y el resto cubre sus subrutas sin confundir prefijos", () => {
        const byId = (id: string) =>
            required(
                NAV_ITEMS.find((item) => item.id === id),
                id,
            );
        expect(itemMatches(byId("home"), "/cuentas")).toBe(false);
        expect(itemMatches(byId("movements"), "/movimientos/")).toBe(true);
        expect(itemMatches(byId("household"), "/gastos-grupo")).toBe(false);
        expect(itemMatches(byId("household"), "/grupo#x")).toBe(true);
    });
});
