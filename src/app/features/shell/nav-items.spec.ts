import { availableNavItems, listItems, NAV_ITEMS } from "./nav-items";

describe("catálogo de navegación", () => {
    it("tiene 17 destinos con el orden y las etiquetas de la maqueta", () => {
        expect(NAV_ITEMS.map((item) => item.label)).toEqual([
            "Inicio",
            "Cuentas",
            "Movimientos",
            "Tarjetas y plazos",
            "Cortes y pagos",
            "Grupo familiar",
            "Gastos del grupo",
            "Balances",
            "Liquidaciones",
            "Deudas del hogar",
            "Listas compartidas",
            "Personas",
            "Préstamos e inversiones",
            "Presupuestos y reportes",
            "Actividad",
            "Notificaciones",
            "Perfil",
        ]);
        expect(NAV_ITEMS.map((item) => item.icon)).toEqual([
            "dashboard",
            "receipt_long",
            "swap_vert",
            "credit_card",
            "event_available",
            "family_restroom",
            "payments",
            "balance",
            "handshake",
            "account_balance",
            "shopping_cart",
            "group",
            "trending_up",
            "bar_chart",
            "history",
            "notifications",
            "person",
        ]);
        expect(new Set(NAV_ITEMS.map((item) => item.path)).size).toBe(17);
    });

    it("Perfil no va en la lista y sí es destino de la barra inferior", () => {
        const profile = NAV_ITEMS.find((item) => item.id === "profile");
        expect(profile?.list).toBe(false);
        expect(listItems(NAV_ITEMS)).toHaveLength(16);
        expect(listItems(NAV_ITEMS).some((item) => item.label === "Perfil")).toBe(false);
    });

    it("con solo las rutas '' y perfil, la lista visible contiene solo Inicio", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio"]);
    });

    it("al añadir la ruta cuentas su ítem aparece sin tocar el catálogo", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "cuentas", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Cuentas"]);
    });

    it("al añadir la ruta movimientos su ítem aparece justo después de Cuentas", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "cuentas", "movimientos", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Cuentas", "Movimientos"]);
        expect(NAV_ITEMS.find((item) => item.path === "movimientos")?.exact).toBe(true);
    });

    it("la ruta ** y las rutas sin path se ignoran", () => {
        expect(availableNavItems(NAV_ITEMS, ["**", undefined])).toEqual([]);
    });
});
