import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import type { Account } from "../account-model";
import { account, creditAccount } from "../account-fixtures";
import type {
    Contribution,
    ContributionPage,
    Investment,
    InvestmentPage,
    InvestmentReturn,
    Loan,
    LoanPage,
    LoanPayment,
    LoanPaymentPage,
    ReturnPage,
} from "./loans-investments-model";

export const MARIANA_ID = "ffffffff-ffff-4fff-8fff-fffffffff7a8";
export const LOAN_ID = "11111111-1111-4111-8111-111111111111";
export const PAID_LOAN_ID = "11111111-1111-4111-8111-111111111112";
export const INVESTMENT_ID = "22222222-2222-4222-8222-222222222221";
export const NOW_ISO = "2026-12-15T18:00:00.000Z";

export function loan(patch: Partial<Loan> = {}): Loan {
    return {
        id: LOAN_ID,
        groupId: GROUP_ID,
        lenderId: ANA_ID,
        borrowerId: LUIS_ID,
        amountInCents: 300_000,
        remainingInCents: 200_000,
        description: "Seguro auto",
        status: "ACTIVE",
        date: "2026-12-10T12:00:00.000Z",
        createdBy: ANA_ID,
        settledAt: null,
        settledBy: null,
        createdAt: "2026-12-10T12:00:00.000Z",
        updatedAt: "2026-12-10T12:00:00.000Z",
        ...patch,
    };
}

export function paidLoan(patch: Partial<Loan> = {}): Loan {
    return loan({
        id: PAID_LOAN_ID,
        status: "PAID",
        remainingInCents: 0,
        settledAt: "2026-12-14T12:00:00.000Z",
        settledBy: ANA_ID,
        description: "Boletos",
        ...patch,
    });
}

export function loanPage(data: Loan[], patch: Partial<LoanPage> = {}): LoanPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function payment(patch: Partial<LoanPayment> = {}): LoanPayment {
    return {
        id: "33333333-3333-4333-8333-333333333331",
        loanId: LOAN_ID,
        groupId: GROUP_ID,
        amountInCents: 100_000,
        paidBy: LUIS_ID,
        remainingAfterInCents: 200_000,
        createdAt: "2026-12-12T15:30:00.000Z",
        ...patch,
    };
}

export function paymentPage(data: LoanPayment[], patch: Partial<LoanPaymentPage> = {}): LoanPaymentPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function investment(patch: Partial<Investment> = {}): Investment {
    return {
        id: INVESTMENT_ID,
        groupId: GROUP_ID,
        name: "Fondo CETES",
        expectedReturn: 10.5,
        status: "ACTIVE",
        investedInCents: 100_000,
        totalReturnInCents: 142_000,
        date: "2026-12-01T12:00:00.000Z",
        createdBy: ANA_ID,
        createdAt: "2026-12-01T12:00:00.000Z",
        updatedAt: "2026-12-01T12:00:00.000Z",
        ...patch,
    };
}

export function investmentPage(data: Investment[], patch: Partial<InvestmentPage> = {}): InvestmentPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function contribution(patch: Partial<Contribution> = {}): Contribution {
    return {
        id: "44444444-4444-4444-8444-444444444441",
        investmentId: INVESTMENT_ID,
        groupId: GROUP_ID,
        userId: LUIS_ID,
        amountInCents: 60_000,
        createdAt: "2026-12-02T16:00:00.000Z",
        ...patch,
    };
}

export function contributionPage(data: Contribution[], patch: Partial<ContributionPage> = {}): ContributionPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function investmentReturn(patch: Partial<InvestmentReturn> = {}): InvestmentReturn {
    return {
        id: "55555555-5555-4555-8555-555555555551",
        investmentId: INVESTMENT_ID,
        groupId: GROUP_ID,
        amountInCents: 50_000,
        description: "Intereses",
        registeredBy: ANA_ID,
        createdAt: "2026-12-03T16:00:00.000Z",
        ...patch,
    };
}

export function returnPage(data: InvestmentReturn[], patch: Partial<ReturnPage> = {}): ReturnPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function threeAccounts(): Account[] {
    return [
        account({ id: "66666666-6666-4666-8666-666666666661", name: "Nómina", balanceInCents: 100_000 }),
        account({ id: "66666666-6666-4666-8666-666666666662", name: "Efectivo", type: "CASH", balanceInCents: 5000 }),
        creditAccount({ id: "66666666-6666-4666-8666-666666666663", name: "Visa" }),
    ];
}

export const READER_ID = REA_ID;
