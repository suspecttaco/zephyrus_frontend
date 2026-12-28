import type { AlertVariant } from "@app/shared";

interface Notice {
    readonly variant: AlertVariant;
    readonly icon: string;
    readonly text: string;
}

const info = (text: string): Notice => ({ variant: "info", icon: "info", text });
const warning = (text: string): Notice => ({ variant: "warning", icon: "warning", text });
const error = (text: string): Notice => ({ variant: "error", icon: "error", text });

const CALLBACK_NOTICES = {
    cancelado: info("Cancelaste el acceso con Google."),
    sesion_expirada: warning("La solicitud a Google venció. Inténtalo de nuevo."),
    google_fallo: error("No pudimos entrar con Google. Inténtalo de nuevo o usa tu contraseña."),
    correo_no_verificado: error(
        "Google no ha verificado ese correo. Verifícalo en tu cuenta de Google o usa correo y contraseña.",
    ),
    cuenta_existente: warning(
        "Ya existe una cuenta con ese correo. Entra con tu contraseña (o recupérala) y vincula Google desde tu Perfil.",
    ),
    cuenta_ya_vinculada: warning(
        "La cuenta con ese correo está vinculada a otra cuenta de Google. Elige esa o entra con tu contraseña.",
    ),
    demasiados_intentos: warning("Demasiados intentos con Google. Espera unos minutos."),
} as const;

export type GoogleErrorCode = keyof typeof CALLBACK_NOTICES;

const NOTICES: Record<string, Notice> = {
    ...CALLBACK_NOTICES,
    sin_sesion: error("No pudimos abrir tu sesión. Inténtalo de nuevo."),
};

// Lista cerrada: lo que llegue en la URL nunca se muestra ni decide un destino.
export function googleErrorCode(raw: string): GoogleErrorCode {
    return Object.hasOwn(CALLBACK_NOTICES, raw) ? (raw as GoogleErrorCode) : "google_fallo";
}

export function googleNotice(aviso: string | null): Notice | null {
    const key = aviso?.startsWith("google-") ? aviso.slice("google-".length) : null;
    return key !== null && Object.hasOwn(NOTICES, key) ? (NOTICES[key] ?? null) : null;
}

export const GOOGLE_ACCESS_TEXTS = {
    divider: "o con tu correo",
    unreachable: "No pudimos conectar. Inténtalo de nuevo.",
} as const;

export const GOOGLE_RETURN_TEXTS = {
    entering: "Entrando…",
    created: "Creaste tu cuenta en Zaldeo.",
    failedTitle: "No pudimos abrir tu sesión",
    failedBody: "Revisa tu conexión y vuelve a intentarlo.",
    retry: "Reintentar",
} as const;

// Sin Google configurado no se puede invitar a usarlo.
export const ACCESS_LEADS = {
    login: "Ingresa con Google o con tu correo para revisar tus cuentas y saldos.",
    loginEmail: "Ingresa con tu correo para revisar tus cuentas y saldos.",
    register: "Empieza con Google o con tu correo para organizar tus cuentas y las de tu hogar.",
    registerEmail: "Empieza a organizar tus cuentas privadas y los gastos de tu hogar.",
} as const;
