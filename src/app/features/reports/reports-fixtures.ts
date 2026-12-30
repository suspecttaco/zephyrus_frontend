import { ANA_ID, GROUP_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import type {
    AnalyticsReport,
    BalanceReport,
    Budget,
    BudgetPage,
    BudgetReport,
    BudgetReportRow,
    DistributionReport,
    PersonalBalanceReport,
    PersonalDistributionReport,
    MonthlyReport,
} from "./reports-model";

export const ALIMENTOS_ID = "c0000000-0000-4000-8000-000000000001";
export const RENTA_ID = "c0000000-0000-4000-8000-000000000002";
export const SERVICIOS_ID = "c0000000-0000-4000-8000-000000000003";
export const BUDGET_ID = "b0000000-0000-4000-8000-000000000001";

export const DEC_FROM = "2026-12-01T06:00:00.000Z";
export const DEC_TO = "2027-01-01T06:00:00.000Z";

export function budgetRow(patch: Partial<BudgetReportRow> = {}): BudgetReportRow {
    return {
        budgetId: BUDGET_ID,
        categoryId: ALIMENTOS_ID,
        categoryName: "Alimentos",
        periodStart: DEC_FROM,
        periodEnd: DEC_TO,
        limitInCents: 400_000,
        consumedInCents: 352_000,
        remainingInCents: 48_000,
        deviationInCents: -48_000,
        usedPercent: 88,
        exceeded: false,
        ...patch,
    };
}

export function budgetReport(rows: BudgetReportRow[] = [budgetRow()], patch: Partial<BudgetReport> = {}): BudgetReport {
    return {
        groupId: GROUP_ID,
        period: { from: DEC_FROM, to: DEC_TO },
        rows,
        unbudgeted: [],
        totals: {
            limitInCents: rows.reduce((sum, row) => sum + row.limitInCents, 0),
            consumedInCents: rows.reduce((sum, row) => sum + row.consumedInCents, 0),
            deviationInCents: 0,
            usedPercent: rows.length === 0 ? null : 88,
        },
        ...patch,
    };
}

export const threeBudgets = (): BudgetReportRow[] => [
    budgetRow({
        budgetId: "b0000000-0000-4000-8000-000000000011",
        categoryName: "Renta",
        categoryId: RENTA_ID,
        limitInCents: 1_000_000,
        consumedInCents: 450_000,
        remainingInCents: 550_000,
        deviationInCents: -550_000,
        usedPercent: 45,
    }),
    budgetRow(),
    budgetRow({
        budgetId: "b0000000-0000-4000-8000-000000000012",
        categoryName: "Servicios",
        categoryId: SERVICIOS_ID,
        limitInCents: 220_000,
        consumedInCents: 245_000,
        remainingInCents: -25_000,
        deviationInCents: 25_000,
        usedPercent: 111.36,
        exceeded: true,
    }),
];

export function budget(patch: Partial<Budget> = {}): Budget {
    return {
        id: BUDGET_ID,
        groupId: GROUP_ID,
        categoryId: ALIMENTOS_ID,
        limitAmountInCents: 400_000,
        periodStart: DEC_FROM,
        periodEnd: DEC_TO,
        createdBy: ANA_ID,
        createdAt: "2026-11-30T12:00:00.000Z",
        ...patch,
    };
}

export function budgetPage(data: Budget[] = [budget()], patch: Partial<Omit<BudgetPage, "data">> = {}): BudgetPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function balanceReport(
    patch: { household?: Partial<BalanceReport["household"]>; personal?: Partial<BalanceReport["personal"]> } = {},
): BalanceReport {
    return {
        groupId: GROUP_ID,
        asOf: "2026-12-15T18:00:00.000Z",
        period: { from: DEC_FROM, to: DEC_TO, expenseCount: 4, expensesInCents: 597_000 },
        household: {
            members: [
                { userId: ANA_ID, netInCents: 12_300 },
                { userId: LUIS_ID, netInCents: -12_300 },
            ],
            totalOwedInCents: 12_300,
            openDebtsInCents: 5_000,
            disputedDebtsInCents: 0,
            ...patch.household,
        },
        personal: {
            accounts: [
                {
                    id: "a0000000-0000-4000-8000-000000000001",
                    name: "Nómina",
                    type: "DEBIT",
                    balanceInCents: 2_500_000,
                    creditLimitInCents: null,
                    installmentReservedInCents: 0,
                    usedCreditInCents: null,
                    balanceInFavorInCents: null,
                    availableCreditInCents: null,
                },
                {
                    id: "a0000000-0000-4000-8000-000000000002",
                    name: "Tarjeta azul",
                    type: "CREDIT",
                    balanceInCents: -245_000,
                    creditLimitInCents: 1_000_000,
                    installmentReservedInCents: 0,
                    usedCreditInCents: 245_000,
                    balanceInFavorInCents: 0,
                    availableCreditInCents: 755_000,
                },
                {
                    id: "a0000000-0000-4000-8000-000000000003",
                    name: "Cartera",
                    type: "CASH",
                    balanceInCents: 30_000,
                    creditLimitInCents: null,
                    installmentReservedInCents: 0,
                    usedCreditInCents: null,
                    balanceInFavorInCents: null,
                    availableCreditInCents: null,
                },
            ],
            assetsInCents: 2_530_000,
            creditUsedInCents: 245_000,
            creditBalanceInFavorInCents: 0,
            creditLimitInCents: 1_000_000,
            availableCreditInCents: 755_000,
            creditUtilizationPercent: 24.5,
            installmentDebtInCents: 120_000,
            netWorthInCents: 2_165_000,
            receivableInCents: 80_000,
            receivableDueNowInCents: 30_000,
            cashLoanReceivableInCents: 10_000,
            ...patch.personal,
        },
    };
}

export const emptyPersonal = (): BalanceReport["personal"] => ({
    accounts: [],
    assetsInCents: 0,
    creditUsedInCents: 0,
    creditBalanceInFavorInCents: 0,
    creditLimitInCents: 0,
    availableCreditInCents: 0,
    creditUtilizationPercent: null,
    installmentDebtInCents: 0,
    netWorthInCents: 0,
    receivableInCents: 0,
    receivableDueNowInCents: 0,
    cashLoanReceivableInCents: 0,
});

export function personalBalanceReport(patch: Partial<PersonalBalanceReport["personal"]> = {}): PersonalBalanceReport {
    const base = balanceReport({ personal: patch });
    return { asOf: base.asOf, personal: base.personal };
}

export function personalDistributionReport(
    patch: Partial<PersonalDistributionReport["personal"]> = {},
): PersonalDistributionReport {
    const base = distributionReport({ personal: patch });
    return { period: base.period, personal: base.personal };
}

export function distributionReport(
    patch: {
        household?: Partial<DistributionReport["household"]>;
        personal?: Partial<DistributionReport["personal"]>;
    } = {},
): DistributionReport {
    return {
        groupId: GROUP_ID,
        period: { from: DEC_FROM, to: DEC_TO },
        household: {
            expenseCount: 4,
            totalInCents: 597_000,
            byCategory: [
                {
                    categoryId: ALIMENTOS_ID,
                    categoryName: "Alimentos",
                    count: 3,
                    totalInCents: 352_000,
                    percent: 77.88,
                },
                {
                    categoryId: SERVICIOS_ID,
                    categoryName: "Servicios",
                    count: 1,
                    totalInCents: 100_000,
                    percent: 22.12,
                },
            ],
            byPerson: [
                { userId: ANA_ID, paidInCents: 452_000, owedInCents: 300_000 },
                { userId: LUIS_ID, paidInCents: 0, owedInCents: 152_000 },
            ],
            ...patch.household,
        },
        personal: {
            totalInCents: 200_000,
            byAccount: [
                {
                    accountId: "a0000000-0000-4000-8000-000000000001",
                    name: "Nómina",
                    totalInCents: 200_000,
                    percent: 100,
                },
            ],
            byCategory: [{ category: "GROCERIES", categoryName: "Supermercado", totalInCents: 200_000, percent: 100 }],
            ...patch.personal,
        },
    };
}

export function analyticsReport(patch: Partial<AnalyticsReport> = {}): AnalyticsReport {
    const month = (m: string, total: number, complete = true, change: number | null = null) => ({
        month: m,
        from: `${m}-01T06:00:00.000Z`,
        to: `${m}-28T06:00:00.000Z`,
        complete,
        expenseCount: total === 0 ? 0 : 2,
        totalInCents: total,
        averageExpenseInCents: total === 0 ? 0 : total / 2,
        changePercent: change,
    });
    return {
        groupId: GROUP_ID,
        asOf: "2026-12-15T18:00:00.000Z",
        period: { from: "2026-07-01T06:00:00.000Z", to: DEC_TO },
        series: [
            month("2026-07", 0),
            month("2026-08", 100_000),
            month("2026-09", 120_000, true, 20),
            month("2026-10", 90_000, true, -25),
            month("2026-11", 0, true, -100),
            month("2026-12", 597_000, false),
        ],
        summary: {
            expenseCount: 8,
            totalInCents: 907_000,
            monthsCounted: 5,
            averageMonthlyInCents: 62_000,
            medianMonthlyInCents: 90_000,
            highestMonth: { month: "2026-09", totalInCents: 120_000 },
            lowestMonth: { month: "2026-08", totalInCents: 100_000 },
            expense: { averageInCents: 113_375, p50InCents: 100_000, p90InCents: 300_000, maxInCents: 352_000 },
        },
        trend: {
            method: "linear-regression",
            points: 5,
            direction: "up",
            slopeInCentsPerMonth: 15_000,
            slopePercentOfMean: 4.5,
        },
        members: [
            {
                userId: ANA_ID,
                paidInCents: 452_000,
                owedInCents: 300_000,
                balanceInCents: 152_000,
                paidPercent: 75.7,
                owedPercent: 50.25,
                expenseCount: 3,
                averageMonthlyPaidInCents: 90_400,
                paidByMonthInCents: [0, 0, 0, 0, 0, 452_000],
                owedByMonthInCents: [0, 0, 0, 0, 0, 300_000],
            },
            {
                userId: LUIS_ID,
                paidInCents: 145_000,
                owedInCents: 297_000,
                balanceInCents: -152_000,
                paidPercent: 24.3,
                owedPercent: 49.75,
                expenseCount: 1,
                averageMonthlyPaidInCents: null,
                paidByMonthInCents: [0, 0, 0, 0, 0, 145_000],
                owedByMonthInCents: [0, 0, 0, 0, 0, 297_000],
            },
        ],
        debts: {
            nodes: [
                { userId: ANA_ID, netInCents: 12_300 },
                { userId: LUIS_ID, netInCents: -12_300 },
            ],
            edges: [{ debtorId: LUIS_ID, creditorId: ANA_ID, amountInCents: 12_300 }],
            totalTransferInCents: 12_300,
            transferCount: 1,
            settled: false,
        },
        ...patch,
    };
}

export function monthlyReport(patch: Partial<MonthlyReport> = {}): MonthlyReport {
    return {
        month: "2026-12",
        from: DEC_FROM,
        to: DEC_TO,
        timeZone: "America/Mexico_City",
        totalIncomeInCents: 2_850_000,
        totalExpensesInCents: 597_000,
        netInCents: 2_253_000,
        reimbursementsInCents: 0,
        cashLoansInCents: 0,
        loanRepaymentsInCents: 0,
        netAfterReimbursementsInCents: 2_253_000,
        netCashInCents: 2_253_000,
        byCategory: [
            { category: "GROCERIES", categoryName: "Supermercado", totalInCents: 352_000 },
            { category: "UTILITIES", categoryName: "Servicios", totalInCents: 245_000 },
        ],
        byAccount: [
            {
                accountId: "a0000000-0000-4000-8000-000000000001",
                name: "Nómina",
                type: "DEBIT",
                incomeInCents: 2_850_000,
                expensesInCents: 352_000,
                reimbursementsInCents: 0,
                cashLoansInCents: 0,
                loanRepaymentsInCents: 0,
            },
            {
                accountId: "a0000000-0000-4000-8000-000000000002",
                name: "Tarjeta azul",
                type: "CREDIT",
                incomeInCents: 0,
                expensesInCents: 245_000,
                reimbursementsInCents: 0,
                cashLoansInCents: 0,
                loanRepaymentsInCents: 0,
            },
        ],
        byPerson: [{ userId: ANA_ID, paidInCents: 597_000, owedInCents: 300_000 }],
        cardPayments: {
            totalInCents: 50_000,
            payments: [
                {
                    accountId: "a0000000-0000-4000-8000-000000000002",
                    name: "Tarjeta azul",
                    totalInCents: 50_000,
                    count: 2,
                },
            ],
        },
        cards: [
            {
                accountId: "a0000000-0000-4000-8000-000000000002",
                name: "Tarjeta azul",
                chargesInCents: 245_000,
                paymentsInCents: 50_000,
                balanceInCents: 195_000,
                creditLimitInCents: null,
                installmentDebtInCents: 0,
                totalDebtInCents: 195_000,
            },
        ],
        ...patch,
    };
}

export { GROUP_ID };
