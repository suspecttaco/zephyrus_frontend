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
    preferences: "Preferencias",
    categoriesRegion: "Categorías personales",
    categoriesNote: "Las categorías de tus movimientos, pagos recurrentes y compras a plazos.",
    session: "Sesión",
    signOut: "Cerrar sesión",
    signedOut: "Cerraste sesión.",
    deleteAccount: "Eliminar cuenta",
    deleteAccountNotice: "Borra tu cuenta y tus datos privados. No se puede deshacer.",
    nameRequired: "Escribe tu nombre.",
    emailRequired: "Escribe tu correo electrónico.",
    emailTaken: "Ya existe una cuenta con este correo.",
    discardTitle: "¿Descartar los cambios?",
    discardMessage: "Los cambios que hiciste en tu perfil no se han guardado.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir editando",
} as const;

export const EMAIL_INVALID = "Escribe un correo electrónico válido.";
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
            invalid_type: EMAIL_INVALID,
            invalid_format: EMAIL_INVALID,
            email: EMAIL_INVALID,
            max_length: (n) => `El correo admite hasta ${n} caracteres.`,
        },
    },
    fieldFallbacks: { name: "Revisa tu nombre.", email: EMAIL_FALLBACK },
};
