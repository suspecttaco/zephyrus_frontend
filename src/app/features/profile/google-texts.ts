import type { ToastVariant } from "@app/shared";

export const GOOGLE_SECTION_TEXTS = {
    title: "Google",
    description: "Entra con tu cuenta de Google además de tu contraseña.",
    link: "Vincular Google",
    linkedTitle: "Google vinculado",
    linkedOn: (date: string) => `Vinculado el ${date}`,
    unlink: "Desvincular Google",
    unavailable: "El acceso con Google no está disponible ahora.",
} as const;

interface Notice {
    readonly variant: ToastVariant;
    readonly message: string;
}

const NOTICES: Record<string, Notice> = {
    vinculada: { variant: "success", message: "Vinculaste tu cuenta de Google." },
    google_en_uso: { variant: "error", message: "Esa cuenta de Google ya está vinculada a otra cuenta de Zaldeo." },
    sesion_no_valida: {
        variant: "warning",
        message: "Tu sesión cambió mientras estabas en Google. Vuelve a intentarlo.",
    },
    cuenta_ya_vinculada: {
        variant: "warning",
        message: "Tu cuenta ya tiene otro Google vinculado. Desvincúlalo primero.",
    },
    cancelado: { variant: "info", message: "Cancelaste la vinculación." },
    google_fallo: { variant: "error", message: "No pudimos vincular Google. Inténtalo de nuevo." },
    correo_no_verificado: { variant: "error", message: "Google no ha verificado ese correo." },
    demasiados_intentos: { variant: "warning", message: "Demasiados intentos con Google. Espera unos minutos." },
};

// Lista cerrada: lo que llegue en la URL nunca se muestra.
export function googleLinkNotice(code: string): Notice {
    const key = Object.hasOwn(NOTICES, code) ? code : "google_fallo";
    return NOTICES[key];
}
