import type { GlobalRole } from "@app/core/auth";

// «sheet»: destinos que solo viven en la hoja «Más» y no cuelgan de ningún menú de la cabecera.
export type NavZone = "top" | "sheet" | "pagos" | "hogar" | "seguimiento" | "cuenta";
export type SheetSection = "pagos" | "hogar" | "seguimiento" | "cuenta";

export interface NavItem {
    id: string;
    path: string;
    label: string;
    icon: string;
    zone: NavZone;
    // Sección de la hoja «Más»; ausente = el destino ya está en la barra inferior.
    sheet?: SheetSection;
    // Pestaña de la barra inferior móvil.
    tab?: boolean;
    exact?: boolean;
    // Parámetros de consulta del destino: dos entradas pueden compartir ruta y distinguirse por ellos.
    query?: Readonly<Record<string, string>>;
    // Rutas que también cuentan como este destino (el detalle de una compra cuelga de /tarjetas).
    also?: readonly string[];
    roles?: readonly GlobalRole[];
    // Se abre sobre la vista actual en lugar de navegar.
    modal?: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
    { id: "home", path: "", label: "Inicio", icon: "grid_view", zone: "top", tab: true },
    { id: "accounts", path: "cuentas", label: "Cuentas", icon: "account_balance_wallet", zone: "top", tab: true },
    {
        id: "movements",
        path: "movimientos",
        label: "Movimientos",
        icon: "swap_vert",
        zone: "top",
        tab: true,
        exact: true,
    },
    {
        id: "cards",
        path: "movimientos",
        query: { vista: "plazos" },
        also: ["tarjetas"],
        label: "Tarjetas y plazos",
        icon: "credit_card",
        zone: "sheet",
        sheet: "pagos",
    },
    {
        id: "cutoffs",
        path: "cortes",
        label: "Cortes y pagos",
        icon: "event_available",
        zone: "pagos",
        sheet: "pagos",
    },
    {
        id: "recurring",
        path: "pagos-recurrentes",
        label: "Pagos recurrentes",
        icon: "autorenew",
        zone: "pagos",
        sheet: "pagos",
    },
    { id: "household", path: "grupo", label: "Grupo familiar", icon: "groups", zone: "hogar", tab: true },
    {
        id: "group-expenses",
        path: "gastos-grupo",
        label: "Gastos del grupo",
        icon: "payments",
        zone: "hogar",
        sheet: "hogar",
    },
    { id: "balances", path: "balances", label: "Balances", icon: "balance", zone: "hogar", sheet: "hogar" },
    {
        id: "settlements",
        path: "liquidaciones",
        label: "Liquidaciones",
        icon: "handshake",
        zone: "hogar",
        sheet: "hogar",
    },
    {
        id: "debts",
        path: "deudas",
        label: "Deudas del hogar",
        icon: "account_balance",
        zone: "hogar",
        sheet: "hogar",
    },
    {
        id: "lists",
        path: "listas",
        label: "Listas compartidas",
        icon: "shopping_cart",
        zone: "hogar",
        sheet: "hogar",
    },
    {
        id: "loans",
        path: "prestamos",
        label: "Préstamos",
        icon: "request_quote",
        zone: "seguimiento",
        sheet: "seguimiento",
    },
    {
        id: "investments",
        path: "inversiones",
        label: "Inversiones",
        icon: "trending_up",
        zone: "seguimiento",
        sheet: "seguimiento",
    },
    {
        id: "budgets",
        path: "presupuestos",
        label: "Presupuestos",
        icon: "pie_chart",
        zone: "seguimiento",
        sheet: "seguimiento",
    },
    {
        id: "reports",
        path: "reportes",
        label: "Reportes",
        icon: "bar_chart",
        zone: "seguimiento",
        sheet: "seguimiento",
    },
    {
        id: "categories",
        path: "categorias",
        label: "Categorías",
        icon: "category",
        zone: "seguimiento",
        sheet: "seguimiento",
    },
    {
        id: "activity",
        path: "actividad",
        label: "Actividad",
        icon: "history",
        zone: "seguimiento",
        sheet: "seguimiento",
    },
    { id: "people", path: "contactos", label: "Contactos", icon: "group", zone: "top", sheet: "cuenta" },
    {
        id: "notifications",
        path: "notificaciones",
        modal: "notificaciones",
        label: "Notificaciones",
        icon: "notifications",
        zone: "cuenta",
        sheet: "cuenta",
    },
    { id: "profile", path: "perfil", label: "Perfil", icon: "person_outline", zone: "cuenta", sheet: "cuenta" },
];

export const ADMIN_NAV_ITEM: NavItem = {
    id: "admin",
    path: "administracion",
    label: "Administración",
    icon: "admin_panel_settings",
    zone: "cuenta",
    sheet: "cuenta",
    roles: ["HOUSEHOLD_ADMIN"],
};

export const SHELL_NAV_ITEMS: readonly NavItem[] = [...NAV_ITEMS, ADMIN_NAV_ITEM];

export const SECTION_LABELS: Record<SheetSection, string> = {
    pagos: "Pagos",
    hogar: "Hogar",
    seguimiento: "Seguimiento",
    cuenta: "Cuenta",
};

export function availableNavItems(items: readonly NavItem[], childPaths: readonly (string | undefined)[]): NavItem[] {
    const existing = new Set(childPaths.filter((path): path is string => path !== undefined));
    return items.filter((item) => existing.has(item.path));
}

export function visibleNavItems(items: readonly NavItem[], role: GlobalRole | null): NavItem[] {
    return items.filter((item) => item.roles === undefined || (role !== null && item.roles.includes(role)));
}

// Cabecera: los destinos de la barra inferior van antes de los menús y «Contactos» después.
export function topLinks(items: readonly NavItem[]): { leading: NavItem[]; trailing: NavItem[] } {
    const top = items.filter((item) => item.zone === "top");
    return { leading: top.filter((item) => item.tab === true), trailing: top.filter((item) => item.tab !== true) };
}

export function bottomTabs(items: readonly NavItem[]): NavItem[] {
    return items.filter((item) => item.tab === true);
}

export function menuOf(items: readonly NavItem[], zone: "pagos" | "hogar" | "seguimiento"): NavItem[] {
    return items.filter((item) => item.zone === zone);
}

export interface BarLink {
    id: "pagos" | "hogar";
    label: string;
    path: string;
}

// «Pagos» y «Hogar» son un solo enlace de la barra: llevan a la primera vista de su zona y se marcan activos en todas las de la zona.
export function barLinks(items: readonly NavItem[]): BarLink[] {
    const payments = menuOf(items, "pagos");
    const household = menuOf(items, "hogar");
    const links: BarLink[] = [];
    const paymentsTarget = payments.find((item) => item.id === "cutoffs") ?? payments.at(0);
    if (paymentsTarget !== undefined) {
        links.push({ id: "pagos", label: SECTION_LABELS.pagos, path: paymentsTarget.path });
    }
    const householdTarget = household.find((item) => item.id === "household") ?? household.at(0);
    if (householdTarget !== undefined) {
        links.push({ id: "hogar", label: SECTION_LABELS.hogar, path: householdTarget.path });
    }
    return links;
}

export function sheetSections(items: readonly NavItem[]): { section: SheetSection; label: string; items: NavItem[] }[] {
    const order: SheetSection[] = ["pagos", "hogar", "seguimiento", "cuenta"];
    return order
        .map((section) => ({
            section,
            label: SECTION_LABELS[section],
            items: items.filter((item) => item.sheet === section),
        }))
        .filter((group) => group.items.length > 0);
}
