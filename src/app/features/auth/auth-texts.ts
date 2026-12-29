import { waitLabel } from "@app/shared/countdown/countdown";
import type { ValidationMessageSet } from "@app/core/api";

export const AUTH_TEXTS = {
    expired: "Tu sesión expiró. Inicia sesión de nuevo.",
    invitationWaiting: "Al entrar verás tu invitación.",
    haveInvitationCode: "Tengo un código de invitación",
    ended: "Tu sesión ya no es válida: pudo cerrarse por inactividad o desde otro dispositivo. Inicia sesión de nuevo.",
    remember: "Mantener sesión iniciada en este equipo",
    rememberHint: "Déjala sin marcar si el equipo es de uso compartido.",
    loginFailed: "El correo o la contraseña no son correctos.",
    loginFailedGoogle: "Si te registraste con Google, usa «Continuar con Google».",
    emailTaken: "Ya existe una cuenta con este correo. Inicia sesión o usa otro.",
    registerThrottled: (seconds: number | null) =>
        `Se crearon demasiadas cuentas desde tu conexión. ${
            seconds === null ? "Vuelve a intentarlo más tarde." : `Podrás registrarte en ${waitLabel(seconds)}.`
        }`,
    lockout: "Demasiados intentos, espera un momento antes de volver a intentar.",
    passwordHint:
        "Mínimo 8 caracteres, con al menos una letra y un número. Toda cuenta nueva inicia con rol global de Miembro.",
    emailRequired: "Escribe tu correo electrónico.",
    passwordRequired: "Escribe tu contraseña.",
    newPasswordRequired: "Escribe una contraseña.",
    nameRequired: "Escribe tu nombre.",
    passwordReset: "Contraseña cambiada. Inicia sesión con la nueva.",
} as const;

const EMAIL_FIELD = {
    required: AUTH_TEXTS.emailRequired,
    invalid_type: "Escribe un correo electrónico válido.",
    invalid_format: "Escribe un correo electrónico válido.",
    email: "Escribe un correo electrónico válido.",
    max_length: (n: string) => `El correo admite hasta ${n} caracteres.`,
} as const;

const EMAIL_FALLBACK = "Revisa tu correo electrónico.";
const PASSWORD_FALLBACK = "Revisa tu contraseña.";

export const LOGIN_MESSAGES: ValidationMessageSet = {
    fields: {
        email: EMAIL_FIELD,
        password: {
            required: AUTH_TEXTS.passwordRequired,
            invalid_type: AUTH_TEXTS.passwordRequired,
            min_length: AUTH_TEXTS.passwordRequired,
        },
    },
    fieldFallbacks: { email: EMAIL_FALLBACK, password: PASSWORD_FALLBACK },
};

export const REGISTER_MESSAGES: ValidationMessageSet = {
    fields: {
        name: {
            required: AUTH_TEXTS.nameRequired,
            invalid_type: AUTH_TEXTS.nameRequired,
            min_length: AUTH_TEXTS.nameRequired,
            max_length: (n) => `El nombre admite hasta ${n} caracteres.`,
        },
        email: EMAIL_FIELD,
        password: {
            required: AUTH_TEXTS.newPasswordRequired,
            invalid_type: AUTH_TEXTS.newPasswordRequired,
        },
    },
    fieldFallbacks: { name: "Revisa tu nombre.", email: EMAIL_FALLBACK, password: PASSWORD_FALLBACK },
};
