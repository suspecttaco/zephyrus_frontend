import type { ValidationMessageSet } from "@app/core/api";
import { ACCOUNT_TEXTS, PASSWORD_MESSAGES } from "@app/shared/account/account-texts";

export const GOOGLE_DIALOG_TEXTS = {
    linkTitle: "Vincular Google",
    linkNotice: "Ingresa tu contraseña actual para confirmar y conectar tu cuenta de Google.",
    confirmFirst: (email: string) => `Para vincular Google, primero confirma tu correo ${email}.`,
    alreadyLinked: "Tu cuenta ya tiene Google vinculado.",
    unavailable: "El acceso con Google no está disponible ahora.",
    unlinkTitle: "Desvincular Google",
    unlinkNotice: (email: string) => `Ingresa tu contraseña actual para desconectar ${email}.`,
    openSessions: "Las sesiones que ya tengas abiertas no se cerrarán al desvincular Google.",
    wrongPassword: "La contraseña no es correcta",
    passwordFirst: "Antes de desvincular Google, crea una contraseña para no quedarte sin acceso.",
    link: "Vincular Google",
    linking: "Abriendo Google…",
    unlink: "Desvincular Google",
    unlinking: "Desvinculando…",
    unlinked: "Desvinculaste Google.",
} as const;

export const CURRENT_PASSWORD_MESSAGES: ValidationMessageSet = {
    fields: {
        currentPassword: {
            required: ACCOUNT_TEXTS.currentRequired,
            invalid_type: ACCOUNT_TEXTS.currentRequired,
            min_length: ACCOUNT_TEXTS.currentRequired,
        },
    },
    fieldFallbacks: PASSWORD_MESSAGES.fieldFallbacks,
};
