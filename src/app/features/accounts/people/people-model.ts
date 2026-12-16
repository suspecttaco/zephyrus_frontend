import type { components } from "@app/core/api";
import type { GlobalRole } from "@app/core/auth";
import { DEBT_STATUS_META, type DebtStatusMeta } from "@app/core/household-debts";
import { civilNoonIso, formatMoney, isCivilDate, parseMoney } from "@app/shared";
import type { Account } from "../account-model";
import { PEOPLE_LIMITS, PEOPLE_TEXTS } from "./people-texts";

export type Contact = components["schemas"]["Contact"];
export type ContactPage = components["schemas"]["ContactPage"];
export type PersonalDebt = components["schemas"]["PersonalDebt"];
export type PersonalDebtPage = components["schemas"]["PersonalDebtPage"];
export type DebtSummary = components["schemas"]["PersonalDebtSummary"];
export type SummaryContact = DebtSummary["byContact"][number];
export type DebtCollection = components["schemas"]["DebtCollection"];
export type DebtCollectionPage = components["schemas"]["DebtCollectionPage"];
export type CollectResult = components["schemas"]["DebtCollectionResult"];
export type CreateDebtBody = components["schemas"]["CreatePersonalDebtRequest"];
export type CollectBody = components["schemas"]["RegisterDebtCollectionRequest"];
export type CreateContactBody = components["schemas"]["CreateContactRequest"];
export type UpdateContactBody = components["schemas"]["UpdateContactRequest"];

export type DebtStatus = PersonalDebt["status"];
export type DebtOrigin = PersonalDebt["source"]["type"];
export type CancelReason = NonNullable<PersonalDebt["cancelReason"]>;
export type ExpenseCategory = NonNullable<Extract<CreateDebtBody["source"], { type: "NEW_EXPENSE" }>["category"]>;

export type OriginParam = "gasto" | "movimiento" | "compra" | "prestamo";

export interface OriginMeta {
    label: string;
    icon: string;
}

export const DEBT_ORIGIN_META = {
    MOVEMENT: { label: PEOPLE_TEXTS.origin.MOVEMENT, icon: "receipt_long" },
    INSTALLMENT_PURCHASE: { label: PEOPLE_TEXTS.origin.INSTALLMENT_PURCHASE, icon: "credit_card" },
    CASH_LOAN: { label: PEOPLE_TEXTS.origin.CASH_LOAN, icon: "request_quote" },
} satisfies Record<DebtOrigin, OriginMeta>;

export const PERSONAL_STATUS_META = {
    ACTIVE: DEBT_STATUS_META.ACTIVE,
    SETTLED: DEBT_STATUS_META.SETTLED,
    CANCELLED: DEBT_STATUS_META.CANCELLED,
} satisfies Record<DebtStatus, DebtStatusMeta>;

export const CANCEL_REASON_TEXT = {
    CREDITOR: () => PEOPLE_TEXTS.cancel.CREDITOR,
    PURCHASE_CANCELLED: (collectedInCents: number) =>
        PEOPLE_TEXTS.cancel.PURCHASE_CANCELLED(formatMoney(collectedInCents)),
} satisfies Record<CancelReason, (collectedInCents: number) => string>;

export const ORIGIN_SOURCE = {
    gasto: "NEW_EXPENSE",
    movimiento: "MOVEMENT",
    compra: "INSTALLMENT_PURCHASE",
    prestamo: "CASH_LOAN",
} as const satisfies Record<OriginParam, CreateDebtBody["source"]["type"]>;

export const ORIGIN_PARAMS: readonly OriginParam[] = ["gasto", "movimiento", "compra", "prestamo"];

const UNKNOWN_ICON = "help";

export function isKnownStatus(value: string): value is DebtStatus {
    return Object.hasOwn(PERSONAL_STATUS_META, value);
}

export function personalStatusMeta(status: string): DebtStatusMeta {
    return isKnownStatus(status)
        ? PERSONAL_STATUS_META[status]
        : { label: status, icon: UNKNOWN_ICON, tone: "neutral" };
}

export function isKnownOrigin(value: string): value is DebtOrigin {
    return Object.hasOwn(DEBT_ORIGIN_META, value);
}

export function originMeta(origin: string): OriginMeta {
    return isKnownOrigin(origin) ? DEBT_ORIGIN_META[origin] : { label: origin, icon: UNKNOWN_ICON };
}

export function canWritePeople(role: GlobalRole | null): boolean {
    return role !== null && role !== "READER";
}

export function summaryEntry(summary: DebtSummary | null, contactId: string): SummaryContact | null {
    return summary?.byContact.find((entry) => entry.contactId === contactId) ?? null;
}

export function isCollectionAccount(account: Pick<Account, "type">): boolean {
    return account.type === "DEBIT" || account.type === "CASH";
}

export function collectionAccounts(accounts: readonly Account[]): Account[] {
    return accounts.filter(isCollectionAccount);
}

export function preferredCollectionAccount(accounts: readonly Account[], debtAccountId: string): string | null {
    const eligible = collectionAccounts(accounts);
    if (eligible.some((account) => account.id === debtAccountId)) {
        return debtAccountId;
    }
    return eligible.length === 1 ? (eligible[0]?.id ?? null) : null;
}

export type ArchiveAvailability = { allowed: true } | { allowed: false; openDebts: number };

export function archiveAvailability(entry: SummaryContact | null): ArchiveAvailability {
    return entry !== null && entry.count > 0 ? { allowed: false, openDebts: entry.count } : { allowed: true };
}

export type DeleteAvailability = "allowed" | "history" | "unknown";

export function deleteAvailability(totalDebts: number | null): DeleteAvailability {
    if (totalDebts === null) {
        return "unknown";
    }
    return totalDebts === 0 ? "allowed" : "history";
}

export type CancelBlock = "read_only" | "status" | "collected" | "cash_loan";
export type CancelAvailability = { allowed: true } | { allowed: false; reason: CancelBlock };

type DebtFacts = Pick<PersonalDebt, "status" | "collectedInCents"> & { source: Pick<PersonalDebt["source"], "type"> };

export function cancelAvailability(debt: DebtFacts, canWrite: boolean): CancelAvailability {
    if (!canWrite) {
        return { allowed: false, reason: "read_only" };
    }
    if (debt.status !== "ACTIVE") {
        return { allowed: false, reason: "status" };
    }
    if (debt.source.type === "CASH_LOAN") {
        return { allowed: false, reason: "cash_loan" };
    }
    if (debt.collectedInCents > 0) {
        return { allowed: false, reason: "collected" };
    }
    return { allowed: true };
}

export function collectAvailability(debt: Pick<PersonalDebt, "status">, canWrite: boolean): boolean {
    return canWrite && debt.status === "ACTIVE";
}

export function collectLimit(debt: Pick<PersonalDebt, "remainingInCents">): number {
    return debt.remainingInCents;
}

export interface CollectShortcuts {
    all: number;
    due: number | null;
}

export function collectShortcuts(debt: Pick<PersonalDebt, "remainingInCents" | "dueNowInCents">): CollectShortcuts {
    const due = debt.dueNowInCents > 0 && debt.dueNowInCents < debt.remainingInCents ? debt.dueNowInCents : null;
    return { all: debt.remainingInCents, due };
}

export interface DebtProgress {
    collected: number;
    total: number;
    pending: number | null;
    fraction: number;
}

export function progressOf(debt: PersonalDebt): DebtProgress {
    const collected =
        debt.cancelReason === "PURCHASE_CANCELLED"
            ? (debt.collectedBeforeCancelInCents ?? debt.collectedInCents)
            : debt.collectedInCents;
    const total = debt.amountInCents;
    const fraction = total > 0 ? Math.min(1, Math.max(0, collected / total)) : 0;
    return { collected, total, pending: debt.status === "ACTIVE" ? debt.remainingInCents : null, fraction };
}

export function originSentence(debt: Pick<PersonalDebt, "source" | "account">): string {
    const name = debt.account.name;
    switch (debt.source.type) {
        case "CASH_LOAN":
            return PEOPLE_TEXTS.origin.sentence.CASH_LOAN(name);
        case "INSTALLMENT_PURCHASE":
            return PEOPLE_TEXTS.origin.sentence.INSTALLMENT_PURCHASE(name);
        default:
            return PEOPLE_TEXTS.origin.sentence.MOVEMENT(name);
    }
}

export function originShort(debt: Pick<PersonalDebt, "source" | "account">): string {
    switch (debt.source.type) {
        case "CASH_LOAN":
            return PEOPLE_TEXTS.origin.short.CASH_LOAN;
        case "INSTALLMENT_PURCHASE":
            return PEOPLE_TEXTS.origin.short.INSTALLMENT_PURCHASE(debt.account.name);
        default:
            return PEOPLE_TEXTS.origin.short.MOVEMENT(debt.account.name);
    }
}

export function cancelNote(
    debt: Pick<PersonalDebt, "status" | "cancelReason" | "collectedBeforeCancelInCents">,
): string | null {
    if (debt.status !== "CANCELLED" || debt.cancelReason === undefined) {
        return null;
    }
    if (!Object.hasOwn(CANCEL_REASON_TEXT, debt.cancelReason)) {
        return null;
    }
    return CANCEL_REASON_TEXT[debt.cancelReason](debt.collectedBeforeCancelInCents ?? 0);
}

export interface DebtSnapshot {
    status: DebtStatus;
    collectedInCents: number;
    remainingInCents: number;
}

export function snapshotOf(debt: PersonalDebt): DebtSnapshot {
    return {
        status: debt.status,
        collectedInCents: debt.collectedInCents,
        remainingInCents: debt.remainingInCents,
    };
}

export type DebtConflict =
    | { kind: "changed"; status: DebtStatus }
    | { kind: "balance"; remaining: number }
    | { kind: "collected" }
    | { kind: "generic" };

export function explainDebtConflict(
    before: DebtSnapshot,
    now: PersonalDebt | null,
    action: "collect" | "cancel",
    attemptedCents?: number,
): DebtConflict {
    if (now === null) {
        return { kind: "generic" };
    }
    if (now.status !== before.status) {
        return { kind: "changed", status: now.status };
    }
    if (action === "collect" && attemptedCents !== undefined && now.remainingInCents < attemptedCents) {
        return { kind: "balance", remaining: now.remainingInCents };
    }
    if (action === "cancel" && now.collectedInCents > 0) {
        return { kind: "collected" };
    }
    return { kind: "generic" };
}

export type ContactConflict =
    | { kind: "open_debts"; count: number }
    | { kind: "already_archived" }
    | { kind: "restore" }
    | { kind: "history" }
    | { kind: "duplicate" }
    | { kind: "changed" };

export type ContactOperation = "archive" | "restore" | "delete" | "create" | "edit";

export function explainContactConflict(operation: ContactOperation, entry: SummaryContact | null): ContactConflict {
    switch (operation) {
        case "archive":
            return entry !== null && entry.count > 0
                ? { kind: "open_debts", count: entry.count }
                : { kind: "already_archived" };
        case "restore":
            return { kind: "restore" };
        case "delete":
            return { kind: "history" };
        case "create":
            return { kind: "duplicate" };
        case "edit":
            return { kind: "changed" };
    }
}

export interface DebtDraft {
    origin: OriginParam;
    contactId: string;
    concept: string;
    amount: string;
    accountId: string;
    spent: string;
    description: string;
    category: "" | ExpenseCategory;
    date: string;
    movementId: string;
    purchaseId: string;
}

export type DraftField =
    "contactId" | "concept" | "amount" | "accountId" | "spent" | "description" | "date" | "movementId" | "purchaseId";

export type DraftErrors = Partial<Record<DraftField, string>>;

const T = PEOPLE_TEXTS.form;

export function validateDebtForm(draft: DebtDraft): DraftErrors {
    const errors: DraftErrors = {};
    if (draft.contactId === "") {
        errors.contactId = T.personRequired;
    }
    const concept = draft.concept.trim();
    if (concept.length === 0) {
        errors.concept = T.conceptRequired;
    } else if (concept.length > PEOPLE_LIMITS.concept) {
        errors.concept = T.conceptTooLong;
    }
    const amount = parseMoney(draft.amount);
    if (amount === null) {
        errors.amount = T.amountInvalid;
    }
    if (draft.origin === "gasto" || draft.origin === "prestamo") {
        if (draft.accountId === "") {
            errors.accountId = T.accountRequired;
        }
        if (draft.date !== "" && !isCivilDate(draft.date)) {
            errors.date = T.dateInvalid;
        }
    }
    if (draft.origin === "gasto") {
        const spent = parseMoney(draft.spent);
        if (spent === null) {
            errors.spent = T.spentInvalid;
        } else if (amount !== null && amount > spent) {
            errors.spent = T.overSpent;
        }
        const description = draft.description.trim();
        if (description.length === 0) {
            errors.description = T.descriptionRequired;
        } else if (description.length > PEOPLE_LIMITS.description) {
            errors.description = T.descriptionTooLong;
        }
    }
    if (draft.origin === "movimiento" && draft.movementId === "") {
        errors.movementId = T.movementRequired;
    }
    if (draft.origin === "compra" && draft.purchaseId === "") {
        errors.purchaseId = T.purchaseRequired;
    }
    return errors;
}

export function buildCreateBody(draft: DebtDraft, today: string, timeZone: string | undefined): CreateDebtBody | null {
    const amountInCents = parseMoney(draft.amount);
    if (amountInCents === null) {
        return null;
    }
    const base = { contactId: draft.contactId, concept: draft.concept.trim(), amountInCents };
    const dated = draft.date === "" || draft.date === today ? {} : { date: civilNoonIso(draft.date, timeZone) };
    switch (draft.origin) {
        case "gasto": {
            const spentInCents = parseMoney(draft.spent);
            if (spentInCents === null) {
                return null;
            }
            return {
                ...base,
                source: {
                    type: "NEW_EXPENSE",
                    accountId: draft.accountId,
                    spentInCents,
                    ...(draft.category === "" ? {} : { category: draft.category }),
                    description: draft.description.trim(),
                    ...dated,
                },
            };
        }
        case "movimiento":
            return { ...base, source: { type: "MOVEMENT", movementId: draft.movementId } };
        case "compra":
            return { ...base, source: { type: "INSTALLMENT_PURCHASE", installmentPurchaseId: draft.purchaseId } };
        case "prestamo":
            return { ...base, source: { type: "CASH_LOAN", accountId: draft.accountId, ...dated } };
    }
}

export interface ContactFormValue {
    name: string;
    email: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ContactErrors = Partial<Record<keyof ContactFormValue, string>>;

export function validateContactForm(value: ContactFormValue): ContactErrors {
    const errors: ContactErrors = {};
    const name = value.name.trim();
    if (name.length === 0) {
        errors.name = PEOPLE_TEXTS.person.nameRequired;
    } else if (name.length > PEOPLE_LIMITS.name) {
        errors.name = PEOPLE_TEXTS.person.nameTooLong;
    }
    const email = value.email.trim();
    if (email.length > PEOPLE_LIMITS.email) {
        errors.email = PEOPLE_TEXTS.person.emailTooLong;
    } else if (email.length > 0 && !EMAIL.test(email)) {
        errors.email = PEOPLE_TEXTS.person.emailInvalid;
    }
    return errors;
}

export function buildContactBody(value: ContactFormValue): CreateContactBody {
    const email = value.email.trim();
    return { name: value.name.trim(), ...(email === "" ? {} : { email }) };
}

export function buildContactPatch(original: Contact, value: ContactFormValue): UpdateContactBody | null {
    const patch: UpdateContactBody = {};
    const name = value.name.trim();
    if (name !== original.name) {
        patch.name = name;
    }
    const email = value.email.trim();
    if (email === "") {
        if (original.email !== null) {
            patch.email = null;
        }
    } else if (email !== original.email) {
        patch.email = email;
    }
    return Object.keys(patch).length === 0 ? null : patch;
}

export function contactToForm(contact: Contact): ContactFormValue {
    return { name: contact.name, email: contact.email ?? "" };
}
