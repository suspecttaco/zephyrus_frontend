import type { components } from "@app/core/api";
import { centsToInput, parseMoney, type BadgeTone } from "@app/shared";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { statementOf, type StatementSource } from "./statement-payable";

export type Account = components["schemas"]["Account"];
export type AccountSummary = components["schemas"]["AccountSummary"];
export type PendingInstallment = components["schemas"]["PendingInstallment"];
export type CreateAccountBody = components["schemas"]["CreateAccountRequest"];
export type UpdateAccountBody = components["schemas"]["UpdateAccountRequest"];
export type AccountType = Account["type"];
export type PurchaseCycle = "NEXT" | "CLOSING";

export const ACCOUNT_TYPES: readonly AccountType[] = ["CREDIT", "DEBIT", "CASH"];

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
    return [...items].sort(compareByName);
}

export interface OrderableAccount {
    id: string;
    name: string;
    type: AccountType;
    debtInCents?: number;
}

export interface UrgencyInput extends Partial<StatementSource> {
    currentPaymentDueDate?: string | null;
    nextPaymentDueDate?: string | null;
}

export interface AccountGroup<T extends OrderableAccount = OrderableAccount> {
    type: AccountType;
    accounts: T[];
}

export function paymentDeadlineOf(input: UrgencyInput | undefined): string | null {
    const statement = statementOf(input);
    if (statement === null) {
        return input?.currentPaymentDueDate ?? input?.nextPaymentDueDate ?? null;
    }
    return (statement.payableInCents > 0 ? statement.dueDate : null) ?? input?.nextPaymentDueDate ?? null;
}

function compareByName(a: { name: string }, b: { name: string }): number {
    return a.name.localeCompare(b.name, "es-MX");
}

function byNameThenId(a: OrderableAccount, b: OrderableAccount): number {
    return compareByName(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function compareAccounts(
    urgency?: ReadonlyMap<string, UrgencyInput>,
): (a: OrderableAccount, b: OrderableAccount) => number {
    return (a, b) => {
        const byType = ACCOUNT_TYPES.indexOf(a.type) - ACCOUNT_TYPES.indexOf(b.type);
        if (byType !== 0 || !isCredit(a.type)) {
            return byType || byNameThenId(a, b);
        }
        if (urgency === undefined) {
            return (b.debtInCents ?? 0) - (a.debtInCents ?? 0) || byNameThenId(a, b);
        }
        const dueA = paymentDeadlineOf(urgency.get(a.id));
        const dueB = paymentDeadlineOf(urgency.get(b.id));
        if (dueA !== dueB) {
            if (dueA === null) {
                return 1;
            }
            if (dueB === null) {
                return -1;
            }
            return dueA < dueB ? -1 : 1;
        }
        return byNameThenId(a, b);
    };
}

export function groupAccounts<T extends OrderableAccount>(
    items: readonly T[],
    urgency?: ReadonlyMap<string, UrgencyInput>,
): AccountGroup<T>[] {
    const sorted = [...items].sort(compareAccounts(urgency));
    return ACCOUNT_TYPES.map((type) => ({ type, accounts: sorted.filter((item) => item.type === type) })).filter(
        (group) => group.accounts.length > 0,
    );
}

export function orderAccounts<T extends OrderableAccount>(
    items: readonly T[],
    urgency?: ReadonlyMap<string, UrgencyInput>,
): T[] {
    return groupAccounts(items, urgency).flatMap((group) => group.accounts);
}

export interface DueInput extends UrgencyInput {
    daysUntilCutOff?: number | null;
    daysUntilPaymentDue?: number | null;
    paymentDueDays?: number | null;
}

export interface DueBadge {
    text: string;
    tone: BadgeTone;
    icon: string;
}

const WARNING_DAYS = 3;

export function dueBadge(input: DueInput | undefined, debtInCents: number): DueBadge | null {
    if (input === undefined) {
        return null;
    }
    const payment = paymentBadge(input, debtInCents);
    if (payment !== null) {
        return payment;
    }
    const cutOff = input.daysUntilCutOff;
    if (cutOff != null && cutOff >= 0 && cutOff <= WARNING_DAYS) {
        return badgeFor(ACCOUNT_TEXTS.cutOffBadge(cutOff), cutOff);
    }
    return null;
}

// Con el estado de cuenta solo avisa el monto por pagar; el respaldo anterior rige cuando el backend no lo trae.
function paymentBadge(input: DueInput, debtInCents: number): DueBadge | null {
    const statement = statementOf(input);
    if (statement !== null) {
        if (statement.payableInCents <= 0 || statement.days === null) {
            return null;
        }
        return statement.days < 0
            ? { text: ACCOUNT_TEXTS.overdueBadge(-statement.days), tone: "error", icon: "error" }
            : badgeFor(ACCOUNT_TEXTS.paymentDueBadge(statement.days), statement.days);
    }
    const deadline = paymentDeadlineOf(input);
    if (debtInCents <= 0 || deadline === null) {
        return null;
    }
    const days =
        input.daysUntilPaymentDue ??
        (input.daysUntilCutOff != null && input.paymentDueDays != null
            ? input.daysUntilCutOff + input.paymentDueDays
            : null);
    return days !== null && days >= 0 ? badgeFor(ACCOUNT_TEXTS.paymentDueBadge(days), days) : null;
}

function badgeFor(text: string, days: number): DueBadge {
    const soon = days <= WARNING_DAYS;
    return { text, tone: soon ? "warning" : "neutral", icon: soon ? "notifications_active" : "event" };
}

export interface AccountTotals {
    liquidityInCents: number;
    chargedDebtInCents: number;
    availableCreditInCents: number;
    creditLimitInCents: number;
    hasCredit: boolean;
}

type TotalsSource = Pick<Account, "type" | "balanceInCents" | "availableCreditInCents" | "creditLimitInCents">;

export function accountTotals(items: readonly TotalsSource[]): AccountTotals {
    const totals: AccountTotals = {
        liquidityInCents: 0,
        chargedDebtInCents: 0,
        availableCreditInCents: 0,
        creditLimitInCents: 0,
        hasCredit: false,
    };
    for (const item of items) {
        if (isCredit(item.type)) {
            totals.hasCredit = true;
            totals.chargedDebtInCents += chargedDebt(item.balanceInCents);
            totals.availableCreditInCents += item.availableCreditInCents ?? 0;
            totals.creditLimitInCents += item.creditLimitInCents ?? 0;
        } else {
            totals.liquidityInCents += item.balanceInCents;
        }
    }
    return totals;
}

export interface SectionFigure {
    kind: "limit" | "balance";
    cents: number;
}

export function sectionFigure(group: AccountGroup<TotalsSource & OrderableAccount>): SectionFigure {
    const totals = accountTotals(group.accounts);
    return group.type === "CREDIT"
        ? { kind: "limit", cents: totals.creditLimitInCents }
        : { kind: "balance", cents: totals.liquidityInCents };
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
