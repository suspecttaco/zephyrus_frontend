import {
    ADMIN_NAV_ITEM,
    availableNavItems,
    barLinks,
    bottomTabs,
    menuOf,
    NAV_ITEMS,
    sheetSections,
    SHELL_NAV_ITEMS,
    topLinks,
    visibleNavItems,
} from "./nav-items";

const labels = (items: readonly { label: string }[]) => items.map((item) => item.label);

describe("catálogo de navegación", () => {
    it("tiene 21 destinos con destinos únicos (ruta y consulta), el orden del diseño y «Contactos» sobre /contactos", () => {
        expect(labels(NAV_ITEMS)).toEqual([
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
            "Préstamos",
            "Inversiones",
            "Presupuestos",
            "Reportes",
            "Categorías",
            "Actividad",
            "Contactos",
            "Notificaciones",
            "Perfil",
        ]);
        expect(new Set(NAV_ITEMS.map((item) => `${item.path}?${JSON.stringify(item.query ?? {})}`)).size).toBe(21);
        expect(NAV_ITEMS.find((item) => item.id === "people")?.path).toBe("contactos");
    });

    it("cada destino tiene zona y, salvo los de la barra inferior, sección de la hoja", () => {
        for (const item of SHELL_NAV_ITEMS) {
            expect(item.zone, item.id).toBeDefined();
            expect(item.sheet !== undefined || item.tab === true, item.id).toBe(true);
        }
    });

    it("el ítem de administración es solo para el administrador y va al final del catálogo del shell", () => {
        expect(ADMIN_NAV_ITEM.roles).toEqual(["HOUSEHOLD_ADMIN"]);
        expect(SHELL_NAV_ITEMS).toHaveLength(22);
        expect(SHELL_NAV_ITEMS.at(-1)).toBe(ADMIN_NAV_ITEM);
        expect(NAV_ITEMS.some((item) => item.id === "admin")).toBe(false);
    });

    it.each([
        ["HOUSEHOLD_ADMIN", true],
        ["MEMBER", false],
        ["READER", false],
        [null, false],
    ] as const)("visibleNavItems con el rol %s muestra «Administración»: %s", (role, visible) => {
        const visibleItems = visibleNavItems(SHELL_NAV_ITEMS, role);
        expect(labels(visibleItems).includes("Administración")).toBe(visible);
        expect(visibleItems).toHaveLength(visible ? 22 : 21);
    });

    it("availableNavItems conserva solo las rutas que existen y se ignoran ** y las rutas sin path", () => {
        expect(labels(availableNavItems(NAV_ITEMS, ["", "cuentas", "perfil", "**"]))).toEqual([
            "Inicio",
            "Cuentas",
            "Perfil",
        ]);
        expect(availableNavItems(NAV_ITEMS, ["**", undefined])).toEqual([]);
    });
});

describe("derivados de navegación", () => {
    it("la cabecera pone Inicio, Cuentas y Movimientos antes de los menús y «Contactos» después", () => {
        const { leading, trailing } = topLinks(NAV_ITEMS);
        expect(labels(leading)).toEqual(["Inicio", "Cuentas", "Movimientos"]);
        expect(labels(trailing)).toEqual(["Contactos"]);
    });

    it("el menú Pagos tiene dos entradas y el menú Hogar seis más seis de «Seguimiento»", () => {
        expect(labels(menuOf(NAV_ITEMS, "pagos"))).toEqual(["Cortes y pagos", "Pagos recurrentes"]);
        expect(labels(menuOf(NAV_ITEMS, "hogar"))).toEqual([
            "Grupo familiar",
            "Gastos del grupo",
            "Balances",
            "Liquidaciones",
            "Deudas del hogar",
            "Listas compartidas",
        ]);
        expect(labels(menuOf(NAV_ITEMS, "seguimiento"))).toEqual([
            "Préstamos",
            "Inversiones",
            "Presupuestos",
            "Reportes",
            "Categorías",
            "Actividad",
        ]);
    });

    it("la barra inferior lleva Inicio, Cuentas, Movimientos y Hogar (a /grupo); «Más» no es del catálogo", () => {
        const tabs = bottomTabs(NAV_ITEMS);
        expect(labels(tabs)).toEqual(["Inicio", "Cuentas", "Movimientos", "Grupo familiar"]);
        expect(tabs.at(-1)?.path).toBe("grupo");
    });

    it("la hoja agrupa en Pagos, Hogar, Seguimiento y Cuenta con las entradas esperadas", () => {
        const sections = sheetSections(visibleNavItems(SHELL_NAV_ITEMS, "HOUSEHOLD_ADMIN"));
        expect(sections.map((section) => section.label)).toEqual(["Pagos", "Hogar", "Seguimiento", "Cuenta"]);
        expect(sections.map((section) => labels(section.items))).toEqual([
            ["Tarjetas y plazos", "Cortes y pagos", "Pagos recurrentes"],
            ["Gastos del grupo", "Balances", "Liquidaciones", "Deudas del hogar", "Listas compartidas"],
            ["Préstamos", "Inversiones", "Presupuestos", "Reportes", "Categorías", "Actividad"],
            ["Contactos", "Notificaciones", "Perfil", "Administración"],
        ]);
    });

    it("sin rol de administrador la sección Cuenta no incluye «Administración» y sin rutas desaparecen las secciones vacías", () => {
        const member = sheetSections(visibleNavItems(SHELL_NAV_ITEMS, "MEMBER"));
        expect(labels(member.at(-1)?.items ?? [])).toEqual(["Contactos", "Notificaciones", "Perfil"]);
        expect(sheetSections(availableNavItems(NAV_ITEMS, ["", "cuentas"]))).toEqual([]);
    });
});

describe("entrada «Tarjetas y plazos»", () => {
    it("apunta a la pestaña de compras a plazos de /movimientos y sigue contando /tarjetas como suyo", () => {
        const cards = NAV_ITEMS.find((item) => item.id === "cards");
        expect(cards).toMatchObject({ path: "movimientos", query: { vista: "plazos" }, also: ["tarjetas"] });
    });

    it("vive solo en la hoja «Más» (zona sheet), con `vista=plazos`, y no cuelga del menú Pagos", () => {
        const cards = SHELL_NAV_ITEMS.find((item) => item.id === "cards");
        expect(cards).toMatchObject({ zone: "sheet", sheet: "pagos", query: { vista: "plazos" } });
        expect(labels(menuOf(SHELL_NAV_ITEMS, "pagos"))).not.toContain("Tarjetas y plazos");
    });
});

describe("barLinks", () => {
    it("«Pagos» lleva a Cortes y pagos y «Hogar» a Grupo familiar, en ese orden", () => {
        expect(barLinks(NAV_ITEMS)).toEqual([
            { id: "pagos", label: "Pagos", path: "cortes" },
            { id: "hogar", label: "Hogar", path: "grupo" },
        ]);
    });

    it("sin Cortes y pagos apunta a la primera vista de la zona; sin zona no hay enlace", () => {
        const withoutCutoffs = NAV_ITEMS.filter((item) => item.id !== "cutoffs");
        expect(barLinks(withoutCutoffs)[0]).toEqual({ id: "pagos", label: "Pagos", path: "pagos-recurrentes" });
        expect(barLinks(NAV_ITEMS.filter((item) => item.zone !== "pagos")).map((link) => link.id)).toEqual(["hogar"]);
        expect(barLinks(NAV_ITEMS.filter((item) => item.zone !== "hogar")).map((link) => link.id)).toEqual(["pagos"]);
    });

    it("«Tarjetas y plazos» no cuelga de Pagos: vive solo en la hoja «Más»", () => {
        expect(menuOf(NAV_ITEMS, "pagos").map((item) => item.label)).toEqual(["Cortes y pagos", "Pagos recurrentes"]);
        expect(NAV_ITEMS.find((item) => item.id === "cards")?.zone).toBe("sheet");
    });
});
