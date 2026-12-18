import type { GlobalRole } from "@app/core/auth";

export interface NavItem {
    id: string;
    path: string;
    label: string;
    icon: string;
    list?: boolean;
    exact?: boolean;
    also?: readonly string[];
    roles?: readonly GlobalRole[];
}

export const NAV_ITEMS: readonly NavItem[] = [
    { id: "home", path: "", label: "Inicio", icon: "dashboard" },
    {
        id: "accounts",
        path: "cuentas",
        label: "Cuentas",
        icon: "receipt_long",
    },
    { id: "movements", path: "movimientos", label: "Movimientos", icon: "swap_vert", exact: true },
    { id: "cards", path: "tarjetas", label: "Tarjetas y plazos", icon: "credit_card" },
    { id: "cutoffs", path: "cortes", label: "Cortes y pagos", icon: "event_available" },
    { id: "recurring", path: "pagos-recurrentes", label: "Pagos recurrentes", icon: "autorenew" },
    {
        id: "household",
        path: "grupo",
        label: "Grupo familiar",
        icon: "family_restroom",
    },
    { id: "group-expenses", path: "gastos-grupo", label: "Gastos del grupo", icon: "payments" },
    { id: "balances", path: "balances", label: "Balances", icon: "balance" },
    { id: "settlements", path: "liquidaciones", label: "Liquidaciones", icon: "handshake" },
    { id: "debts", path: "deudas", label: "Deudas del hogar", icon: "account_balance" },
    { id: "lists", path: "listas", label: "Listas compartidas", icon: "shopping_cart" },
    { id: "people", path: "personas", label: "Personas", icon: "group" },
    { id: "loans", path: "prestamos", label: "Préstamos e inversiones", icon: "trending_up", also: ["inversiones"] },
    {
        id: "reports",
        path: "reportes",
        label: "Presupuestos y reportes",
        icon: "bar_chart",
        also: ["presupuestos", "categorias"],
    },
    { id: "activity", path: "actividad", label: "Actividad", icon: "history" },
    { id: "notifications", path: "notificaciones", label: "Notificaciones", icon: "notifications" },
    {
        id: "profile",
        path: "perfil",
        label: "Perfil",
        icon: "person",
        list: false,
    },
];

export const ADMIN_NAV_ITEM: NavItem = {
    id: "admin",
    path: "administracion",
    label: "Administración",
    icon: "admin_panel_settings",
    roles: ["HOUSEHOLD_ADMIN"],
};

export const SHELL_NAV_ITEMS: readonly NavItem[] = [...NAV_ITEMS, ADMIN_NAV_ITEM];

export function availableNavItems(items: readonly NavItem[], childPaths: readonly (string | undefined)[]): NavItem[] {
    const existing = new Set(childPaths.filter((path): path is string => path !== undefined));
    return items.filter((item) => existing.has(item.path));
}

export function listItems(items: readonly NavItem[]): NavItem[] {
    return items.filter((item) => item.list !== false);
}

export function visibleNavItems(items: readonly NavItem[], role: GlobalRole | null): NavItem[] {
    return items.filter((item) => item.roles === undefined || (role !== null && item.roles.includes(role)));
}
