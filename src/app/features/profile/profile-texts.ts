import type { ValidationMessageSet } from "@app/core/api";

export const PROFILE_TEXTS = {
    title: "Perfil",
    personalData: "Datos personales",
    fullName: "Nombre completo",
    email: "Correo electrónico",
    save: "Guardar cambios",
    saving: "Guardando…",
    saved: "Perfil actualizado.",
    identityLabel: "Identidad de cuenta",
    createdOn: (date: string) => `Cuenta creada el ${date}`,
    identifier: "Tu identificador",
    identifierHint: "Compártelo con quien administre un grupo para que te agregue.",
    identifierHintNarrow: "Compártelo si alguien te invitará a un grupo familiar o necesitarás soporte.",
    copy: "Copiar",
    copied: "Identificador copiado.",
    copyFallback: "Selecciona el identificador y cópialo.",
    preferences: "Preferencias",
    darkMode: "Modo oscuro",
    darkModeHint: "Se guarda en tu cuenta y se aplica en todos tus dispositivos.",
    session: "Sesión",
    signOut: "Cerrar sesión",
    signedOut: "Cerraste sesión.",
    nameRequired: "Escribe tu nombre.",
    emailRequired: "Escribe tu correo electrónico.",
    emailTaken: "Ya existe una cuenta con este correo.",
    discardTitle: "¿Descartar los cambios?",
    discardMessage: "Los cambios que hiciste en tu perfil no se han guardado.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir editando",
} as const;

const EMAIL_FALLBACK = "Revisa tu correo electrónico.";

export const PROFILE_MESSAGES: ValidationMessageSet = {
    fields: {
        name: {
            required: PROFILE_TEXTS.nameRequired,
            invalid_type: PROFILE_TEXTS.nameRequired,
            min_length: PROFILE_TEXTS.nameRequired,
            max_length: (n) => `El nombre admite hasta ${n} caracteres.`,
        },
        email: {
            required: PROFILE_TEXTS.emailRequired,
            invalid_type: "Escribe un correo electrónico válido.",
            invalid_format: "Escribe un correo electrónico válido.",
            email: "Escribe un correo electrónico válido.",
            max_length: (n) => `El correo admite hasta ${n} caracteres.`,
        },
    },
    fieldFallbacks: { name: "Revisa tu nombre.", email: EMAIL_FALLBACK },
};
