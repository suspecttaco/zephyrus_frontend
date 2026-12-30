import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "../groups/group-fixtures";
import type {
    DebtPayment,
    DirectBalance,
    HouseholdSummary,
    MyShare,
    MyShareLine,
    MyShareLinePage,
    NetBalance,
} from "./balances-model";

export const MARIANA_ID = "ffffffff-ffff-4fff-8fff-ffffffff7a8b";
export const ALIMENTOS_CATEGORY_ID = "c0000000-0000-4000-8000-000000000001";
export const RENT_EXPENSE_ID = "22222222-2222-4222-8222-222222222222";
export const CINEMA_EXPENSE_ID = "33333333-3333-4333-8333-333333333333";

export function netRows(): NetBalance[] {
    return [
        { userId: ANA_ID, netInCents: 8000 },
        { userId: REA_ID, netInCents: 0 },
        { userId: LUIS_ID, netInCents: -2500 },
        { userId: MARIANA_ID, netInCents: -5500 },
    ];
}

export function planPayments(): DebtPayment[] {
    return [
        { debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 5500 },
        { debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 2500 },
    ];
}

export function directBalances(): DirectBalance[] {
    return [
        { debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 4000 },
        { debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 4000 },
        { debtorId: MARIANA_ID, creditorId: LUIS_ID, amountInCents: 1500 },
    ];
}

export function triangleNets(): NetBalance[] {
    return [
        { userId: ANA_ID, netInCents: 999 },
        { userId: LUIS_ID, netInCents: 0 },
        { userId: MARIANA_ID, netInCents: -999 },
    ];
}

export function trianglePlan(): DebtPayment[] {
    return [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 999 }];
}

export function triangleDirect(): DirectBalance[] {
    return [
        { debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 999 },
        { debtorId: MARIANA_ID, creditorId: LUIS_ID, amountInCents: 999 },
    ];
}

export function summaryFor(patch: Partial<HouseholdSummary> = {}): HouseholdSummary {
    return {
        groupId: GROUP_ID,
        expenses: {
            count: 2,
            totalInCents: 15_000,
            byCategory: [
                { categoryId: ALIMENTOS_CATEGORY_ID, categoryName: "Alimentos", count: 2, totalInCents: 15_000 },
            ],
            byPayer: [
                { userId: ANA_ID, count: 1, totalInCents: 12_000 },
                { userId: LUIS_ID, count: 1, totalInCents: 3000 },
            ],
        },
        settlements: {
            pendingCount: 2,
            pendingInCents: 4000,
            byStatus: [
                { status: "CALCULATED_PENDING", count: 2, totalInCents: 4000 },
                { status: "NOTIFIED", count: 0, totalInCents: 0 },
                { status: "PAID_UNDER_REVIEW", count: 0, totalInCents: 0 },
                { status: "VERIFIED_SETTLED", count: 0, totalInCents: 0 },
                { status: "CANCELLED", count: 0, totalInCents: 0 },
            ],
        },
        consistency: { mode: "eventual", stale: false },
        ...patch,
    };
}

export function emptySummary(): HouseholdSummary {
    return summaryFor({
        expenses: { count: 0, totalInCents: 0, byCategory: [], byPayer: [] },
        settlements: {
            pendingCount: 0,
            pendingInCents: 0,
            byStatus: [
                { status: "CALCULATED_PENDING", count: 0, totalInCents: 0 },
                { status: "NOTIFIED", count: 0, totalInCents: 0 },
                { status: "PAID_UNDER_REVIEW", count: 0, totalInCents: 0 },
                { status: "VERIFIED_SETTLED", count: 0, totalInCents: 0 },
                { status: "CANCELLED", count: 0, totalInCents: 0 },
            ],
        },
    });
}

function originRows(rows: Partial<Record<string, [owedToMe: number, iOwe: number, lineCount: number]>>) {
    return (["EXPENSE", "SHOPPING_LIST", "UTILITY", "HOUSEHOLD_DEBT", "LOAN", "PAYMENT"] as const).map((origin) => {
        const [owedToMeInCents, iOweInCents, lineCount] = rows[origin] ?? [0, 0, 0];
        return { origin, owedToMeInCents, iOweInCents, netInCents: owedToMeInCents - iOweInCents, lineCount };
    });
}

const GENERATED_AT = "2026-12-15T18:00:00.000Z";

export function anaShare(): MyShare {
    return {
        groupId: GROUP_ID,
        userId: ANA_ID,
        netInCents: 8000,
        iOweInCents: 0,
        owedToMeInCents: 8000,
        counterparties: [
            { userId: LUIS_ID, netInCents: 4000 },
            { userId: MARIANA_ID, netInCents: 4000 },
        ],
        byOrigin: originRows({ EXPENSE: [8000, 0, 2] }),
        pendingPayments: [
            { debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 5500, role: "creditor" },
            { debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 2500, role: "creditor" },
        ],
        reconciled: true,
        generatedAt: GENERATED_AT,
    };
}

export function luisShare(): MyShare {
    return {
        groupId: GROUP_ID,
        userId: LUIS_ID,
        netInCents: -2500,
        iOweInCents: 4000,
        owedToMeInCents: 1500,
        counterparties: [
            { userId: ANA_ID, netInCents: -4000 },
            { userId: MARIANA_ID, netInCents: 1500 },
        ],
        byOrigin: originRows({ EXPENSE: [1500, 4000, 3] }),
        pendingPayments: [{ debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 2500, role: "debtor" }],
        reconciled: true,
        generatedAt: GENERATED_AT,
    };
}

export function marianaShare(): MyShare {
    return {
        groupId: GROUP_ID,
        userId: MARIANA_ID,
        netInCents: -5500,
        iOweInCents: 5500,
        owedToMeInCents: 0,
        counterparties: [
            { userId: ANA_ID, netInCents: -4000 },
            { userId: LUIS_ID, netInCents: -1500 },
        ],
        byOrigin: originRows({ EXPENSE: [0, 5500, 2] }),
        pendingPayments: [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 5500, role: "debtor" }],
        reconciled: true,
        generatedAt: GENERATED_AT,
    };
}

export function reaShare(): MyShare {
    return {
        groupId: GROUP_ID,
        userId: REA_ID,
        netInCents: 0,
        iOweInCents: 0,
        owedToMeInCents: 0,
        counterparties: [],
        byOrigin: originRows({}),
        pendingPayments: [],
        reconciled: true,
        generatedAt: GENERATED_AT,
    };
}

export function line(patch: Partial<MyShareLine> = {}): MyShareLine {
    return {
        type: "expense",
        origin: "EXPENSE",
        refId: RENT_EXPENSE_ID,
        counterpartyUserId: ANA_ID,
        direction: "i_owe",
        amountInCents: 4000,
        description: "Renta",
        date: "2026-12-12T18:00:00.000Z",
        status: null,
        categoryId: ALIMENTOS_CATEGORY_ID,
        shoppingListId: null,
        shoppingListName: null,
        ...patch,
    };
}

export function marianaLines(): MyShareLine[] {
    return [
        line(),
        line({
            refId: CINEMA_EXPENSE_ID,
            counterpartyUserId: LUIS_ID,
            amountInCents: 1500,
            description: "Cine",
            date: "2026-12-11T18:00:00.000Z",
        }),
    ];
}

export function settlementLine(patch: Partial<MyShareLine> = {}): MyShareLine {
    return line({
        type: "settlement",
        origin: "PAYMENT",
        refId: "44444444-4444-4444-8444-444444444444",
        counterpartyUserId: LUIS_ID,
        direction: "i_owe",
        amountInCents: 4000,
        description: "",
        categoryId: null,
        ...patch,
    });
}

export function linePage(data: MyShareLine[], patch: Partial<Omit<MyShareLinePage, "data">> = {}): MyShareLinePage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}
