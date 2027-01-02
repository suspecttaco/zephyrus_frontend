import type { Account } from "../account-model";
import { account, creditAccount } from "../account-fixtures";
import type {
    Contact,
    ContactPage,
    ContactReceivable,
    ContactCollectionResult,
    DebtCollection,
    DebtCollectionPage,
    DebtSummary,
    PersonalDebt,
    PersonalDebtPage,
    SummaryContact,
} from "./people-model";

export const SOFIA_ID = "a1000000-0000-4000-8000-000000000001";
export const ANA_ID = "a1000000-0000-4000-8000-000000000002";
export const LUIS_ID = "a1000000-0000-4000-8000-000000000003";
export const ARCHIVED_ID = "a1000000-0000-4000-8000-000000000004";

export const DEBIT_ID = "b2000000-0000-4000-8000-000000000001";
export const CASH_ID = "b2000000-0000-4000-8000-000000000002";
export const CARD_ID = "b2000000-0000-4000-8000-000000000003";

export const DEBT_ACTIVE = "c3000000-0000-4000-8000-000000000001";
export const DEBT_PARTIAL = "c3000000-0000-4000-8000-000000000002";
export const DEBT_SETTLED = "c3000000-0000-4000-8000-000000000003";
export const DEBT_CREDITOR = "c3000000-0000-4000-8000-000000000004";
export const DEBT_PURCHASE_CANCELLED = "c3000000-0000-4000-8000-000000000005";
export const DEBT_PURCHASE = "c3000000-0000-4000-8000-000000000006";
export const DEBT_LOAN = "c3000000-0000-4000-8000-000000000007";

export const MOVEMENT_ID = "d4000000-0000-4000-8000-000000000001";
export const PURCHASE_ID = "e5000000-0000-4000-8000-000000000001";

export function contact(patch: Partial<Contact> = {}): Contact {
    return {
        id: SOFIA_ID,
        name: "Sofía Ramírez",
        email: "sofia@example.com",
        archived: false,
        archivedAt: null,
        createdAt: "2026-12-10T15:00:00.000Z",
        updatedAt: "2026-12-10T15:00:00.000Z",
        ...patch,
    };
}

export function archivedContact(patch: Partial<Contact> = {}): Contact {
    return contact({
        id: ARCHIVED_ID,
        name: "Mario Vega",
        email: null,
        archived: true,
        archivedAt: "2026-12-12T15:00:00.000Z",
        ...patch,
    });
}

export function contacts(): Contact[] {
    return [
        contact(),
        contact({ id: ANA_ID, name: "Ana Torres", email: null }),
        contact({ id: LUIS_ID, name: "Luis Prieto", email: "luis@example.com" }),
    ];
}

export function contactPage(data: Contact[], patch: Partial<ContactPage> = {}): ContactPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: data.length > 0 ? 1 : 0, ...patch };
}

export function debt(patch: Partial<PersonalDebt> = {}): PersonalDebt {
    return {
        id: DEBT_ACTIVE,
        status: "ACTIVE",
        concept: "Cena de cumpleaños",
        amountInCents: 50_000,
        collectedInCents: 0,
        remainingInCents: 50_000,
        dueNowInCents: 50_000,
        dueDate: null,
        date: "2026-12-12T18:00:00.000Z",
        contact: { id: SOFIA_ID, name: "Sofía Ramírez" },
        account: { id: DEBIT_ID, name: "Nómina BBVA" },
        source: { type: "MOVEMENT", movementId: MOVEMENT_ID },
        createdAt: "2026-12-12T18:00:00.000Z",
        updatedAt: "2026-12-12T18:00:00.000Z",
        ...patch,
    };
}

export function partialDebt(patch: Partial<PersonalDebt> = {}): PersonalDebt {
    return debt({
        id: DEBT_PARTIAL,
        concept: "Despensa compartida",
        collectedInCents: 11_000,
        remainingInCents: 39_000,
        dueNowInCents: 39_000,
        ...patch,
    });
}

export function settledDebt(patch: Partial<PersonalDebt> = {}): PersonalDebt {
    return debt({
        id: DEBT_SETTLED,
        status: "SETTLED",
        concept: "Boletos",
        collectedInCents: 50_000,
        remainingInCents: 0,
        dueNowInCents: 0,
        ...patch,
    });
}

export function creditorCancelled(patch: Partial<PersonalDebt> = {}): PersonalDebt {
    return debt({
        id: DEBT_CREDITOR,
        status: "CANCELLED",
        concept: "Regalo",
        remainingInCents: 50_000,
        dueNowInCents: 0,
        cancelReason: "CREDITOR",
        ...patch,
    });
}

export function purchaseCancelled(patch: Partial<PersonalDebt> = {}): PersonalDebt {
    return debt({
        id: DEBT_PURCHASE_CANCELLED,
        status: "CANCELLED",
        concept: "Refrigerador",
        amountInCents: 29_000,
        collectedInCents: 1_000,
        remainingInCents: 29_000,
        dueNowInCents: 0,
        account: { id: CARD_ID, name: "Tarjeta Oro" },
        source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: PURCHASE_ID },
        cancelReason: "PURCHASE_CANCELLED",
        collectedBeforeCancelInCents: 1_000,
        ...patch,
    });
}

export function purchaseDebt(patch: Partial<PersonalDebt> = {}): PersonalDebt {
    return debt({
        id: DEBT_PURCHASE,
        concept: "Refrigerador a meses",
        amountInCents: 60_000,
        collectedInCents: 0,
        remainingInCents: 60_000,
        dueNowInCents: 20_000,
        account: { id: CARD_ID, name: "Tarjeta Oro" },
        source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: PURCHASE_ID },
        installments: [
            { number: 1, amountInCents: 20_000, collectedInCents: 0, due: true },
            { number: 2, amountInCents: 20_000, collectedInCents: 0, due: false },
            { number: 3, amountInCents: 20_000, collectedInCents: 0, due: false },
        ],
        ...patch,
    });
}

export function loanDebt(patch: Partial<PersonalDebt> = {}): PersonalDebt {
    return debt({
        id: DEBT_LOAN,
        concept: "Préstamo para renta",
        amountInCents: 150_000,
        remainingInCents: 150_000,
        dueNowInCents: 150_000,
        account: { id: CASH_ID, name: "Efectivo" },
        source: { type: "CASH_LOAN", movementId: MOVEMENT_ID },
        ...patch,
    });
}

export function oneOfEachDebt(): PersonalDebt[] {
    return [debt(), partialDebt(), settledDebt(), creditorCancelled(), purchaseCancelled(), purchaseDebt(), loanDebt()];
}

export function debtPage(data: PersonalDebt[], patch: Partial<PersonalDebtPage> = {}): PersonalDebtPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: data.length > 0 ? 1 : 0, ...patch };
}

export function summaryContact(patch: Partial<SummaryContact> = {}): SummaryContact {
    return {
        contactId: SOFIA_ID,
        contactName: "Sofía Ramírez",
        remainingInCents: 89_000,
        dueNowInCents: 89_000,
        count: 2,
        byAccount: [{ accountId: DEBIT_ID, accountName: "Nómina BBVA", remainingInCents: 89_000 }],
        concepts: [
            { debtId: DEBT_ACTIVE, concept: "Cena de cumpleaños", remainingInCents: 50_000 },
            { debtId: DEBT_PARTIAL, concept: "Despensa compartida", remainingInCents: 39_000 },
        ],
        ...patch,
    };
}

export function summary(patch: Partial<DebtSummary> = {}): DebtSummary {
    return {
        totalRemainingInCents: 149_000,
        dueNowInCents: 149_000,
        count: 3,
        byContact: [
            summaryContact(),
            summaryContact({
                contactId: LUIS_ID,
                contactName: "Luis Prieto",
                remainingInCents: 60_000,
                dueNowInCents: 20_000,
                count: 1,
                byAccount: [{ accountId: CARD_ID, accountName: "Tarjeta Oro", remainingInCents: 60_000 }],
                concepts: [{ debtId: DEBT_PURCHASE, concept: "Refrigerador a meses", remainingInCents: 60_000 }],
            }),
        ],
        ...patch,
    };
}

export function emptySummary(): DebtSummary {
    return { totalRemainingInCents: 0, dueNowInCents: 0, count: 0, byContact: [] };
}

export const SNAPSHOT_ALL = "a".repeat(64);
export const SNAPSHOT_DEBIT = "b".repeat(64);
export const SNAPSHOT_CARD = "c".repeat(64);

export function receivableDebt(patch: Partial<ContactReceivable["debts"][number]> = {}) {
    return {
        debtId: DEBT_ACTIVE,
        accountId: DEBIT_ID,
        concept: "Cena de cumpleaños",
        date: "2026-12-12T18:00:00.000Z",
        dueDate: null,
        overdue: false,
        remainingInCents: 50_000,
        dueNowInCents: 50_000,
        ...patch,
    };
}

export function receivable(patch: Partial<ContactReceivable> = {}): ContactReceivable {
    return {
        contactId: SOFIA_ID,
        contactName: "Sofía Ramírez",
        remainingInCents: 89_000,
        dueNowInCents: 89_000,
        count: 2,
        snapshot: SNAPSHOT_ALL,
        maxDebtsPerCollection: 100,
        byAccount: [
            {
                accountId: DEBIT_ID,
                accountName: "Nómina BBVA",
                remainingInCents: 89_000,
                dueNowInCents: 89_000,
                count: 2,
                snapshot: SNAPSHOT_DEBIT,
            },
        ],
        debts: [
            receivableDebt(),
            receivableDebt({
                debtId: DEBT_PARTIAL,
                concept: "Despensa compartida",
                remainingInCents: 39_000,
                dueNowInCents: 39_000,
            }),
        ],
        ...patch,
    };
}

// Dos cuentas: una vencida en débito, otra de débito y una compra a meses en tarjeta con parte futura.
export function twoAccounts(patch: Partial<ContactReceivable> = {}): ContactReceivable {
    return receivable({
        remainingInCents: 149_000,
        dueNowInCents: 109_000,
        count: 3,
        byAccount: [
            {
                accountId: DEBIT_ID,
                accountName: "Nómina BBVA",
                remainingInCents: 89_000,
                dueNowInCents: 89_000,
                count: 2,
                snapshot: SNAPSHOT_DEBIT,
            },
            {
                accountId: CARD_ID,
                accountName: "Tarjeta Oro",
                remainingInCents: 60_000,
                dueNowInCents: 20_000,
                count: 1,
                snapshot: SNAPSHOT_CARD,
            },
        ],
        debts: [
            receivableDebt({ overdue: true, dueDate: "2026-12-10" }),
            receivableDebt({
                debtId: DEBT_PARTIAL,
                concept: "Despensa compartida",
                remainingInCents: 39_000,
                dueNowInCents: 39_000,
            }),
            receivableDebt({
                debtId: DEBT_PURCHASE,
                accountId: CARD_ID,
                concept: "Refrigerador a meses",
                remainingInCents: 60_000,
                dueNowInCents: 20_000,
            }),
        ],
        ...patch,
    });
}

export function emptyReceivable(patch: Partial<ContactReceivable> = {}): ContactReceivable {
    return receivable({
        remainingInCents: 0,
        dueNowInCents: 0,
        count: 0,
        byAccount: [],
        debts: [],
        ...patch,
    });
}

export function collectionResult(
    collections: readonly { debtId: string; amountInCents: number }[],
): ContactCollectionResult {
    return {
        accountId: DEBIT_ID,
        amountInCents: collections.reduce((sum, item) => sum + item.amountInCents, 0),
        collections: collections.map((item) => collection(item)),
        debts: [],
    };
}

export function collection(patch: Partial<DebtCollection> = {}): DebtCollection {
    return {
        id: "f6000000-0000-4000-8000-000000000001",
        debtId: DEBT_PARTIAL,
        amountInCents: 10_000,
        accountId: DEBIT_ID,
        movementId: "d4000000-0000-4000-8000-000000000009",
        note: null,
        createdAt: "2026-12-14T16:30:00.000Z",
        ...patch,
    };
}

export function collectionPage(data: DebtCollection[], patch: Partial<DebtCollectionPage> = {}): DebtCollectionPage {
    return { data, page: 1, limit: 20, total: data.length, totalPages: data.length > 0 ? 1 : 0, ...patch };
}

export function accounts(): Account[] {
    return [
        account({ id: DEBIT_ID, name: "Nómina BBVA", type: "DEBIT" }),
        account({ id: CASH_ID, name: "Efectivo", type: "CASH", balanceInCents: 300_000 }),
        creditAccount({ id: CARD_ID, name: "Tarjeta Oro" }),
    ];
}

export function onlyCardAccounts(): Account[] {
    return [creditAccount({ id: CARD_ID, name: "Tarjeta Oro" })];
}
