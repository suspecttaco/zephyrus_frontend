import type { components } from "@app/core/api";
import { centsToInput, parseMoney, type BadgeTone } from "@app/shared";

export type Account = components["schemas"]["Account"];
export type AccountSummary = components["schemas"]["AccountSummary"];
export type PendingInstallment = components["schemas"]["PendingInstallment"];
export type CreateAccountBody = components["schemas"]["CreateAccountRequest"];
export type UpdateAccountBody = components["schemas"]["UpdateAccountRequest"];
export type AccountType = Account["type"];
export type PurchaseCycle = "NEXT" | "CLOSING";

export const ACCOUNT_TYPES: readonly AccountType[] = ["DEBIT", "CREDIT", "CASH"];

export const TYPE_LABELS: Record<AccountType, string> = {
    DEBIT: "Débito",
    CREDIT: "Crédito",
    CASH: "Efectivo",
};

export const TYPE_ICONS: Record<AccountType, string> = {
    DEBIT: "account_balance",
    CREDIT: "credit_card",
    CASH: "payments",
};

export const TYPE_TONES: Record<AccountType, BadgeTone> = {
    DEBIT: "info",
    CREDIT: "warning",
    CASH: "success",
};

export interface AccountFormValue {
    name: string;
    type: AccountType;
    limit: string;
    cutOffDay: string;
    paymentDueDays: string;
    purchaseCycle: PurchaseCycle;
}

export const EMPTY_FORM: AccountFormValue = {
    name: "",
    type: "DEBIT",
    limit: "",
    cutOffDay: "",
    paymentDueDays: "",
    purchaseCycle: "NEXT",
};

export function isCredit(type: AccountType): boolean {
    return type === "CREDIT";
}

export function sortByName<T extends { name: string }>(items: readonly T[]): T[] {
    return [...items].sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
}

export function usagePercent(limitInCents: number | null, availableInCents: number | null): number {
    if (!limitInCents || limitInCents <= 0 || availableInCents === null) {
        return 0;
    }
    const used = ((limitInCents - availableInCents) / limitInCents) * 100;
    return Math.min(100, Math.max(0, Math.round(used)));
}

export function chargedDebt(balanceInCents: number): number {
    return Math.max(balanceInCents, 0);
}

export function parseIntegerInRange(text: string, min: number, max: number): number | null {
    const trimmed = text.trim();
    if (!/^\d+$/.test(trimmed)) {
        return null;
    }
    const value = Number(trimmed);
    return value >= min && value <= max ? value : null;
}

export const CUT_OFF_RANGE = { min: 1, max: 31 } as const;
export const PAYMENT_DAYS_RANGE = { min: 1, max: 28 } as const;

export function formFromAccount(account: Account): AccountFormValue {
    return {
        name: account.name,
        type: account.type,
        limit: account.creditLimitInCents === null ? "" : centsToInput(account.creditLimitInCents),
        cutOffDay: account.cutOffDay === null ? "" : String(account.cutOffDay),
        paymentDueDays: account.paymentDueDays === null ? "" : String(account.paymentDueDays),
        purchaseCycle: account.cutOffDayPurchaseCycle ?? "NEXT",
    };
}

export function buildCreateBody(value: AccountFormValue): CreateAccountBody {
    const body: CreateAccountBody = { name: value.name.trim(), type: value.type };
    if (!isCredit(value.type)) {
        return body;
    }
    const limit = parseMoney(value.limit);
    const cutOff = parseIntegerInRange(value.cutOffDay, CUT_OFF_RANGE.min, CUT_OFF_RANGE.max);
    const paymentDays = parseIntegerInRange(value.paymentDueDays, PAYMENT_DAYS_RANGE.min, PAYMENT_DAYS_RANGE.max);
    if (limit !== null) {
        body.creditLimitInCents = limit;
    }
    if (cutOff !== null) {
        body.cutOffDay = cutOff;
    }
    if (paymentDays !== null) {
        body.paymentDueDays = paymentDays;
    }
    body.cutOffDayPurchaseCycle = value.purchaseCycle;
    return body;
}

export function buildUpdateBody(value: AccountFormValue, original: Account): UpdateAccountBody {
    const body: UpdateAccountBody = { name: value.name.trim() };
    if (!isCredit(original.type)) {
        return body;
    }
    const limit = parseMoney(value.limit);
    if (limit !== null && limit !== original.creditLimitInCents) {
        body.creditLimitInCents = limit;
    }
    const cutOff = parseIntegerInRange(value.cutOffDay, CUT_OFF_RANGE.min, CUT_OFF_RANGE.max);
    if (cutOff !== null && cutOff !== original.cutOffDay) {
        body.cutOffDay = cutOff;
    }
    const paymentDays =
        value.paymentDueDays.trim() === ""
            ? null
            : parseIntegerInRange(value.paymentDueDays, PAYMENT_DAYS_RANGE.min, PAYMENT_DAYS_RANGE.max);
    const paymentChanged =
        value.paymentDueDays.trim() === ""
            ? original.paymentDueDays !== null
            : paymentDays !== null && paymentDays !== original.paymentDueDays;
    if (paymentChanged) {
        body.paymentDueDays = paymentDays;
    }
    if (value.purchaseCycle !== (original.cutOffDayPurchaseCycle ?? "NEXT")) {
        body.cutOffDayPurchaseCycle = value.purchaseCycle;
    }
    return body;
}

export function hasChanges(value: AccountFormValue, original: Account): boolean {
    return Object.keys(buildUpdateBody(value, original)).length > 1 || value.name.trim() !== original.name;
}
