import type {
    CardCutoff,
    CardPayment,
    CardPaymentPage,
    CardPaymentResult,
    CycleMovement,
    CycleTotals,
    ProjectedItem,
    StatementCycleView,
} from "./cutoff-model";

export const VISA_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c21";
export const NOMINA_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c22";
export const EFECTIVO_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c23";
export const PURCHASE_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c24";
export const RECURRING_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c25";

export function cutoff(patch: Partial<CardCutoff> = {}): CardCutoff {
    return {
        accountId: VISA_ID,
        name: "Visa",
        type: "CREDIT",
        cutOffDay: 15,
        nextCutOffDate: "2026-12-15",
        daysUntilCutOff: 1,
        balanceInCents: 88_000,
        creditLimitInCents: 2_000_000,
        availableCreditInCents: 1_562_000,
        installmentsDueAtCutOffInCents: 50_000,
        paymentDueDays: 20,
        nextPaymentDueDate: "2027-01-04",
        currentPaymentDueDate: null,
        daysUntilPaymentDue: null,
        statementCutOffDate: null,
        statementDueDate: null,
        daysUntilStatementDue: null,
        statementBalanceInCents: null,
        statementPaidInCents: null,
        payableInCents: null,
        unbilledInCents: null,
        ...patch,
    };
}

export function cutoffWithStatement(patch: Partial<CardCutoff> = {}): CardCutoff {
    return cutoff({
        statementCutOffDate: "2026-12-10",
        statementDueDate: "2026-12-18",
        daysUntilStatementDue: 6,
        statementBalanceInCents: 100_000,
        statementPaidInCents: 0,
        payableInCents: 100_000,
        unbilledInCents: 0,
        ...patch,
    });
}

export function cutoffSettled(patch: Partial<CardCutoff> = {}): CardCutoff {
    return cutoffWithStatement({
        statementBalanceInCents: 0,
        payableInCents: 0,
        unbilledInCents: 182_483,
        balanceInCents: 182_483,
        ...patch,
    });
}

export function cutoffOverdue(patch: Partial<CardCutoff> = {}): CardCutoff {
    return cutoffWithStatement({ statementDueDate: "2026-12-08", daysUntilStatementDue: -4, ...patch });
}

export function movement(patch: Partial<CycleMovement> = {}): CycleMovement {
    return {
        id: "5c1d4f0a-1111-4b7b-9a63-0d3a5b9c7e01",
        accountId: VISA_ID,
        accountName: "Visa",
        destinationAccountId: null,
        destinationAccountName: null,
        type: "EXPENSE",
        amountInCents: 120_000,
        category: null,
        description: "Super",
        date: "2026-12-10T18:00:00.000Z",
        createdAt: "2026-12-10T18:00:00.000Z",
        receivable: [],
        reimbursement: null,
        cashLoan: null,
        postedDate: null,
        recurringPaymentId: null,
        occurrenceDate: null,
        posting: {
            status: "POSTED",
            paidDate: "2026-12-10",
            postedDate: "2026-12-10",
            statement: {
                cutOffDate: "2026-12-15",
                paymentDueDate: "2027-01-04",
                paidDateCutOffDate: "2026-12-15",
                shiftedToNextCycle: false,
            },
        },
        ...patch,
    };
}

export function cardPaymentMovement(patch: Partial<CycleMovement> = {}): CycleMovement {
    return movement({
        id: "5c1d4f0a-1111-4b7b-9a63-0d3a5b9c7e02",
        accountId: NOMINA_ID,
        accountName: "Nomina",
        destinationAccountId: VISA_ID,
        destinationAccountName: "Visa",
        type: "TRANSFER",
        amountInCents: 50_000,
        description: "Card payment: Visa",
        date: "2026-12-12T18:00:00.000Z",
        ...patch,
    });
}

export function installmentItem(patch: Partial<ProjectedItem> = {}): ProjectedItem {
    return {
        kind: "INSTALLMENT",
        sourceId: PURCHASE_ID,
        description: "Laptop",
        date: "2026-12-15",
        amountInCents: 50_000,
        installmentNumber: 1,
        totalInstallments: 6,
        occurrenceStatus: null,
        projected: true,
        owedToMeInCents: 0,
        ...patch,
    };
}

export function recurringItem(patch: Partial<ProjectedItem> = {}): ProjectedItem {
    return {
        kind: "RECURRING_PAYMENT",
        sourceId: RECURRING_ID,
        description: "Netflix",
        date: "2026-12-20",
        amountInCents: 22_000,
        installmentNumber: null,
        totalInstallments: null,
        occurrenceStatus: "UPCOMING",
        projected: true,
        owedToMeInCents: 0,
        ...patch,
    };
}

export function totals(patch: Partial<CycleTotals> = {}): CycleTotals {
    return {
        chargesInCents: 120_000,
        chargesCount: 1,
        creditsInCents: 50_000,
        creditsCount: 1,
        projectedInCents: 50_000,
        projectedCount: 1,
        cycleTotalInCents: 170_000,
        owedFromChargesInCents: 0,
        owedFromProjectedInCents: 0,
        owedToMeInCents: 0,
        ownShareInCents: 170_000,
        statementBalanceInCents: null,
        statementPaidInCents: null,
        payableInCents: null,
        ...patch,
    };
}

export function cycleView(patch: Partial<StatementCycleView> = {}): StatementCycleView {
    const data = patch.data ?? [movement(), cardPaymentMovement()];
    return {
        accountId: VISA_ID,
        accountName: "Visa",
        cycle: {
            cutOffDate: "2026-12-15",
            startDate: "2026-11-15",
            endDate: "2026-12-14",
            paymentDueDate: "2027-01-04",
            status: "CURRENT",
        },
        previous: { cutOffDate: "2026-11-15" },
        next: { cutOffDate: "2027-01-15" },
        totals: totals(),
        projected: [installmentItem()],
        data,
        page: 1,
        limit: 20,
        total: data.length,
        totalPages: data.length > 0 ? 1 : 0,
        ...patch,
    };
}

export function payment(patch: Partial<CardPayment> = {}): CardPayment {
    return {
        id: "7a1d4f0a-3333-4b7b-9a63-0d3a5b9c7e01",
        sourceAccountId: NOMINA_ID,
        amountInCents: 50_000,
        description: "Card payment: Visa",
        date: "2026-12-12T18:00:00.000Z",
        createdAt: "2026-12-12T18:00:00.000Z",
        ...patch,
    };
}

export function paymentPage(data: CardPayment[], patch: Partial<CardPaymentPage> = {}): CardPaymentPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: data.length > 0 ? 1 : 0, ...patch };
}

export function paymentResult(patch: Partial<CardPaymentResult["card"]> = {}): CardPaymentResult {
    return {
        payment: {
            id: "7a1d4f0a-3333-4b7b-9a63-0d3a5b9c7e02",
            accountId: NOMINA_ID,
            destinationAccountId: VISA_ID,
            type: "TRANSFER",
            amountInCents: 50_000,
            category: null,
            description: "Card payment: Visa",
            date: "2026-12-14T18:00:00.000Z",
            createdAt: "2026-12-14T18:00:00.000Z",
            receivable: [],
            reimbursement: null,
            cashLoan: null,
            postedDate: null,
            recurringPaymentId: null,
            occurrenceDate: null,
        },
        card: {
            accountId: VISA_ID,
            balanceInCents: 70_000,
            balanceInFavorInCents: 0,
            availableCreditInCents: 1_612_000,
            installmentReservedInCents: 300_000,
            ...patch,
        },
        sourceAccount: { accountId: NOMINA_ID, balanceInCents: 400_000 },
    };
}
