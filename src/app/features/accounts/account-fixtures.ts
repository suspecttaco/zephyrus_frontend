import type { Account, AccountSummary } from "./account-model";

export const ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11";

export function account(patch: Partial<Account> = {}): Account {
    return {
        id: ID,
        userId: "u1",
        name: "Nómina BBVA",
        type: "DEBIT",
        balanceInCents: 1_845_000,
        creditLimitInCents: null,
        availableCreditInCents: null,
        cutOffDay: null,
        paymentDueDays: null,
        cutOffDayPurchaseCycle: null,
        installmentReservedInCents: 0,
        createdAt: "2026-12-01T00:00:00.000Z",
        ...patch,
    };
}

export function creditAccount(patch: Partial<Account> = {}): Account {
    return account({
        name: "Tarjeta Oro",
        type: "CREDIT",
        balanceInCents: 1_230_000,
        creditLimitInCents: 4_000_000,
        availableCreditInCents: 2_770_000,
        cutOffDay: 18,
        paymentDueDays: 20,
        cutOffDayPurchaseCycle: "NEXT",
        ...patch,
    });
}

export function summary(patch: Partial<AccountSummary> = {}): AccountSummary {
    return {
        accountId: ID,
        name: "Nómina BBVA",
        type: "DEBIT",
        balanceInCents: 1_845_000,
        balanceInFavorInCents: 0,
        creditLimitInCents: null,
        availableCreditInCents: null,
        installmentDebtInCents: 0,
        totalDebtInCents: 0,
        cutOffDay: null,
        nextCutOffDate: null,
        daysUntilCutOff: null,
        paymentDueDays: null,
        nextPaymentDueDate: null,
        currentPaymentDueDate: null,
        daysUntilPaymentDue: null,
        nextInstallmentsTotalInCents: 0,
        pendingInstallments: [],
        owedToMeInCents: 0,
        ownShareInCents: null,
        ...patch,
    };
}

export function creditSummary(patch: Partial<AccountSummary> = {}): AccountSummary {
    return summary({
        name: "Tarjeta Oro",
        type: "CREDIT",
        balanceInCents: 1_230_000,
        creditLimitInCents: 4_000_000,
        availableCreditInCents: 2_770_000,
        installmentDebtInCents: 150_000,
        totalDebtInCents: 1_380_000,
        ownShareInCents: 1_380_000,
        cutOffDay: 18,
        paymentDueDays: 20,
        ...patch,
    });
}
