import { ADMIN_NAV_ITEM, availableNavItems, listItems, NAV_ITEMS, SHELL_NAV_ITEMS, visibleNavItems } from "./nav-items";

describe("catálogo de navegación", () => {
    it("tiene 18 destinos con el orden y las etiquetas de la maqueta", () => {
        expect(NAV_ITEMS.map((item) => item.label)).toEqual([
            "Inicio",
            "Cuentas",
            "Movimientos",
            "Tarjetas y plazos",
            "Cortes y pagos",
            "Pagos recurrentes",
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
            "autorenew",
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
        expect(new Set(NAV_ITEMS.map((item) => item.path)).size).toBe(18);
    });

    it("«Pagos recurrentes» va justo después de «Cortes y pagos» con su ruta e icono", () => {
        const index = NAV_ITEMS.findIndex((item) => item.id === "cutoffs");
        expect(NAV_ITEMS[index + 1]).toEqual({
            id: "recurring",
            path: "pagos-recurrentes",
            label: "Pagos recurrentes",
            icon: "autorenew",
        });
    });

    it("Perfil no va en la lista y sí es destino de la barra inferior", () => {
        const profile = NAV_ITEMS.find((item) => item.id === "profile");
        expect(profile?.list).toBe(false);
        expect(listItems(NAV_ITEMS)).toHaveLength(17);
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

    it("al añadir la ruta pagos-recurrentes su ítem aparece en la lista", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "pagos-recurrentes", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Pagos recurrentes"]);
    });

    it("al añadir la ruta grupo su ítem aparece en la lista sin tocar el catálogo", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "grupo", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Grupo familiar"]);
        expect(NAV_ITEMS.find((item) => item.path === "grupo")).toEqual({
            id: "household",
            path: "grupo",
            label: "Grupo familiar",
            icon: "family_restroom",
        });
    });

    it("al añadir la ruta gastos-grupo su ítem aparece en la lista sin tocar el catálogo", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "gastos-grupo", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Gastos del grupo"]);
        expect(NAV_ITEMS.find((item) => item.path === "gastos-grupo")).toEqual({
            id: "group-expenses",
            path: "gastos-grupo",
            label: "Gastos del grupo",
            icon: "payments",
        });
    });

    it("al añadir la ruta balances su ítem aparece en la lista sin tocar el catálogo", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "balances", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Balances"]);
        expect(NAV_ITEMS.find((item) => item.path === "balances")).toEqual({
            id: "balances",
            path: "balances",
            label: "Balances",
            icon: "balance",
        });
    });

    it("al añadir la ruta liquidaciones su ítem aparece en la lista sin tocar el catálogo", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "liquidaciones", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Liquidaciones"]);
        expect(NAV_ITEMS.find((item) => item.path === "liquidaciones")).toEqual({
            id: "settlements",
            path: "liquidaciones",
            label: "Liquidaciones",
            icon: "handshake",
        });
    });

    it("al añadir la ruta deudas su ítem aparece sin tocar el catálogo", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "deudas", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Deudas del hogar"]);
        expect(NAV_ITEMS.find((item) => item.path === "deudas")).toEqual({
            id: "debts",
            path: "deudas",
            label: "Deudas del hogar",
            icon: "account_balance",
        });
    });

    it("al añadir la ruta listas su ítem aparece sin tocar el catálogo", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "listas", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Listas compartidas"]);
    });

    it("la ruta ** y las rutas sin path se ignoran", () => {
        expect(availableNavItems(NAV_ITEMS, ["**", undefined])).toEqual([]);
    });

    it("al añadir las rutas notificaciones y actividad sus ítems aparecen sin tocar el catálogo", () => {
        const available = availableNavItems(NAV_ITEMS, ["", "actividad", "notificaciones", "perfil", "**"]);
        expect(listItems(available).map((item) => item.label)).toEqual(["Inicio", "Actividad", "Notificaciones"]);
        expect(NAV_ITEMS.find((item) => item.path === "notificaciones")).toEqual({
            id: "notifications",
            path: "notificaciones",
            label: "Notificaciones",
            icon: "notifications",
        });
        expect(NAV_ITEMS.find((item) => item.path === "actividad")).toEqual({
            id: "activity",
            path: "actividad",
            label: "Actividad",
            icon: "history",
        });
    });

    it("«Préstamos e inversiones» declara «inversiones» como destino hermano y ningún otro ítem lo hace", () => {
        expect(NAV_ITEMS.find((item) => item.id === "loans")?.also).toEqual(["inversiones"]);
        expect(NAV_ITEMS.filter((item) => item.also !== undefined).map((item) => item.id)).toEqual([
            "loans",
            "reports",
        ]);
        expect(NAV_ITEMS.find((item) => item.id === "reports")?.also).toEqual(["presupuestos", "categorias"]);
    });
});

describe("ítem de administración", () => {
    it("va al final de la lista del shell, con su ruta, icono y solo para el administrador", () => {
        expect(ADMIN_NAV_ITEM).toEqual({
            id: "admin",
            path: "administracion",
            label: "Administración",
            icon: "admin_panel_settings",
            roles: ["HOUSEHOLD_ADMIN"],
        });
        expect(SHELL_NAV_ITEMS).toHaveLength(19);
        expect(SHELL_NAV_ITEMS.at(-1)).toBe(ADMIN_NAV_ITEM);
        expect(NAV_ITEMS.some((item) => item.id === "admin")).toBe(false);
    });

    it.each([
        ["HOUSEHOLD_ADMIN", true],
        ["MEMBER", false],
        ["READER", false],
        [null, false],
    ] as const)("visibleNavItems con el rol %s muestra «Administración»: %s", (role, visible) => {
        const labels = visibleNavItems(SHELL_NAV_ITEMS, role).map((item) => item.label);
        expect(labels.includes("Administración")).toBe(visible);
        expect(labels).toHaveLength(visible ? 19 : 18);
    });

    it("aparece en la lista solo si la ruta existe y el rol lo permite", () => {
        const available = availableNavItems(SHELL_NAV_ITEMS, ["", "administracion", "perfil", "**"]);
        expect(listItems(visibleNavItems(available, "HOUSEHOLD_ADMIN")).map((item) => item.label)).toEqual([
            "Inicio",
            "Administración",
        ]);
        expect(listItems(visibleNavItems(available, "MEMBER")).map((item) => item.label)).toEqual(["Inicio"]);
        expect(availableNavItems(SHELL_NAV_ITEMS, ["", "perfil"]).some((item) => item.id === "admin")).toBe(false);
    });
});
