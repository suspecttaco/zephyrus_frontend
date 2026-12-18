import type { ValidationMessageSet } from "@app/core/api";

export const PREFERENCES_TEXTS = {
    darkMode: "Modo oscuro",
    darkModeHint: "Se guarda en tu cuenta y se aplica en todos tus dispositivos.",
    currency: "Moneda",
    currencyHint:
        "Solo cambia el símbolo y el formato de tus montos. No convierte ni modifica tus cantidades. Los avisos y las exportaciones que genera el servidor siguen escritos en pesos.",
    locale: "Formato regional",
    localeHint: "Cambia cómo se escriben cifras y fechas. Los textos de la aplicación siguen en español.",
    previewTitle: "Así se verá",
    save: "Guardar preferencias",
    saving: "Guardando…",
    saved: "Preferencias guardadas.",
    reset: "Restablecer",
    resetHint: "Valores por defecto: peso mexicano, español de México y tema claro.",
    resetDone: "Preferencias restablecidas.",
    loadError: "No pudimos cargar tus preferencias.",
    catalogError: (what: string) => `No pudimos cargar ${what}.`,
    currencies: "las monedas",
    locales: "los formatos regionales",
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
    },
    fieldFallbacks: {
        currency: "Elige una moneda de la lista.",
        locale: "Elige un formato regional de la lista.",
    },
};
