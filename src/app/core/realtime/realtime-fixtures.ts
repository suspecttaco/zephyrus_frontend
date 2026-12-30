import { ANA_ID, GROUP_ID, LUIS_ID } from "../groups/group-fixtures";
import type { RealtimeMessage } from "./realtime-model";

export const EVENT_ID = "ffffffff-ffff-4fff-8fff-fffffffff001";
export const EXPENSE_ID = "55555555-5555-4555-8555-555555555501";
export const CATEGORY_ID = "c0000000-0000-4000-8000-000000000001";
export const BUDGET_ID = "b0000000-0000-4000-8000-000000000001";
export const PURCHASE_ID = "99999999-9999-4999-8999-999999999901";
export const ACCOUNT_ID = "88888888-8888-4888-8888-888888888801";

export const READY_FRAME = JSON.stringify({
    type: "connection.ready",
    data: { userId: ANA_ID, heartbeatIntervalMs: 30_000 },
});

// Formas tomadas del servidor real (sondeo del 15 dic): expense.created y balance.changed comparten `id`.
export const REAL_MESSAGES = {
    expenseCreated: {
        id: EVENT_ID,
        type: "expense.created",
        occurredAt: "2026-12-15T18:00:00.000Z",
        groupId: GROUP_ID,
        data: {
            expenseId: EXPENSE_ID,
            categoryId: CATEGORY_ID,
            amountInCents: 10_000,
            paidBy: LUIS_ID,
            participantCount: 3,
        },
    },
    balanceChanged: {
        id: EVENT_ID,
        type: "balance.changed",
        occurredAt: "2026-12-15T18:00:00.000Z",
        groupId: GROUP_ID,
        data: { cause: "expense.created" },
    },
    budgetExceeded: {
        id: `${EVENT_ID}:${BUDGET_ID}`,
        type: "budget.exceeded",
        occurredAt: "2026-12-15T18:00:00.000Z",
        groupId: GROUP_ID,
        data: {
            budgetId: BUDGET_ID,
            categoryId: CATEGORY_ID,
            categoryName: "Alimentos",
            limitAmountInCents: 50_000,
            spentAmountInCents: 61_000,
        },
    },
    installmentCreated: installment("installment.created", 0, 6, "a1"),
    installmentPaid: installment("installment.paid", 3, 6, "a2"),
    installmentAdvanced: installment("installment.advanced", 5, 6, "a3"),
    installmentCancelled: installment("installment.cancelled", 2, 6, "a4"),
    installmentCharged: installment("installment.charged", 4, 6, "a5"),
    installmentRescheduled: installment("installment.rescheduled", 2, 6, "a6"),
    installmentUpdated: installment("installment.updated", 2, 12, "a7"),
} satisfies Record<string, RealtimeMessage>;

function installment(
    type:
        | "installment.created"
        | "installment.paid"
        | "installment.advanced"
        | "installment.cancelled"
        | "installment.charged"
        | "installment.rescheduled"
        | "installment.updated",
    paid: number,
    total: number,
    suffix: string,
) {
    return {
        id: `${EVENT_ID.slice(0, -2)}${suffix}`,
        type,
        occurredAt: "2026-12-15T18:00:00.000Z",
        groupId: null,
        data: { purchaseId: PURCHASE_ID, accountId: ACCOUNT_ID, paidInstallments: paid, totalInstallments: total },
    } as const;
}

export function frame(message: object): string {
    return JSON.stringify(message);
}

export function withId<T extends RealtimeMessage>(message: T, id: string): T {
    return { ...message, id };
}
