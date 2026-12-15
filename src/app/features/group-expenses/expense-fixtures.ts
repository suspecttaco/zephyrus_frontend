import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import type { Category, Expense, Participation } from "./expense-model";

export const CATEGORY_NAMES = [
    "Alimentos",
    "Renta",
    "Servicios",
    "Transporte",
    "Entretenimiento",
    "Salud",
    "Otros",
] as const;

export const categoryId = (index: number) => `c0000000-0000-4000-8000-00000000000${String(index)}`;

export const ALIMENTOS_ID = categoryId(1);
export const RENTA_ID = categoryId(2);
export const SERVICIOS_ID = categoryId(3);

export function categories(): Category[] {
    return CATEGORY_NAMES.map((name, index) => ({
        id: categoryId(index + 1),
        name,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
    }));
}

export function categoryPage() {
    const data = categories();
    return { data, page: 1, limit: 100, total: data.length, totalPages: 1 };
}

export function participation(expenseId: string, userId: string, amountInCents: number): Participation {
    return {
        id: `${expenseId.slice(0, 24)}${userId.slice(-12)}`,
        expenseId,
        userId,
        amountInCents,
        createdAt: "2026-12-12T12:00:00.000Z",
    };
}

export function expense(patch: Partial<Expense> & { shares?: [string, number][] } = {}): Expense {
    const { shares, ...rest } = patch;
    const id = rest.id ?? "11111111-1111-4111-8111-111111111111";
    const total = rest.amountInCents ?? 186_000;
    const parts = shares ?? [
        [ANA_ID, 46_500],
        [LUIS_ID, 46_500],
        [REA_ID, 93_000],
    ];
    return {
        id,
        folio: "GAS-000001",
        groupId: GROUP_ID,
        paidBy: LUIS_ID,
        categoryId: ALIMENTOS_ID,
        shoppingListId: null,
        description: "Despensa",
        notes: null,
        amountInCents: total,
        date: "2026-12-12T18:00:00.000Z",
        createdAt: "2026-12-12T18:00:00.000Z",
        updatedAt: "2026-12-12T18:00:00.000Z",
        participations: parts.map(([userId, cents]) => participation(id, userId, cents)),
        debts: [],
        ...rest,
    };
}

export const RENT_ID = "22222222-2222-4222-8222-222222222222";
export const CENT_ID = "33333333-3333-4333-8333-333333333333";
export const OUTSIDE_ID = "44444444-4444-4444-8444-444444444444";

export function probeExpenses(): Expense[] {
    return [
        expense({
            id: RENT_ID,
            folio: "GAS-000002",
            description: "Renta de diciembre",
            categoryId: RENTA_ID,
            paidBy: ANA_ID,
            amountInCents: 1_200_000,
            date: "2026-12-14T18:00:00.000Z",
            shares: [
                [ANA_ID, 400_000],
                [LUIS_ID, 400_000],
                [REA_ID, 400_000],
            ],
        }),
        expense(),
        expense({
            id: OUTSIDE_ID,
            folio: "GAS-000003",
            description: "Regalo de Luis y Rea",
            categoryId: categoryId(5),
            paidBy: LUIS_ID,
            amountInCents: 50_000,
            date: "2026-12-10T18:00:00.000Z",
            shares: [
                [LUIS_ID, 25_000],
                [REA_ID, 25_000],
            ],
        }),
    ];
}

export function expensePage(data: Expense[], patch: Partial<{ page: number; total: number; totalPages: number }> = {}) {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function distributionReport(
    totalInCents: number,
    byCategory: { id: string; name: string; total: number }[] = [],
) {
    return {
        data: {
            groupId: GROUP_ID,
            period: { from: "2026-12-01T06:00:00.000Z", to: "2027-01-01T06:00:00.000Z" },
            household: {
                expenseCount: byCategory.length,
                totalInCents,
                byCategory: byCategory.map((entry) => ({
                    categoryId: entry.id,
                    categoryName: entry.name,
                    count: 1,
                    totalInCents: entry.total,
                    percent: 100,
                })),
                byPerson: [],
            },
            personal: { totalInCents: 0, byAccount: [] },
        },
    };
}
