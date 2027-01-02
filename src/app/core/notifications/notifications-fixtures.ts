import { GROUP_ID, LUIS_ID } from "../groups/group-fixtures";
import type { AppNotification, NotificationPage, NotificationType } from "./notifications-model";

export const SETTLEMENT_ID = "66666666-6666-4666-8666-666666666601";
export const DEBT_ID = "44444444-4444-4444-8444-444444444401";
export const CARD_ID = "77777777-7777-4777-8777-777777777701";
export const RECURRING_ID = "88888888-8888-4888-8888-888888888801";
export const PERSONAL_DEBT_ID = "33333333-3333-4333-8333-333333333301";

const MESSAGES: Record<NotificationType, string> = {
    SETTLEMENT_CREATED: "Luis te creó una liquidación por $300.00.",
    SETTLEMENT_NOTIFIED: "Tienes una liquidación por $300.00 pendiente de pago.",
    SETTLEMENT_PAYMENT_DECLARED: "Luis declaró el pago de $300.00; revísalo.",
    SETTLEMENT_PAYMENT_REJECTED: "Tu pago de $300.00 fue rechazado.",
    SETTLEMENT_VERIFIED: "La liquidación de $300.00 quedó verificada.",
    SETTLEMENT_CANCELLED: "La liquidación de $300.00 fue anulada.",
    CARD_CUTOFF_REMINDER: "Tu tarjeta corta el 20 de diciembre.",
    HOUSEHOLD_DEBT_CREATED: "Luis registró una deuda a tu cargo por $40.00.",
    HOUSEHOLD_DEBT_COLLECTED: "Luis registró un cobro de $20.00.",
    HOUSEHOLD_DEBT_DISPUTED: "Luis disputó una deuda del hogar.",
    HOUSEHOLD_DEBT_DISPUTE_WITHDRAWN: "Luis retiró la disputa de una deuda.",
    HOUSEHOLD_DEBT_DISPUTE_RESOLVED: "Se resolvió la disputa de una deuda.",
    HOUSEHOLD_DEBT_CANCELLED: "Luis anuló una deuda del hogar.",
    HOUSEHOLD_DEBT_SETTLED: "Una deuda del hogar quedó saldada.",
    CARD_PAYMENT_REMINDER: "Tu tarjeta vence en 3 días.",
    INSTALLMENT_CHARGE_REMINDER: "Mañana se carga una mensualidad de $100.00.",
    RECURRING_PAYMENT_REMINDER: "Tu renta se cobra en 2 días.",
    DEBT_PAYMENT_REMINDER: "Tienes una deuda del hogar que vence mañana.",
    DEBT_COLLECTION_REMINDER: "Luis te debe $300.00 y vence mañana.",
    RELEASE_NOTE: "Hay novedades en la app. Toca para verlas.",
};

export const NOTIFICATION_TYPE_LIST = Object.keys(MESSAGES) as NotificationType[];

export function notification(type: NotificationType, patch: Partial<AppNotification> = {}): AppNotification {
    const settlement = type.startsWith("SETTLEMENT_");
    const debt = type.startsWith("HOUSEHOLD_DEBT_");
    const card = ["CARD_CUTOFF_REMINDER", "CARD_PAYMENT_REMINDER", "INSTALLMENT_CHARGE_REMINDER"].includes(type);
    const recurring = type === "RECURRING_PAYMENT_REMINDER";
    const release = type === "RELEASE_NOTE";
    const ownReminder = release || card || recurring || type === "DEBT_COLLECTION_REMINDER";
    const index = NOTIFICATION_TYPE_LIST.indexOf(type);
    return {
        id: `99999999-9999-4999-8999-9999999999${String(index).padStart(2, "0")}`,
        type,
        message: MESSAGES[type],
        settlementId: settlement ? SETTLEMENT_ID : null,
        groupId: ownReminder ? null : GROUP_ID,
        actorUserId: ownReminder || type === "DEBT_PAYMENT_REMINDER" ? null : LUIS_ID,
        accountId: card ? CARD_ID : null,
        cutOffDate: type === "CARD_CUTOFF_REMINDER" ? "2026-12-20" : null,
        dueDate: type.endsWith("_REMINDER") && type !== "CARD_CUTOFF_REMINDER" ? "2026-12-18" : null,
        householdDebtId: debt || type === "DEBT_PAYMENT_REMINDER" ? DEBT_ID : null,
        recurringPaymentId: recurring ? RECURRING_ID : null,
        personalDebtId: type === "DEBT_COLLECTION_REMINDER" ? PERSONAL_DEBT_ID : null,
        amountInCents: release ? null : 30_000,
        read: false,
        readAt: null,
        createdAt: "2026-12-15T20:20:00.000Z",
        ...patch,
    };
}

export function notificationPage(
    data: AppNotification[],
    patch: Partial<Omit<NotificationPage, "data">> = {},
): NotificationPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function manyNotifications(count: number): AppNotification[] {
    return Array.from({ length: count }, (_, index) =>
        notification("HOUSEHOLD_DEBT_CREATED", {
            id: `99999999-9999-4999-8999-${String(index + 100).padStart(12, "0")}`,
            message: `Aviso de deuda número ${String(index + 1)}.`,
            createdAt: new Date(Date.UTC(2026, 11, 15, 12, 0) - index * 60_000).toISOString(),
        }),
    );
}
