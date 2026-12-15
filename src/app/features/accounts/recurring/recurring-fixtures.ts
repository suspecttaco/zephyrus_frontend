import type {
    Confirmation,
    Occurrence,
    OccurrencePage,
    Posting,
    RecurringPayment,
    RecurringPaymentPage,
} from "./recurring-model";

export const INTERNET_ID = "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01";
export const AGUA_ID = "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c02";
export const GYM_ID = "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c03";
export const SEGURO_ID = "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c04";
export const VISA_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c21";
export const DEBITO_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c22";
export const EFECTIVO_ID = "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c23";
export const MOVEMENT_ID = "5c1d4f0a-1111-4b7b-9a63-0d3a5b9c7e77";

export function payment(patch: Partial<RecurringPayment> = {}): RecurringPayment {
    return {
        id: INTERNET_ID,
        name: "Internet",
        amountInCents: 59_900,
        frequency: "MONTHLY",
        payDay: 12,
        payMonth: null,
        startDate: "2026-11-12",
        accountId: VISA_ID,
        category: "UTILITIES",
        processingDays: 4,
        nextDueDate: "2027-01-12",
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-01T10:00:00.000Z",
        ...patch,
    };
}

export function agua(patch: Partial<RecurringPayment> = {}): RecurringPayment {
    return payment({
        id: AGUA_ID,
        name: "Agua",
        amountInCents: 18_000,
        payDay: 20,
        accountId: DEBITO_ID,
        category: null,
        processingDays: 0,
        nextDueDate: "2026-12-20",
        ...patch,
    });
}

export function gimnasio(patch: Partial<RecurringPayment> = {}): RecurringPayment {
    return payment({
        id: GYM_ID,
        name: "Gimnasio",
        amountInCents: 45_000,
        frequency: "WEEKLY",
        payDay: 1,
        startDate: "2027-03-01",
        category: "ENTERTAINMENT",
        processingDays: 0,
        nextDueDate: "2027-03-01",
        ...patch,
    });
}

export function seguro(patch: Partial<RecurringPayment> = {}): RecurringPayment {
    return payment({
        id: SEGURO_ID,
        name: "Seguro",
        amountInCents: 1_250_000,
        frequency: "YEARLY",
        payDay: 29,
        payMonth: 2,
        category: "OTHER",
        processingDays: 0,
        nextDueDate: "2028-02-29",
        ...patch,
    });
}

export function paymentPage(data: RecurringPayment[], patch: Partial<RecurringPaymentPage> = {}): RecurringPaymentPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function posting(patch: Partial<Posting> = {}): Posting {
    return {
        status: "IN_PROCESS",
        paidDate: "2026-12-12",
        postedDate: "2026-12-16",
        statement: {
            cutOffDate: "2027-01-15",
            paymentDueDate: "2027-02-04",
            paidDateCutOffDate: "2026-12-15",
            shiftedToNextCycle: true,
        },
        ...patch,
    };
}

export function occurrence(patch: Partial<Occurrence> = {}): Occurrence {
    return {
        paymentId: INTERNET_ID,
        name: "Internet",
        date: "2026-12-20",
        amountInCents: 59_900,
        accountId: VISA_ID,
        category: "UTILITIES",
        status: "UPCOMING",
        movementId: null,
        posting: null,
        ...patch,
    };
}

export function confirmedOccurrence(patch: Partial<Occurrence> = {}): Occurrence {
    return occurrence({
        date: "2026-12-12",
        status: "CONFIRMED",
        movementId: MOVEMENT_ID,
        posting: posting(),
        ...patch,
    });
}

export function occurrencePage(data: Occurrence[], patch: Partial<OccurrencePage> = {}): OccurrencePage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: 1, ...patch };
}

export function confirmation(patch: Partial<Confirmation> = {}): Confirmation {
    return {
        movement: {
            id: MOVEMENT_ID,
            accountId: VISA_ID,
            destinationAccountId: null,
            type: "EXPENSE",
            amountInCents: 59_900,
            category: "UTILITIES",
            description: "Internet",
            date: "2026-12-12T18:00:00.000Z",
            createdAt: "2026-12-14T18:00:00.000Z",
            postedDate: "2026-12-16",
            recurringPaymentId: INTERNET_ID,
            occurrenceDate: "2026-12-12",
            receivable: [],
            reimbursement: null,
            cashLoan: null,
        },
        posting: posting(),
        account: { accountId: VISA_ID, balanceInCents: 59_900, availableCreditInCents: 1_940_100 },
        ...patch,
    };
}
