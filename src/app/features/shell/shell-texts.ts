export const SHELL_TEXTS = {
    skipToContent: "Saltar al contenido",
    brand: "Zephyrus",
    homeLink: "Zephyrus, ir al inicio",
    mainNavigation: "Navegación principal",
    mobileNavigation: "Navegación móvil",
    more: "Más",
    moreSections: "Más secciones",
    closeMoreSheet: "Cerrar menú Más",
    menuPayments: "Menú Pagos",
    menuHousehold: "Menú Hogar",
    payments: "Pagos",
    household: "Hogar",
    tracking: "Seguimiento",
    register: "Registrar",
    registerMenu: "Registrar nuevo",
    registerMovement: "Movimiento",
    registerInstallment: "Compra a plazos",
    registerRecurring: "Pago recurrente",
    registerGroupExpense: "Gasto del grupo",
    administration: "Administración",
    darkTheme: "Tema oscuro",
    notifications: "Notificaciones",
    profile: "Perfil",
    userMenu: "Menú de cuenta",
    signOut: "Cerrar sesión",
    signedOut: "Cerraste sesión.",
    noUnread: "No tienes avisos sin leer.",
    notFoundTitle: "No encontramos esta página",
    notFoundMessage: "La dirección no existe o ya no está disponible.",
    goHome: "Ir al inicio",
    householdLabel: "Hogar activo:",
    householdLoading: "Cargando hogares",
    zoneProposalLabel: "Zona horaria",
    zoneProposalAccept: "Usar esta zona",
    zoneProposalLater: "Ahora no",
    zoneProposalSaving: "Guardando…",
    zoneProposalError: "No pudimos guardar la zona. Intenta de nuevo.",
} as const;

export function zoneProposalText(city: string, offset: string): string {
    return `Tu dispositivo está en ${city} (${offset}). ¿Usar esta zona para tus cortes, pagos y reportes?`;
}

export function bellLabel(count: number | null): string {
    return count !== null && count > 0
        ? `${SHELL_TEXTS.notifications}, ${String(count)} sin leer`
        : SHELL_TEXTS.notifications;
}

export function unreadMessage(count: number): string {
    return count === 0
        ? SHELL_TEXTS.noUnread
        : count === 1
          ? "Tienes 1 aviso sin leer."
          : `Tienes ${String(count)} avisos sin leer.`;
}

export function sheetSubtitle(name: string | undefined, household: string | null): string {
    return [name, household].filter((part): part is string => part !== undefined && part !== "").join(" · ");
}

export function accountMenuLabel(name: string | undefined): string {
    return `Menú de cuenta de ${name ?? ""}`.trim();
}

export function profileLinkLabel(name: string | undefined): string {
    return `Perfil de ${name ?? ""}`.trim();
}
