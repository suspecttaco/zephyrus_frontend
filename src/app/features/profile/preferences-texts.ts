import type { ValidationMessageSet } from "@app/core/api";

export const PREFERENCES_TEXTS = {
    darkMode: "Modo oscuro",
    darkModeHint: "Se guarda en tu cuenta y se aplica en todos tus dispositivos.",
    darkModeHintNarrow: "Alterna entre el tema claro y oscuro de la interfaz.",
    darkModeAction: "Activar modo oscuro",
    currency: "Moneda",
    currencyHint:
        "Solo cambia el símbolo y el formato de tus montos. No convierte ni modifica tus cantidades. Los avisos y las exportaciones que genera el servidor siguen escritos en pesos.",
    currencyHintNarrow: "Cambia cómo se muestran los montos. No convierte tus cantidades.",
    locale: "Formato regional",
    localeHint: "Cambia cómo se escriben cifras y fechas. Los textos de la aplicación siguen en español.",
    localeHintNarrow: "Define separadores de miles, decimales y fechas.",
    timeZone: "Zona horaria",
    timeZoneHint:
        "Cambia el día en que empiezan y terminan tus cortes, pagos y reportes. Tus movimientos y montos no cambian. Si no ves la tuya, busca la ciudad más cercana.",
    timeZoneHintNarrow: "Afecta fechas de corte y recordatorios.",
    zoneSearch: "Buscar zona",
    zoneSearchPlaceholder: "Buscar ciudad o región...",
    zoneSearchPlaceholderNarrow: "Buscar ciudad o zona...",
    zonesCount: (count: number) => (count === 1 ? "1 zona" : `${String(count)} zonas`),
    zonesMatching: (count: number) => (count === 1 ? "1 zona coincide" : `${String(count)} zonas coinciden`),
    zonesNone: (query: string) => `Ninguna zona coincide con “${query}”`,
    zonesEmpty: "No hay zonas horarias disponibles.",
    useDefaultZone: "Usar la zona por defecto (America/Mexico_City)",
    zoneReset: "Zona restablecida.",
    previewTime: "Hora en tu zona",
    previewTitle: "Así se verá",
    save: "Guardar preferencias",
    saving: "Guardando…",
    saved: "Preferencias guardadas.",
    reset: "Restablecer",
    resetHint:
        "Valores por defecto: peso mexicano, español de México, tema claro y paleta Bosque y Ámbar. No cambia tu zona horaria.",
    resetHintNarrow:
        "Por defecto: MXN · español de México · tema claro y paleta Bosque y Ámbar. No cambia tu zona horaria.",
    resetDone: "Preferencias restablecidas.",
    loadError: "No pudimos cargar tus preferencias.",
    catalogError: (what: string) => `No pudimos cargar ${what}.`,
    currencies: "las monedas",
    locales: "los formatos regionales",
    timeZones: "las zonas horarias",
    retry: "Reintentar",
    saveError: "No pudimos guardar tus preferencias.",
    unavailable: (code: string) => `${code} (ya no disponible)`,
    discardTitle: "¿Descartar los cambios?",
    discardMessage: "Los cambios que hiciste en tu perfil no se han guardado.",
} as const;

export const PREFERENCES_MESSAGES: ValidationMessageSet = {
    fields: {
        currency: { invalid_value: "Elige una moneda de la lista." },
        locale: { invalid_value: "Elige un formato regional de la lista." },
        timeZone: { invalid_value: "Elige una zona horaria de la lista." },
    },
    fieldFallbacks: {
        currency: "Elige una moneda de la lista.",
        locale: "Elige un formato regional de la lista.",
        timeZone: "Elige una zona horaria de la lista.",
    },
};
