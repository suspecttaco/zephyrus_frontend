export const NOTIFICATION_TEXTS = {
    title: "Notificaciones",
    unreadSummary: (count: number) =>
        count === 0
            ? "No tienes avisos sin leer."
            : count === 1
              ? "1 aviso sin leer."
              : `${String(count)} avisos sin leer.`,
    markAll: "Marcar todas como leídas",
    markAllHelp: "Marca todos tus avisos, no solo los de esta página.",
    markRead: "Marcar como leída",
    markReadFor: (title: string) => `Marcar como leída: ${title}`,
    open: (title: string) => `Abrir: ${title}`,
    unreadMark: "Sin leer",
    read: "Leída",
    refresh: "Actualizar",
    stateLabel: "Estado de los avisos",
    stateOptions: { todas: "Todas", "sin-leer": "Sin leer", leidas: "Leídas" },
    listRegion: "Avisos",
    empty: "No hay notificaciones en esta vista.",
    reloadFailed: "No se pudo actualizar la lista. Mostramos los avisos que ya tenías.",
    retry: "Reintentar",
    readerNote: "Con tu rol de lector puedes ver tus avisos, pero no marcarlos como leídos.",
    markedAll: (updated: number) =>
        updated === 0
            ? "No había avisos sin leer."
            : updated === 1
              ? "1 aviso marcado como leído."
              : `${String(updated)} avisos marcados como leídos.`,
    newNotices: (count: number) => (count === 1 ? "Hay 1 aviso nuevo" : `Hay ${String(count)} avisos nuevos`),
    showNew: "Mostrar",
    manyNew: (count: number) => `Tienes ${String(count)} avisos nuevos.`,
    unreadStatus: (count: number) => (count === 1 ? "1 sin leer" : `${String(count)} sin leer`),
} as const;
