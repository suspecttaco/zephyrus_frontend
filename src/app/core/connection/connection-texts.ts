const SAVE_WARNING =
    "Si estabas guardando algo, puede haberse guardado aunque no veas la respuesta: revisa antes de repetirlo.";

export const CONNECTION_TEXTS = {
    region: "Estado de la conexión",
    reconnecting: {
        title: "Reconectando con el servidor",
        body: `El servidor puede tardar hasta un minuto en despertar. Espera antes de reintentar. ${SAVE_WARNING}`,
    },
    waking: {
        title: "Despertando el servidor…",
        body: SAVE_WARNING,
    },
    slow: {
        title: "Despertando el servidor…",
        body: "La primera vez puede tardar hasta un minuto.",
    },
    databaseDown: {
        title: "Sin conexión con la base de datos",
        body: "Los cambios no se guardarán hasta que se recupere. Si estabas guardando algo, revisa si quedó guardado antes de repetirlo.",
    },
    gaveUp: {
        title: "No pudimos reconectar",
        body: `Revisa tu conexión e inténtalo de nuevo. ${SAVE_WARNING}`,
    },
    recovered: {
        title: "Conexión restablecida",
        body: "Ya puedes seguir trabajando. Actualiza la vista para ver los datos más recientes.",
    },
    retry: "Reintentar",
    refreshView: "Actualizar vista",
} as const;
