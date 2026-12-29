import { MARIANA_ID } from "../balances/balances-fixtures";
import { ANA_ID, GROUP_ID, LUIS_ID } from "../groups/group-fixtures";
import type {
    DebtCollection,
    DebtCollectionPage,
    DebtExpense,
    DebtExpensePage,
    DebtRole,
    DebtStatus,
    DebtSummary,
    HouseholdDebt,
    HouseholdDebtPage,
} from "./household-debts-model";

export { MARIANA_ID };

export const EXPENSE_ID = "55555555-5555-4555-8555-555555555501";
export const MISSING_DEBT_ID = "44444444-4444-4444-8444-444444444499";

const STATUS_IDS = {
    ACTIVE: "44444444-4444-4444-8444-444444444401",
    DISPUTED: "44444444-4444-4444-8444-444444444402",
    SETTLED: "44444444-4444-4444-8444-444444444403",
    CANCELLED: "44444444-4444-4444-8444-444444444404",
} satisfies Record<DebtStatus, string>;

export const DEBT_ID = STATUS_IDS.ACTIVE;

export function debtId(status: DebtStatus): string {
    return STATUS_IDS[status];
}

export function debt(patch: Partial<HouseholdDebt> = {}): HouseholdDebt {
    const status = patch.status ?? "ACTIVE";
    return {
        id: STATUS_IDS[status],
        groupId: GROUP_ID,
        role: "creditor",
        status,
        concept: "Súper de la semana",
        notes: null,
        dueDate: null,
        amountInCents: 4000,
        collectedInCents: 0,
        remainingInCents: 4000,
        creditorUserId: ANA_ID,
        debtorUserId: MARIANA_ID,
        expenseId: EXPENSE_ID,
        dispute: null,
        createdAt: "2026-12-01T18:00:00.000Z",
        updatedAt: "2026-12-01T18:00:00.000Z",
        settledAt: null,
        cancelledAt: null,
        ...patch,
    };
}

export function debtIn(status: DebtStatus, patch: Partial<HouseholdDebt> = {}): HouseholdDebt {
    const base: Partial<HouseholdDebt> = {
        ACTIVE: {},
        DISPUTED: {
            dispute: { reason: "Monto duplicado", openedAt: "2026-12-03T18:00:00.000Z", resolution: "OPEN" as const },
        },
        SETTLED: {
            collectedInCents: 4000,
            remainingInCents: 0,
            settledAt: "2026-12-04T18:00:00.000Z",
        },
        CANCELLED: { cancelledAt: "2026-12-05T18:00:00.000Z" },
    }[status];
    return debt({ status, ...base, ...patch });
}

export function withCollected(source: HouseholdDebt, collectedInCents: number): HouseholdDebt {
    return { ...source, collectedInCents, remainingInCents: source.amountInCents - collectedInCents };
}

export function asRole(source: HouseholdDebt, role: DebtRole): HouseholdDebt {
    return { ...source, role };
}

export function oneOfEachDebt(): HouseholdDebt[] {
    return (["ACTIVE", "DISPUTED", "SETTLED", "CANCELLED"] as const).map((status) => debtIn(status));
}

export function debtPage(
    data: HouseholdDebt[],
    patch: Partial<Omit<HouseholdDebtPage, "data">> = {},
): HouseholdDebtPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function summary(patch: Partial<DebtSummary> = {}): DebtSummary {
    return {
        owedToMeInCents: 1000,
        iOweInCents: 5500,
        owedToMeCount: 1,
        iOweCount: 3,
        byPerson: [
            { userId: ANA_ID, owedToMeInCents: 0, iOweInCents: 4500, disputedInCents: 0 },
            { userId: LUIS_ID, owedToMeInCents: 1000, iOweInCents: 1000, disputedInCents: 0 },
        ],
        disputedInCents: 0,
        ...patch,
    };
}

export function emptySummary(): DebtSummary {
    return {
        owedToMeInCents: 0,
        iOweInCents: 0,
        owedToMeCount: 0,
        iOweCount: 0,
        byPerson: [],
        disputedInCents: 0,
    };
}

export function collection(patch: Partial<DebtCollection> = {}): DebtCollection {
    return {
        id: "66666666-6666-4666-8666-666666666601",
        debtId: DEBT_ID,
        amountInCents: 1000,
        remainingAfterInCents: 3000,
        collectedBy: ANA_ID,
        createdAt: "2026-12-02T18:30:00.000Z",
        ...patch,
    };
}

// Más recientes primero, como los entrega el servidor.
export function twoCollections(): DebtCollection[] {
    return [
        collection({
            id: "66666666-6666-4666-8666-666666666602",
            amountInCents: 1000,
            remainingAfterInCents: 2000,
            createdAt: "2026-12-03T18:30:00.000Z",
        }),
        collection(),
    ];
}

export function collectionPage(
    data: DebtCollection[],
    patch: Partial<Omit<DebtCollectionPage, "data">> = {},
): DebtCollectionPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

const EXPENSE_CATEGORY_NAMES = ["Alimentos", "Renta", "Servicios", "Transporte", "Entretenimiento", "Salud", "Otros"];

export function debtExpense(patch: Partial<DebtExpense> = {}): DebtExpense {
    const categoryId = patch.categoryId ?? "c0000000-0000-4000-8000-000000000001";
    return {
        id: EXPENSE_ID,
        folio: "GAS-000010",
        groupId: GROUP_ID,
        paidBy: ANA_ID,
        categoryId,
        categoryName: EXPENSE_CATEGORY_NAMES[Number(categoryId.slice(-1)) - 1] ?? "Unknown",
        shoppingListId: null,
        description: "Súper",
        notes: null,
        amountInCents: 10_000,
        date: "2026-12-12T18:00:00.000Z",
        createdAt: "2026-12-12T18:00:00.000Z",
        updatedAt: "2026-12-12T18:00:00.000Z",
        participations: [],
        debts: [],
        ...patch,
    };
}

export function debtExpensePage(
    data: DebtExpense[],
    patch: Partial<Omit<DebtExpensePage, "data">> = {},
): DebtExpensePage {
    const totalInCents = data.reduce((sum, item) => sum + item.amountInCents, 0);
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, totalInCents, ...patch };
}
