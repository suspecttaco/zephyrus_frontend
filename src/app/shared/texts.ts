export const SHARED_TEXTS = {
    toastRegion: "Avisos",
    toastClose: "Cerrar aviso",
    retry: "Reintentar",
    cancel: "Cancelar",
    closeDialog: "Cerrar",
    closeModal: "Cerrar modal",
    loading: "Cargando…",
    pagination: "Paginación",
    previousPage: "Anterior",
    nextPage: "Siguiente",
    pageOf: (page: number, total: number) => `Página ${String(page)} de ${String(total)}`,
} as const;
