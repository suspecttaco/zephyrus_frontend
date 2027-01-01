import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import type {
    BudgetReport,
    BudgetRow,
    Expense,
    ExpensePage,
    InvestmentPage,
    ShoppingListPage,
} from "./household-dashboard-model";

export const PEOPLE_NAMES: Readonly<Record<string, string>> = {
    a: "Ana Gómez",
    b: "Luis Pérez",
    c: "Rea Díaz",
    [ANA_ID]: "Ana Gómez",
    [LUIS_ID]: "Luis Pérez",
    [REA_ID]: "Rea Díaz",
};

export interface ExpensePatch {
    id?: string;
    paidBy?: string;
    amountInCents?: number;
    description?: string;
    date?: string;
    shares?: [string, number][];
}

export function apiExpense(patch: ExpensePatch = {}): Expense {
    const id = patch.id ?? "e0000000-0000-4000-8000-000000000001";
    const amountInCents = patch.amountInCents ?? 100000;
    const stamp = patch.date ?? "2026-12-24T18:00:00.000Z";
    return {
        id,
        folio: "GAS-000001",
        groupId: GROUP_ID,
        paidBy: patch.paidBy ?? ANA_ID,
        categoryId: "c0000000-0000-4000-8000-000000000001",
        categoryName: "Despensa",
        shoppingListId: null,
        description: patch.description ?? "Supermercado",
        notes: null,
        amountInCents,
        date: stamp,
        createdAt: stamp,
        updatedAt: stamp,
        participations: (patch.shares ?? [[ANA_ID, amountInCents]]).map(([userId, cents], index) => ({
            id: `p-${String(index)}`,
            expenseId: id,
            userId,
            amountInCents: cents,
            createdAt: stamp,
        })),
        debts: [],
    };
}

export function expensesPage(data: Expense[], total = data.length): ExpensePage {
    return {
        data,
        page: 1,
        limit: 5,
        total,
        totalPages: 1,
        totalInCents: data.reduce((sum, item) => sum + item.amountInCents, 0),
    };
}

export function budgetRow(patch: Partial<BudgetRow>): BudgetRow {
    return {
        budgetId: "b0000000-0000-4000-8000-000000000001",
        categoryId: "c0000000-0000-4000-8000-000000000001",
        categoryName: "Despensa y hogar",
        periodStart: "2026-12-01T06:00:00.000Z",
        periodEnd: "2027-01-01T06:00:00.000Z",
        limitInCents: 100000,
        consumedInCents: 50000,
        remainingInCents: 50000,
        deviationInCents: -50000,
        usedPercent: 50,
        exceeded: false,
        ...patch,
    };
}

export function budgetReport(
    rows: BudgetRow[],
    totals: { limit: number; consumed: number; percent: number | null },
): BudgetReport {
    return {
        groupId: GROUP_ID,
        period: { from: "2026-12-01T06:00:00.000Z", to: "2027-01-01T06:00:00.000Z" },
        rows,
        unbudgeted: [],
        totals: {
            limitInCents: totals.limit,
            consumedInCents: totals.consumed,
            deviationInCents: totals.consumed - totals.limit,
            usedPercent: totals.percent,
        },
    };
}

export function listsPage(lists: [itemCount: number, purchasedCount: number][]): ShoppingListPage {
    const stamp = "2026-12-20T18:00:00.000Z";
    return {
        data: lists.map(([itemCount, purchasedCount], index) => ({
            id: `l-${String(index)}`,
            groupId: GROUP_ID,
            name: `Lista ${String(index)}`,
            status: "OPEN",
            createdBy: ANA_ID,
            itemCount,
            purchasedCount,
            spentInCents: 0,
            createdAt: stamp,
            updatedAt: stamp,
        })),
        page: 1,
        limit: 100,
        total: lists.length,
        totalPages: 1,
    };
}

export interface InvestmentPatch {
    name?: string;
    expectedReturn?: number | null;
    investedInCents?: number;
    totalReturnInCents?: number;
}

export function investmentsPage(items: InvestmentPatch[]): InvestmentPage {
    const stamp = "2026-12-20T18:00:00.000Z";
    return {
        data: items.map((item, index) => ({
            id: `i-${String(index)}`,
            groupId: GROUP_ID,
            name: item.name ?? "Fondo familiar",
            expectedReturn: item.expectedReturn ?? null,
            status: "ACTIVE",
            investedInCents: item.investedInCents ?? 0,
            totalReturnInCents: item.totalReturnInCents ?? 0,
            date: stamp,
            createdBy: ANA_ID,
            createdAt: stamp,
            updatedAt: stamp,
        })),
        page: 1,
        limit: 100,
        total: items.length,
        totalPages: 1,
    };
}
