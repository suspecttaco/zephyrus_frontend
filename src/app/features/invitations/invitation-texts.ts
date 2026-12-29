import type { ValidationMessageSet } from "@app/core/api";
import { GROUP_ROLE_LABELS } from "@app/core/groups";

const CODE_REQUIRED = "Escribe el código.";
const CODE_TOO_LONG = "El código admite hasta 40 caracteres.";
const CODE_INVALID = "Revisa el código.";

export const INVITATION_TEXTS = {
    routeTitle: "Invitación · Zaldeo",
    joinTitle: "Unirme con un código",
    anonymousTitle: "Invitación a un hogar",
    anonymousBody: "Tienes una invitación a un hogar. Inicia sesión o crea tu cuenta para ver de quién es.",
    signIn: "Iniciar sesión",
    register: "Crear cuenta",
    codeLabel: "Código de invitación",
    codeHint: "También puedes pegar el enlace completo.",
    continue: "Continuar",
    loading: "Buscando tu invitación…",
    previewTitle: (household: string) => `Te invitaron a ${household}`,
    invitedBy: (person: string, role: "MEMBER" | "READER") => `${person} te invita como ${GROUP_ROLE_LABELS[role]}.`,
    roleSummary: { MEMBER: "Miembro: registra y consulta.", READER: "Lector: solo consulta." },
    expires: (date: string) => `Vence el ${date}.`,
    visibility: "Los miembros del hogar verán tu nombre y tu correo.",
    accept: "Aceptar y unirme",
    accepting: "Uniéndote…",
    dismiss: "Ahora no",
    joined: (household: string) => `Ya formas parte de ${household}.`,
    memberTitle: "Ya formas parte de este hogar.",
    goToGroups: "Ir a mis grupos",
    unavailableTitle: "Invitación no disponible",
    unavailable:
        "Esta invitación no está disponible. Puede que el código esté mal escrito, haya vencido, se haya usado o se haya revocado. Pide una nueva.",
    throttledTitle: "Espera un momento",
    throttled: (wait: string | null) =>
        `Demasiados intentos con códigos de invitación. Podrás intentarlo ${wait === null ? "más tarde" : `en ${wait}`}.`,
    failedTitle: "No pudimos revisar la invitación",
    retry: "Reintentar",
    codeRequired: CODE_REQUIRED,
    codeTooLong: CODE_TOO_LONG,
} as const;

export const INVITATION_MESSAGES: ValidationMessageSet = {
    fields: { code: { required: CODE_REQUIRED, max_length: CODE_TOO_LONG, invalid_type: CODE_INVALID } },
    fieldFallbacks: { code: CODE_INVALID },
};
