import type { ValidationMessageSet } from "@app/core/api";

const SPAM = "Si llega ahí, márcalo como deseado.";

export const ACCOUNT_TEXTS = {
    bannerTitle: "Confirma tu correo",
    // No afirma un envío: las cuentas creadas antes de la verificación nunca recibieron el enlace.
    bannerBody: (email: string) =>
        `Confirma que el correo ${email} es tuyo. Si no ves el enlace, revisa tu carpeta de spam o pídelo.`,
    bannerDismiss: "Ahora no",
    verified: "Correo confirmado",
    unverified: "Correo sin confirmar",
    resend: "Enviar correo",
    sendAgain: "Reenviar correo",
    resending: "Enviando…",
    verificationSent: `Te enviamos un correo. Revisa también la carpeta de spam. ${SPAM}`,
    newAddressSent: `Te enviamos un correo a la dirección nueva. Revisa también la carpeta de spam. ${SPAM}`,
    recoverySent: `Si hay una cuenta con ese correo, te enviamos un enlace. Vale 30 minutos; revisa también el spam. ${SPAM}`,
    limited: "Ya pediste varios correos. Vuelve a intentarlo en",
    resendIn: "Podrás reenviar en",
    tooMany: "Demasiados intentos. Vuelve a intentarlo en",
    brand: "Zaldeo",
    retry: "Reintentar",
    signIn: "Iniciar sesión",
    goHome: "Ir a Zaldeo",
    confirming: "Confirmando tu correo…",
    loading: "Abriendo el enlace…",
    verifiedTitle: "Correo confirmado",
    verifiedBody: "Ya puedes iniciar sesión con tu cuenta.",
    verifiedToast: "Correo confirmado.",
    invalidTitle: "Este enlace ya no sirve",
    invalidBody: "Puede que haya vencido o que ya se haya usado.",
    reopen: "Ábrelo otra vez desde el correo.",
    failedTitle: "No pudimos confirmar tu correo",
    limitedTitle: "Espera un momento",
    newLink: "Pedir otro enlace",
    goProfile: "Ir a mi perfil",
    resetTitle: "Elige una contraseña nueva",
    newPassword: "Contraseña nueva",
    passwordHint: "Mínimo 8 caracteres, con al menos una letra y un número.",
    savePassword: "Guardar contraseña",
    saving: "Guardando…",
    resetDoneTitle: "Contraseña cambiada",
    closingIn: (seconds: number) =>
        `Cerraremos la sesión de este navegador en ${String(seconds)} ${seconds === 1 ? "segundo" : "segundos"}.`,
    changeTitle: "Cambiar contraseña",
    changeNotice: "Se cerrarán tus otras sesiones.",
    createTitle: "Crear contraseña",
    createNotice: "Además de Google, podrás entrar con tu correo. Se cerrarán tus otras sesiones.",
    created: "Contraseña creada.",
    codeUnavailable:
        "Ahora no podemos enviar correos y, sin código, no podemos confirmar que eres tú. Inténtalo más tarde.",
    methodsLoading: "Revisando tu acceso…",
    currentPassword: "Contraseña actual",
    currentPasswordHint: "La pedimos para proteger tu cuenta.",
    currentRequired: "Escribe tu contraseña actual.",
    currentIncorrect: "La contraseña actual no es correcta.",
    newRequired: "Escribe una contraseña.",
    forgot: "¿No recuerdas la actual? Envíame un enlace",
    cancel: "Cancelar",
    changed: "Contraseña actualizada.",
    unknownResult: "No sabemos si se guardó. Si te pide entrar de nuevo, usa la contraseña nueva.",
    security: "Seguridad",
} as const;

export const CHANGE_PASSWORD_DISCARD = {
    discardTitle: "¿Descartar los cambios?",
    discardMessage: "La contraseña no se ha guardado.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir editando",
} as const;

export const PASSWORD_MESSAGES: ValidationMessageSet = {
    fields: {
        newPassword: { required: ACCOUNT_TEXTS.newRequired, invalid_type: ACCOUNT_TEXTS.newRequired },
        currentPassword: {
            required: ACCOUNT_TEXTS.currentRequired,
            invalid_type: ACCOUNT_TEXTS.currentRequired,
            min_length: ACCOUNT_TEXTS.currentRequired,
        },
    },
    fieldFallbacks: { newPassword: "Revisa la contraseña nueva.", currentPassword: "Revisa tu contraseña actual." },
};
