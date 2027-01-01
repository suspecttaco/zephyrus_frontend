export const SHELL_TEXTS = {
    skipToContent: "Saltar al contenido",
    brand: "Zaldeo",
    homeLink: "Zaldeo, ir al inicio",
    mainNavigation: "Navegación principal",
    mobileNavigation: "Navegación móvil",
    more: "Más",
    moreSections: "Más secciones",
    closeMoreSheet: "Cerrar menú Más",
    household: "Hogar",
    register: "Registrar",
    registerMenu: "Registrar nuevo",
    registerMovement: "Movimiento",
    registerInstallment: "Compra a plazos",
    registerRecurring: "Pago recurrente",
    registerPersonalDebt: "Deuda personal",
    registerGroupExpense: "Gasto del grupo",
    administration: "Administración",
    theme: "Tema",
    themeMode: "Modo de tema",
    themeLight: "Claro",
    themeDark: "Oscuro",
    notifications: "Notificaciones",
    profile: "Perfil",
    sendFeedback: "Enviar comentario",
    news: "Novedades",
    installApp: "Instalar la app",
    profileAndPreferences: "Mi perfil y preferencias",
    userMenu: "Menú de cuenta",
    signOut: "Cerrar sesión",
    signedOut: "Cerraste sesión.",
    notFoundTitle: "No encontramos esta página",
    notFoundMessage: "La dirección no existe o ya no está disponible.",
    goHome: "Ir al inicio",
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

export function joinParts(...parts: (string | null | undefined)[]): string {
    return parts.filter(Boolean).join(" · ");
}

export function sheetSubtitle(name: string | undefined, household: string | null): string {
    return [name, household].filter((part): part is string => part !== undefined && part !== "").join(" · ");
}

export function accountMenuLabel(name: string | undefined): string {
    return `Menú de cuenta de ${name ?? ""}`.trim();
}
