import type { components } from "@app/core/api";
import { formatCountdown } from "@app/shared/countdown/countdown";
import { formatDate, type DateContext } from "@app/shared/format/date";
import { formatTime } from "@app/shared/format/time";

export type SupportRequest = components["schemas"]["SupportRequest"];
export type SupportRequestPage = components["schemas"]["SupportRequestPage"];
export type SupportAccount = components["schemas"]["SupportAccount"];
export type SupportStatus = SupportRequest["status"];
export type OwnEmailChange = NonNullable<components["schemas"]["OwnEmailChange"]["pending"]>;

export const REASON_MIN_LENGTH = 10;
export const REASON_MAX_LENGTH = 500;

export const SUPPORT_STATUS_LABELS = {
    PENDING: "En envío",
    SENT: "Enviado",
    AWAITING_CONFIRMATION: "Esperando confirmación",
    SCHEDULED: "Programado",
    APPLIED: "Aplicado",
    CANCELLED: "Cancelado",
    EXPIRED: "Caducado",
    FAILED: "No se completó",
} as const satisfies Record<SupportStatus, string>;

export const SUPPORT_KIND_LABELS = {
    email_change: "Cambio de correo",
    password_link: "Enlace de contraseña",
} as const satisfies Record<SupportRequest["kind"], string>;

export const SUPPORT_CANCELLER_LABELS = {
    ADMIN: "Administración",
    USER: "La persona",
    OLD_EMAIL: "Desde el correo anterior",
} as const satisfies Record<NonNullable<SupportRequest["cancelledBy"]>, string>;

export const SUPPORT_FAILURE_LABELS = {
    email_taken: "Ese correo ya está en uso.",
    account_changed: "La cuenta cambió después de la solicitud.",
    account_unavailable: "La cuenta ya no está disponible.",
    requester_not_admin: "Quien la pidió ya no es administrador.",
    notice_undeliverable: "No se pudo avisar al correo anterior.",
    undeliverable: "No se pudo enviar el correo.",
} as const satisfies Record<NonNullable<SupportRequest["failureReason"]>, string>;

export function normalizeReason(value: string): string {
    return value.replace(/\r\n/g, "\n").trim();
}

export function reasonProblem(value: string): string | null {
    const length = normalizeReason(value).length;
    if (length === 0) {
        return "Escribe el motivo.";
    }
    if (length < REASON_MIN_LENGTH) {
        return `Escribe al menos ${String(REASON_MIN_LENGTH)} caracteres.`;
    }
    return length > REASON_MAX_LENGTH ? `Escribe como máximo ${String(REASON_MAX_LENGTH)} caracteres.` : null;
}

export function isOpen(request: Pick<SupportRequest, "kind" | "status">): boolean {
    return (
        request.kind === "email_change" &&
        (request.status === "AWAITING_CONFIRMATION" || request.status === "SCHEDULED")
    );
}

const HOUR_SECONDS = 3600;
const DAY_SECONDS = 24 * HOUR_SECONDS;

export function waitLabel(seconds: number): string {
    if (seconds < HOUR_SECONDS) {
        return formatCountdown(seconds);
    }
    return seconds < 2 * DAY_SECONDS
        ? `${String(Math.ceil(seconds / HOUR_SECONDS))} h`
        : `${String(Math.ceil(seconds / DAY_SECONDS))} días`;
}

export function formatStamp(value: string, context: DateContext): string {
    return `${formatDate(value, context, "medium")}, ${formatTime(value, { timeZone: context.timeZone })}`;
}
