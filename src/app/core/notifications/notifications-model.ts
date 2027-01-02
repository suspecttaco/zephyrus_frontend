import type { components } from "@app/core/api";
import type { GlobalRole } from "@app/core/auth";
import { formatDate, formatTime, type BadgeTone } from "@app/shared";
import { NOTIFICATION_TEXTS } from "./notification-texts";

export type AppNotification = components["schemas"]["Notification"];
export type NotificationPage = components["schemas"]["NotificationPage"];
export type NotificationType = components["schemas"]["NotificationType"];

export interface NotificationMeta {
    title: string;
    icon: string;
    tone: BadgeTone;
    toast: "info" | "warning";
}

export const NOTIFICATION_TYPE_META: Record<NotificationType, NotificationMeta> = {
    SETTLEMENT_CREATED: { title: "Nueva liquidación", icon: "handshake", tone: "info", toast: "info" },
    SETTLEMENT_NOTIFIED: {
        title: "Liquidación pendiente de pago",
        icon: "payments",
        tone: "info",
        toast: "info",
    },
    SETTLEMENT_PAYMENT_DECLARED: { title: "Pago declarado", icon: "payments", tone: "info", toast: "info" },
    SETTLEMENT_PAYMENT_REJECTED: { title: "Pago rechazado", icon: "cancel", tone: "warning", toast: "warning" },
    SETTLEMENT_VERIFIED: { title: "Liquidación verificada", icon: "check_circle", tone: "success", toast: "info" },
    SETTLEMENT_CANCELLED: { title: "Liquidación anulada", icon: "cancel", tone: "warning", toast: "warning" },
    CARD_CUTOFF_REMINDER: { title: "Corte de tarjeta", icon: "credit_card", tone: "info", toast: "info" },
    HOUSEHOLD_DEBT_CREATED: {
        title: "Deuda del hogar registrada",
        icon: "account_balance",
        tone: "info",
        toast: "info",
    },
    HOUSEHOLD_DEBT_COLLECTED: { title: "Cobro registrado", icon: "payments", tone: "success", toast: "info" },
    HOUSEHOLD_DEBT_DISPUTED: { title: "Deuda disputada", icon: "gavel", tone: "warning", toast: "warning" },
    HOUSEHOLD_DEBT_DISPUTE_WITHDRAWN: { title: "Disputa retirada", icon: "gavel", tone: "neutral", toast: "info" },
    HOUSEHOLD_DEBT_DISPUTE_RESOLVED: { title: "Disputa resuelta", icon: "gavel", tone: "neutral", toast: "info" },
    HOUSEHOLD_DEBT_CANCELLED: { title: "Deuda anulada", icon: "cancel", tone: "neutral", toast: "info" },
    HOUSEHOLD_DEBT_SETTLED: { title: "Deuda saldada", icon: "check_circle", tone: "success", toast: "info" },
    CARD_PAYMENT_REMINDER: {
        title: "Fecha límite de tarjeta",
        icon: "event_upcoming",
        tone: "warning",
        toast: "warning",
    },
    INSTALLMENT_CHARGE_REMINDER: {
        title: "Mensualidades por cargar",
        icon: "calendar_month",
        tone: "info",
        toast: "info",
    },
    RECURRING_PAYMENT_REMINDER: {
        title: "Pago recurrente próximo",
        icon: "event_repeat",
        tone: "info",
        toast: "info",
    },
    DEBT_PAYMENT_REMINDER: { title: "Deuda por pagar", icon: "event_busy", tone: "warning", toast: "warning" },
    DEBT_COLLECTION_REMINDER: { title: "Deuda por cobrar", icon: "request_quote", tone: "info", toast: "info" },
    RELEASE_NOTE: { title: "Novedades", icon: "campaign", tone: "info", toast: "info" },
};

export const NOTIFICATION_TYPES = Object.keys(NOTIFICATION_TYPE_META) as NotificationType[];

export const NOTIFICATIONS_PAGE_SIZE = 20;
export const TOAST_MESSAGE_LIMIT = 140;
export const NOTICE_SUMMARY_FROM = 4;

export function metaOf(type: string): NotificationMeta {
    return (
        (Object.hasOwn(NOTIFICATION_TYPE_META, type)
            ? (NOTIFICATION_TYPE_META as Record<string, NotificationMeta>)[type]
            : undefined) ?? {
            title: NOTIFICATION_TEXTS.title,
            icon: "notifications",
            tone: "neutral",
            toast: "info",
        }
    );
}

export interface NotificationTarget {
    path: string[];
    query?: Record<string, string>;
}

export function notificationTarget(notification: AppNotification): NotificationTarget | null {
    const { type, settlementId, householdDebtId, accountId, cutOffDate, recurringPaymentId, personalDebtId } =
        notification;
    if (type === "RELEASE_NOTE") {
        return { path: ["/novedades"] };
    }
    if (type.startsWith("SETTLEMENT_")) {
        return settlementId === null ? null : { path: ["/liquidaciones", settlementId] };
    }
    if (type.startsWith("HOUSEHOLD_DEBT_")) {
        return householdDebtId === null ? null : { path: ["/deudas", householdDebtId] };
    }
    if (type === "CARD_CUTOFF_REMINDER" && accountId !== null && cutOffDate !== null) {
        return { path: ["/cuentas", accountId], query: { corte: cutOffDate } };
    }
    switch (type) {
        case "CARD_PAYMENT_REMINDER":
        case "INSTALLMENT_CHARGE_REMINDER":
            return accountId === null ? null : { path: ["/cuentas", accountId] };
        case "RECURRING_PAYMENT_REMINDER":
            return recurringPaymentId === null ? null : { path: ["/pagos-recurrentes", recurringPaymentId] };
        case "DEBT_PAYMENT_REMINDER":
        case "DEBT_COLLECTION_REMINDER":
            if (personalDebtId !== null) {
                return { path: ["/contactos/deudas", personalDebtId] };
            }
            return householdDebtId === null ? null : { path: ["/deudas", householdDebtId] };
        default:
            return null;
    }
}

export function stampOf(createdAt: string, now: Date, timeZone: string | undefined): string {
    const day = formatDate(createdAt, { now, timeZone }, "short");
    return day === "Hoy" || day === "Ayer" ? `${day} ${formatTime(createdAt, { timeZone })}` : day;
}

export function canMarkNotifications(role: GlobalRole | null): boolean {
    return role !== null;
}

export function truncateForToast(message: string, limit = TOAST_MESSAGE_LIMIT): string {
    return message.length > limit ? `${message.slice(0, limit - 1).trimEnd()}…` : message;
}

export function groupNameOf(
    groupId: string | null,
    groups: readonly { id: string; name: string }[] | null,
): string | null {
    if (groupId === null || groups === null || groups.length < 2) {
        return null;
    }
    return groups.find((group) => group.id === groupId)?.name ?? null;
}
