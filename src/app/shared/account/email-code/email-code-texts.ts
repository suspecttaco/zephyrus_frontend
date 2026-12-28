import type { AccountRejectionReason, ValidationMessageSet } from "@app/core/api";
import { ACCOUNT_TEXTS } from "../account-texts";

export const CODE_LENGTH = 6;
export const CODE_PATTERN = /^\d{6}$/;

export const CODE_TEXTS = {
    continue: "Continuar",
    sending: "Enviando…",
    label: "Código de 6 dígitos",
    sent: (email: string) =>
        `Te enviamos un código a ${email}. Vale 10 minutos; usa el más reciente y revisa el spam. Si no llega, pide otro más tarde.`,
    resend: "Reenviar código",
    ask: "Enviar código",
    resent: "Te enviamos un código nuevo.",
    haveCode: "Ya tengo un código",
    incomplete: "Escribe los 6 dígitos del código.",
    missing: "Escribe el código",
    invalid: "El código no es correcto o ya venció. Tras 5 intentos fallidos hay que pedir otro.",
    confirmForPassword: (email: string) => `Para cambiar la contraseña, primero confirma tu correo ${email}.`,
    confirmForEmail: (email: string) => `Para cambiar el correo, primero confirma tu correo ${email}.`,
    wrongAddress: "Si el correo está mal escrito, pide ayuda al administrador del sistema.",
} as const;

export const CODE_MESSAGES: ValidationMessageSet = {
    fields: {
        code: {
            required: CODE_TEXTS.incomplete,
            invalid_type: CODE_TEXTS.incomplete,
            invalid_format: CODE_TEXTS.incomplete,
        },
    },
    fieldFallbacks: { code: CODE_TEXTS.incomplete },
};

export function currentPasswordProblem(reason: AccountRejectionReason | null): string | null {
    if (reason === "current_password_required") {
        return ACCOUNT_TEXTS.currentRequired;
    }
    return reason === "current_password_incorrect" ? ACCOUNT_TEXTS.currentIncorrect : null;
}
