import type { GlobalMovement, GlobalMovementPage, Movement, MovementPage, MovementTotals } from "./movement-model";

export const MOVEMENT_ID = "5c1d4f0a-1111-4b7b-9a63-0d3a5b9c7e01";
export const OTHER_ID = "9f2e7c3b-2222-4d1a-8c55-6a4b0e1f8d02";

export function movement(patch: Partial<Movement> = {}): Movement {
    return {
        id: MOVEMENT_ID,
        accountId: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
        destinationAccountId: null,
        type: "EXPENSE",
        amountInCents: 125_000,
        category: null,
        description: "Supermercado",
        date: "2026-12-06T15:00:00.000Z",
        createdAt: "2026-12-06T15:00:00.000Z",
        receivable: [],
        reimbursement: null,
        cashLoan: null,
        postedDate: null,
        recurringPaymentId: null,
        occurrenceDate: null,
        ...patch,
    };
}

export function movementPage(data: Movement[], patch: Partial<MovementPage> = {}): MovementPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: data.length > 0 ? 1 : 0, ...patch };
}

export function globalMovement(patch: Partial<GlobalMovement> = {}): GlobalMovement {
    return { ...movement(), accountName: "Nómina BBVA", destinationAccountName: null, ...patch };
}

export function totals(patch: Partial<MovementTotals> = {}): MovementTotals {
    return {
        incomeInCents: 500_000,
        expenseInCents: 125_000,
        transferInCents: 1_000,
        netInCents: 375_000,
        incomeCount: 1,
        expenseCount: 2,
        transferCount: 1,
        ...patch,
    };
}

export function globalPage(data: GlobalMovement[], patch: Partial<GlobalMovementPage> = {}): GlobalMovementPage {
    return {
        data,
        page: 1,
        limit: 20,
        total: data.length,
        totalPages: data.length > 0 ? 1 : 0,
        totals: totals(),
        ...patch,
    };
}
