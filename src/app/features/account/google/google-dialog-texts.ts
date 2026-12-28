import type { ValidationMessageSet } from "@app/core/api";
import { ACCOUNT_TEXTS, PASSWORD_MESSAGES } from "@app/shared/account/account-texts";

export const GOOGLE_DIALOG_TEXTS = {
    linkTitle: "Vincular Google",
    linkNotice: "Te llevaremos a Google para elegir la cuenta. Puede tener un correo distinto.",
    confirmFirst: (email: string) => `Para vincular Google, primero confirma tu correo ${email}.`,
    alreadyLinked: "Tu cuenta ya tiene Google vinculado.",
    unavailable: "El acceso con Google no está disponible ahora.",
    unlinkTitle: "Desvincular Google",
    unlinkNotice: (email: string) =>
        `Dejarás de poder entrar con ${email}. Seguirás entrando con tu correo y contraseña.`,
    passwordFirst: "Antes de desvincular Google, crea una contraseña para no quedarte sin acceso.",
    unlink: "Desvincular",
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
