import {
    ADMIN_NAV_ITEM,
    availableNavItems,
    barLinks,
    bottomTabs,
    menuOf,
    NAV_ITEMS,
    sheetItems,
    SHELL_NAV_ITEMS,
    topLinks,
    visibleNavItems,
} from "./nav-items";

const labels = (items: readonly { label: string }[]) => items.map((item) => item.label);

describe("catálogo de navegación", () => {
    it("tiene 23 destinos con destinos únicos (ruta y consulta), el orden del diseño y «Contactos» sobre /contactos", () => {
        expect(labels(NAV_ITEMS)).toEqual([
            "Inicio",
            "Cuentas",
            "Movimientos",
            "Tarjetas y plazos",
            "Cortes y pagos",
            "Pagos recurrentes",
            "Contactos",
            "Grupo familiar",
            "Gastos del grupo",
            "Balances",
            "Liquidaciones",
            "Deudas del hogar",
            "Listas compartidas",
            "Préstamos",
            "Inversiones",
            "Presupuestos",
            "Mis reportes",
            "Reportes del hogar",
            "Actividad",
            "Notificaciones",
            "Novedades",
            "Enviar comentario",
            "Perfil",
        ]);
        expect(new Set(NAV_ITEMS.map((item) => `${item.path}?${JSON.stringify(item.query ?? {})}`)).size).toBe(23);
        expect(NAV_ITEMS.find((item) => item.id === "people")?.path).toBe("contactos");
    });

    it("cada destino tiene zona y los de la barra inferior no se repiten en la hoja", () => {
        for (const item of SHELL_NAV_ITEMS) {
            expect(item.zone, item.id).toBeDefined();
            expect(item.sheet === true && item.tab === true, item.id).toBe(false);
        }
    });

    it("el ítem de administración es solo para el administrador y va al final del catálogo del shell", () => {
        expect(ADMIN_NAV_ITEM.roles).toEqual(["SYSTEM_ADMIN"]);
        expect(SHELL_NAV_ITEMS).toHaveLength(24);
        expect(SHELL_NAV_ITEMS.at(-1)).toBe(ADMIN_NAV_ITEM);
        expect(NAV_ITEMS.some((item) => item.id === "admin")).toBe(false);
    });

    it.each([
        ["SYSTEM_ADMIN", true],
        ["MEMBER", false],
        ["READER", false],
        [null, false],
    ] as const)("visibleNavItems con el rol %s muestra «Administración»: %s", (role, visible) => {
        const visibleItems = visibleNavItems(SHELL_NAV_ITEMS, role);
        expect(labels(visibleItems).includes("Administración")).toBe(visible);
        expect(visibleItems).toHaveLength(visible ? 24 : 23);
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

    it("el menú Pagos tiene dos entradas y el menú Hogar seis más cinco de «Seguimiento»", () => {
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
            "Reportes del hogar",
            "Actividad",
        ]);
    });

    it("la barra inferior lleva Inicio, Cuentas, Movimientos y Hogar (a /grupo); «Más» no es del catálogo", () => {
        const tabs = bottomTabs(NAV_ITEMS);
        expect(labels(tabs)).toEqual(["Inicio", "Cuentas", "Movimientos", "Grupo familiar"]);
        expect(tabs.at(-1)?.path).toBe("grupo");
    });

    it("la hoja es la lista plana del mockup, en su orden", () => {
        expect(labels(sheetItems(visibleNavItems(SHELL_NAV_ITEMS, "SYSTEM_ADMIN")))).toEqual([
            "Tarjetas y plazos",
            "Pagos recurrentes",
            "Contactos",
            "Préstamos",
            "Inversiones",
            "Presupuestos",
            "Mis reportes",
            "Reportes del hogar",
            "Actividad",
            "Notificaciones",
            "Novedades",
            "Enviar comentario",
            "Perfil",
            "Administración",
        ]);
        expect(labels(sheetItems(visibleNavItems(SHELL_NAV_ITEMS, "MEMBER")))).not.toContain("Administración");
    });
});

describe("reportes propios y del hogar (R13)", () => {
    it("«Mis reportes» vive solo en la hoja; «Reportes del hogar» cuelga además de la zona del hogar", () => {
        expect(NAV_ITEMS.find((item) => item.id === "reports")).toMatchObject({
            path: "reportes",
            label: "Mis reportes",
            zone: "sheet",
            sheet: true,
        });
        expect(NAV_ITEMS.find((item) => item.id === "household-reports")).toMatchObject({
            path: "reportes-hogar",
            label: "Reportes del hogar",
            zone: "seguimiento",
            sheet: true,
        });
    });
});

describe("entrada «Enviar comentario» (R1)", () => {
    it.each(["SYSTEM_ADMIN", "MEMBER", "READER"] as const)("con el rol %s está en la hoja y abre su modal", (role) => {
        const item = sheetItems(visibleNavItems(SHELL_NAV_ITEMS, role)).find((entry) => entry.id === "feedback");
        expect(item).toMatchObject({ modal: "comentario", zone: "cuenta", icon: "rate_review" });
    });
});

describe("entrada «Novedades» (F74 R7)", () => {
    it.each(["SYSTEM_ADMIN", "MEMBER", "READER"] as const)(
        "con el rol %s está en la hoja, antes de «Enviar comentario»",
        (role) => {
            const sheet = sheetItems(visibleNavItems(SHELL_NAV_ITEMS, role));
            const index = sheet.findIndex((entry) => entry.id === "news");
            expect(sheet[index]).toMatchObject({ path: "novedades", label: "Novedades", icon: "campaign" });
            expect(sheet[index + 1]?.id).toBe("feedback");
        },
    );
});

describe("entrada «Tarjetas y plazos»", () => {
    it("apunta a la pestaña de compras a plazos de /movimientos y sigue contando /tarjetas como suyo", () => {
        const cards = NAV_ITEMS.find((item) => item.id === "cards");
        expect(cards).toMatchObject({ path: "movimientos", query: { vista: "plazos" }, also: ["tarjetas"] });
    });

    it("vive solo en la hoja «Más» (zona sheet), con `vista=plazos`, y no cuelga del menú Pagos", () => {
        const cards = SHELL_NAV_ITEMS.find((item) => item.id === "cards");
        expect(cards).toMatchObject({ zone: "sheet", sheet: true, query: { vista: "plazos" } });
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
