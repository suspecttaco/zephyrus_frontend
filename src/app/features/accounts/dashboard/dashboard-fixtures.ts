import { globalMovement } from "../movements/movement-fixtures";

export { globalMovement };
import type {
    DashboardCard,
    DashboardConceptTotals,
    DashboardHousehold,
    DashboardPerson,
    DashboardSummary,
    DashboardUpcomingItem,
} from "./dashboard-model";

export const NOMINA = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11";
export const EFECTIVO = "1c7a7e63-8eae-4b56-9c8c-3e2e6c4f9d22";
export const VISA = "2d8b8f74-9fbf-4c67-8d9d-4f3f7d50ae33";
export const ORO = "3e9c9085-a0c0-4d78-9eae-504f8e61bf44";
export const HOGAR = "4fad91a6-b1d1-4e89-8fbf-615a9f72c055";
export const PLAZO = "50bea2b7-c2e2-4f9a-90c0-726bab83d166";

export function concepts(
    patch: Partial<Record<DashboardConceptTotals["concept"], Partial<DashboardConceptTotals>>> = {},
) {
    const base = (concept: DashboardConceptTotals["concept"]): DashboardConceptTotals => ({
        concept,
        owedToMeInCents: 0,
        iOweInCents: 0,
        netInCents: 0,
        lineCount: 0,
        ...patch[concept],
    });
    return (["LOAN", "HOUSEHOLD_EXPENSE", "SETTLEMENT", "PERSONAL_DEBT"] as const).map(base);
}

export function card(patch: Partial<DashboardCard> = {}): DashboardCard {
    return {
        accountId: VISA,
        name: "Visa Clásica",
        cutOffDay: 15,
        nextCutOffDate: "2026-12-15",
        daysUntilCutOff: 3,
        paymentDueDays: 20,
        currentPaymentDueDate: "2026-12-20",
        nextPaymentDueDate: "2027-01-04",
        daysUntilPaymentDue: 8,
        creditLimitInCents: 1_000_000,
        usedCreditInCents: 250_000,
        availableCreditInCents: 750_000,
        installmentDebtInCents: 120_000,
        totalDebtInCents: 370_000,
        installmentsDueAtCutOffInCents: 10_000,
        dueThisMonthInCents: 250_000,
        owedToMeInCents: 0,
        ownShareInCents: 370_000,
        ...NO_STATEMENT,
        ...patch,
    };
}

export const NO_STATEMENT = {
    statementCutOffDate: null,
    statementDueDate: null,
    daysUntilStatementDue: null,
    statementBalanceInCents: null,
    statementPaidInCents: null,
    payableInCents: null,
    unbilledInCents: null,
} satisfies Partial<DashboardCard>;

// Sin cargos posteriores al corte: lo que se debe del estado es todo el saldo cargado.
export function payableCard(patch: Partial<DashboardCard> = {}): DashboardCard {
    return card({
        statementCutOffDate: "2026-12-10",
        statementDueDate: "2026-12-18",
        daysUntilStatementDue: 6,
        statementBalanceInCents: 250_000,
        statementPaidInCents: 0,
        payableInCents: 250_000,
        unbilledInCents: 0,
        ...patch,
    });
}

// Estado cerrado en cero con cargos del ciclo siguiente: hay deuda cargada pero nada que pagar del estado.
export function settledCard(patch: Partial<DashboardCard> = {}): DashboardCard {
    return card({
        accountId: ORO,
        name: "BBVA Azul",
        usedCreditInCents: 182_483,
        availableCreditInCents: 817_517,
        installmentDebtInCents: 0,
        totalDebtInCents: 182_483,
        dueThisMonthInCents: 182_483,
        ownShareInCents: 182_483,
        statementCutOffDate: "2026-12-06",
        statementDueDate: "2026-12-26",
        daysUntilStatementDue: 14,
        statementBalanceInCents: 0,
        statementPaidInCents: 0,
        payableInCents: 0,
        unbilledInCents: 182_483,
        ...patch,
    });
}

export function overdueCard(patch: Partial<DashboardCard> = {}): DashboardCard {
    return payableCard({
        accountId: PLAZO,
        name: "Liverpool",
        statementCutOffDate: "2026-11-10",
        statementDueDate: "2026-12-08",
        daysUntilStatementDue: -4,
        statementBalanceInCents: 90_000,
        payableInCents: 90_000,
        usedCreditInCents: 90_000,
        totalDebtInCents: 90_000,
        dueThisMonthInCents: 90_000,
        ...patch,
    });
}

export function household(patch: Partial<DashboardHousehold> = {}): DashboardHousehold {
    return {
        groupId: HOGAR,
        name: "Casa Roma",
        owedToMeInCents: 0,
        iOweInCents: 60_000,
        netInCents: -60_000,
        members: [{ userId: "u-beto", name: "Beto", netInCents: -60_000 }],
        byConcept: concepts({ HOUSEHOLD_EXPENSE: { iOweInCents: 60_000, netInCents: -60_000, lineCount: 3 } }),
        ...patch,
    };
}

export function person(patch: Partial<DashboardPerson> = {}): DashboardPerson {
    return {
        kind: "USER",
        id: "u-beto",
        name: "Beto",
        owedToMeInCents: 0,
        iOweInCents: 60_000,
        netInCents: -60_000,
        dueNowInCents: null,
        byConcept: concepts({ HOUSEHOLD_EXPENSE: { iOweInCents: 60_000, netInCents: -60_000, lineCount: 3 } }),
        ...patch,
    };
}

export function upcoming(patch: Partial<DashboardUpcomingItem> = {}): DashboardUpcomingItem {
    return {
        kind: "CARD_PAYMENT",
        sourceId: VISA,
        accountId: VISA,
        accountName: "Visa Clásica",
        description: "Visa Clásica",
        dueDate: "2026-12-20",
        daysUntilDue: 8,
        overdue: false,
        amountInCents: 250_000,
        installmentNumber: null,
        totalInstallments: null,
        ...patch,
    };
}

export function emptySummary(patch: Partial<DashboardSummary> = {}): DashboardSummary {
    return {
        generatedAt: "2026-12-12T18:05:00.000Z",
        today: "2026-12-12",
        month: "2026-12",
        accounts: {
            assetsInCents: 0,
            creditUsedInCents: 0,
            creditBalanceInFavorInCents: 0,
            creditLimitInCents: 0,
            availableCreditInCents: 0,
            creditUtilizationPercent: null,
            installmentDebtInCents: 0,
            netWorthInCents: 0,
            byType: [],
            items: [],
        },
        owes: {
            month: { month: "2026-12", cardsInCents: 0, householdsInCents: 0, totalInCents: 0 },
            cards: [],
            households: [],
            householdsTruncated: false,
            persons: [],
        },
        owed: {
            totalInCents: 0,
            householdsInCents: 0,
            personalDebtsInCents: 0,
            households: [],
            householdsTruncated: false,
            persons: [],
        },
        netInCents: 0,
        upcoming: { windowDays: 30, items: [], truncated: false },
        recentMovements: [],
        monthMovements: {
            incomeInCents: 0,
            expenseInCents: 0,
            transferInCents: 0,
            netInCents: 0,
            incomeCount: 0,
            expenseCount: 0,
            transferCount: 0,
        },
        reconciled: true,
        ...patch,
    };
}

export function fullSummary(patch: Partial<DashboardSummary> = {}): DashboardSummary {
    return emptySummary({
        accounts: {
            assetsInCents: 2_000_000,
            creditUsedInCents: 250_000,
            creditBalanceInFavorInCents: 0,
            creditLimitInCents: 1_000_000,
            availableCreditInCents: 750_000,
            creditUtilizationPercent: 25,
            installmentDebtInCents: 120_000,
            netWorthInCents: 1_630_000,
            byType: [
                { type: "DEBIT", count: 1, balanceInCents: 1_845_000 },
                { type: "CASH", count: 1, balanceInCents: 155_000 },
                { type: "CREDIT", count: 1, balanceInCents: 250_000 },
            ],
            items: [
                {
                    id: NOMINA,
                    name: "Nómina BBVA",
                    type: "DEBIT",
                    balanceInCents: 1_845_000,
                    creditLimitInCents: null,
                    usedCreditInCents: null,
                    availableCreditInCents: null,
                    owedToMeInCents: 0,
                    ownShareInCents: null,
                },
                {
                    id: EFECTIVO,
                    name: "Efectivo",
                    type: "CASH",
                    balanceInCents: 155_000,
                    creditLimitInCents: null,
                    usedCreditInCents: null,
                    availableCreditInCents: null,
                    owedToMeInCents: 0,
                    ownShareInCents: null,
                },
                {
                    id: VISA,
                    name: "Visa Clásica",
                    type: "CREDIT",
                    balanceInCents: 250_000,
                    creditLimitInCents: 1_000_000,
                    usedCreditInCents: 250_000,
                    availableCreditInCents: 750_000,
                    owedToMeInCents: 0,
                    ownShareInCents: 370_000,
                },
            ],
        },
        owes: {
            month: { month: "2026-12", cardsInCents: 250_000, householdsInCents: 60_000, totalInCents: 310_000 },
            cards: [card()],
            households: [household()],
            householdsTruncated: false,
            persons: [person()],
        },
        owed: {
            totalInCents: 90_000,
            householdsInCents: 60_000,
            personalDebtsInCents: 30_000,
            households: [
                household({
                    name: "Depa Condesa",
                    iOweInCents: 0,
                    owedToMeInCents: 60_000,
                    netInCents: 60_000,
                    members: [{ userId: "u-carla", name: "Carla", netInCents: 60_000 }],
                    byConcept: concepts({ LOAN: { owedToMeInCents: 60_000, netInCents: 60_000, lineCount: 1 } }),
                }),
            ],
            householdsTruncated: false,
            persons: [
                person({
                    kind: "CONTACT",
                    id: "c-luis",
                    name: "Luis",
                    iOweInCents: 0,
                    owedToMeInCents: 30_000,
                    netInCents: 30_000,
                    dueNowInCents: 30_000,
                    byConcept: concepts({
                        PERSONAL_DEBT: { owedToMeInCents: 30_000, netInCents: 30_000, lineCount: 1 },
                    }),
                }),
            ],
        },
        netInCents: -220_000,
        upcoming: {
            windowDays: 30,
            truncated: false,
            items: [
                upcoming({ daysUntilDue: 2, dueDate: "2026-12-14" }),
                upcoming({
                    kind: "INSTALLMENT",
                    sourceId: PLAZO,
                    description: "Televisión",
                    dueDate: "2026-12-15",
                    daysUntilDue: 3,
                    amountInCents: 10_000,
                    installmentNumber: 3,
                    totalInstallments: 12,
                }),
            ],
        },
        recentMovements: [
            globalMovement({ id: "m1" }),
            globalMovement({ id: "m2", type: "INCOME", description: "Quincena" }),
        ],
        monthMovements: {
            incomeInCents: 500_000,
            expenseInCents: 125_000,
            transferInCents: 1_000,
            netInCents: 375_000,
            incomeCount: 1,
            expenseCount: 2,
            transferCount: 1,
        },
        ...patch,
    });
}
