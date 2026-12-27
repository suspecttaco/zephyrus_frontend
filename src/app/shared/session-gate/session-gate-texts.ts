export const SESSION_GATE_TEXTS = {
    brand: "Zaldeo",
    opening: { title: "Abriendo Zaldeo…", body: "" },
    waking: { title: "Despertando el servidor…", body: "La primera vez puede tardar hasta un minuto." },
    unreachable: {
        title: "No pudimos conectar con el servidor",
        body: "Tu sesión sigue guardada. Revisa tu conexión e inténtalo de nuevo.",
    },
    retry: "Reintentar",
} as const;

export const SESSION_GATE_SLOW_MS = 2000;
