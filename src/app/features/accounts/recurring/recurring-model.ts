import type { components } from "@app/core/api";
import {
    addCivilDays,
    centsToInput,
    civilNoonIso,
    isCivilDate,
    parseMoney,
    todayCivil,
    type BadgeTone,
} from "@app/shared";
import { isCredit, type Account } from "../account-model";
import { describeDue, type DueView } from "../dashboard/dashboard-model";
import { postingBadges, type RowBadge } from "../cutoffs/cutoff-model";
import { RECURRING_TEXTS } from "./recurring-texts";

export type RecurringPayment = components["schemas"]["RecurringPayment"];
export type RecurringPaymentPage = components["schemas"]["RecurringPaymentPage"];
export type Occurrence = components["schemas"]["RecurringPaymentOccurrence"];
export type OccurrencePage = components["schemas"]["RecurringPaymentOccurrencePage"];
export type Confirmation = components["schemas"]["RecurringPaymentConfirmation"];
export type ConfirmBody = components["schemas"]["RecurringPaymentConfirmationRequest"];
export type PaymentBody = components["schemas"]["RecurringPaymentRequest"];
export type Posting = components["schemas"]["Posting"];
export type Frequency = RecurringPayment["frequency"];
export type OccurrenceStatus = Occurrence["status"];
export type PaymentCategory = NonNullable<RecurringPayment["category"]>;

export const FREQUENCIES: readonly Frequency[] = ["WEEKLY", "MONTHLY", "YEARLY"];
export const MAX_PAYMENTS = 100;
export const PAGE_SIZE = 20;
export const OCCURRENCES_LIMIT = 100;
export const MONTHS_AROUND = 12;
export const POSTED_MAX_DAYS = 30;
export const PROCESSING_MAX_DAYS = 10;
export const NAME_MAX = 200;
export const DESCRIPTION_MAX = 1000;
export const OVERDUE_LOOKBACK_DAYS = 92;
export const DETAIL_LOOKBACK_DAYS = 90;
export const DETAIL_SPAN_DAYS = 366;

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const DAY_MS = 86_400_000;

export interface DateWindow {
    from: string;
    to: string;
}

export interface DateCtx {
    now: Date;
    timeZone: string | undefined;
}

export function daysInMonthOf(month: number): number {
    return DAYS_IN_MONTH[month - 1] ?? 31;
}

export function payDayBounds(frequency: Frequency, month: number | null): { min: number; max: number } {
    if (frequency === "WEEKLY") {
        return { min: 1, max: 7 };
    }
    return { min: 1, max: frequency === "YEARLY" && month !== null ? daysInMonthOf(month) : 31 };
}

export function describeSchedule(payment: Pick<RecurringPayment, "frequency" | "payDay" | "payMonth">): string {
    const texts = RECURRING_TEXTS;
    if (payment.frequency === "WEEKLY") {
        return texts.scheduleWeekly(texts.weekdaysLower[payment.payDay - 1] ?? "");
    }
    if (payment.frequency === "MONTHLY") {
        return texts.scheduleMonthly(payment.payDay, payment.payDay >= 29);
    }
    const month = payment.payMonth ?? 1;
    return texts.scheduleYearly(
        payment.payDay,
        texts.monthsLower[month - 1] ?? "",
        month === 2 && payment.payDay === 29,
    );
}

export function limitReached(total: number): boolean {
    return total >= MAX_PAYMENTS;
}

export function frequencyIcon(frequency: Frequency): string {
    return frequency === "WEEKLY" ? "event_repeat" : frequency === "MONTHLY" ? "autorenew" : "calendar_month";
}

export function civilDayIndex(civil: string): number {
    const [y, m, d] = civil.split("-").map(Number);
    return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function daysUntil(date: string, today: string): number {
    return civilDayIndex(date) - civilDayIndex(today);
}

export function dueView(date: string, today: string): DueView | null {
    return describeDue(daysUntil(date, today));
}

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

function monthIndex(month: string): number {
    const [year, number] = month.split("-").map(Number);
    return year * 12 + number - 1;
}

function monthFromIndex(index: number): string {
    return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function currentMonth(today: string): string {
    return today.slice(0, 7);
}

export function isAllowedMonth(month: string, today: string): boolean {
    return MONTH_KEY.test(month) && Math.abs(monthIndex(month) - monthIndex(currentMonth(today))) <= MONTHS_AROUND;
}

export function monthWindow(month: string): DateWindow {
    return { from: `${month}-01`, to: `${monthFromIndex(monthIndex(month) + 1)}-01` };
}

export function shiftMonth(month: string, delta: number, today: string): string | null {
    const target = monthFromIndex(monthIndex(month) + delta);
    return isAllowedMonth(target, today) ? target : null;
}

export function overdueWindow(today: string): DateWindow {
    return { from: addCivilDays(today, -OVERDUE_LOOKBACK_DAYS), to: today };
}

export function detailWindow(today: string): DateWindow {
    const from = addCivilDays(today, -DETAIL_LOOKBACK_DAYS);
    return { from, to: addCivilDays(from, DETAIL_SPAN_DAYS) };
}

export function confirmWindows(today: string, requested: string | null): DateWindow[] {
    const base: DateWindow = { from: addCivilDays(today, -OVERDUE_LOOKBACK_DAYS), to: addCivilDays(today, 1) };
    if (requested !== null && requested < base.from) {
        return [base, { from: requested, to: addCivilDays(requested, 1) }];
    }
    return [base];
}

export function isConfirmable(item: Pick<Occurrence, "status" | "date">, nextDueDate: string): boolean {
    return item.status === "OVERDUE" || (item.status === "UPCOMING" && item.date === nextDueDate);
}

export function confirmableOccurrences(items: readonly Occurrence[], payment: RecurringPayment): Occurrence[] {
    const found = items.filter((item) => isConfirmable(item, payment.nextDueDate));
    const next: Occurrence = found.find((item) => item.date === payment.nextDueDate) ?? {
        paymentId: payment.id,
        name: payment.name,
        date: payment.nextDueDate,
        amountInCents: payment.amountInCents,
        accountId: payment.accountId,
        category: payment.category,
        status: "UPCOMING",
        movementId: null,
        posting: null,
    };
    const rest = found.filter((item) => item.date !== payment.nextDueDate);
    return [...rest, next].sort((a, b) => a.date.localeCompare(b.date));
}

export interface DayGroup<T> {
    date: string;
    today: boolean;
    items: T[];
}

export function groupByDay<T extends { date: string }>(items: readonly T[], today: string): DayGroup<T>[] {
    const groups: DayGroup<T>[] = [];
    for (const item of items) {
        const last = groups.at(-1);
        if (last?.date === item.date) {
            last.items.push(item);
        } else {
            groups.push({ date: item.date, today: item.date === today, items: [item] });
        }
    }
    return groups;
}

export function groupByMonth<T extends { date: string }>(items: readonly T[]): DayGroup<T>[] {
    const groups: DayGroup<T>[] = [];
    for (const item of items) {
        const month = `${item.date.slice(0, 7)}-01`;
        const last = groups.at(-1);
        if (last?.date === month) {
            last.items.push(item);
        } else {
            groups.push({ date: month, today: false, items: [item] });
        }
    }
    return groups;
}

export type StatusFilter = "todos" | "pendientes" | "confirmados";
export const STATUS_FILTERS: readonly StatusFilter[] = ["todos", "pendientes", "confirmados"];

export function applyStatusFilter<T extends { status: OccurrenceStatus }>(
    items: readonly T[],
    filter: StatusFilter,
): T[] {
    if (filter === "todos") {
        return [...items];
    }
    return items.filter((item) =>
        filter === "confirmados" ? item.status === "CONFIRMED" : item.status !== "CONFIRMED",
    );
}

export function defaultPostedDate(paidDate: string, processingDays: number): string {
    return addCivilDays(paidDate, processingDays);
}

export function postedRangeError(paidDate: string, postedDate: string): string | null {
    if (!isCivilDate(postedDate)) {
        return RECURRING_TEXTS.postedInvalid;
    }
    if (!isCivilDate(paidDate)) {
        return null;
    }
    return postedDate < paidDate || postedDate > addCivilDays(paidDate, POSTED_MAX_DAYS)
        ? RECURRING_TEXTS.postedRange
        : null;
}

export interface BalancePreview {
    kind: "balance" | "credit";
    after: number;
}

export function previewAfter(
    account: Pick<Account, "type" | "balanceInCents" | "availableCreditInCents">,
    amount: number | null,
): BalancePreview | null {
    if (amount === null || !Number.isInteger(amount) || amount <= 0) {
        return null;
    }
    return isCredit(account.type)
        ? { kind: "credit", after: (account.availableCreditInCents ?? 0) - amount }
        : { kind: "balance", after: account.balanceInCents - amount };
}

export interface PaymentFormValue {
    name: string;
    amount: string;
    frequency: Frequency;
    weekday: string;
    monthDay: number;
    month: string;
    accountId: string;
    category: string;
    processingDays: number;
    startDate: string;
}

export function emptyPaymentForm(today: string): PaymentFormValue {
    return {
        name: "",
        amount: "",
        frequency: "MONTHLY",
        weekday: "1",
        monthDay: Number(today.slice(8, 10)),
        month: String(Number(today.slice(5, 7))),
        accountId: "",
        category: "",
        processingDays: 0,
        startDate: today,
    };
}

export function paymentToFormValue(payment: RecurringPayment): PaymentFormValue {
    const weekly = payment.frequency === "WEEKLY";
    return {
        name: payment.name,
        amount: centsToInput(payment.amountInCents),
        frequency: payment.frequency,
        weekday: weekly ? String(payment.payDay) : "1",
        monthDay: weekly ? 1 : payment.payDay,
        month: payment.payMonth === null ? "1" : String(payment.payMonth),
        accountId: payment.accountId,
        category: payment.category ?? "",
        processingDays: payment.processingDays,
        startDate: payment.startDate,
    };
}

export function adjustSchedule(value: PaymentFormValue): PaymentFormValue {
    const bounds = payDayBounds(value.frequency, Number(value.month));
    const monthDay = Math.min(Math.max(value.monthDay, bounds.min), bounds.max);
    return value.frequency === "WEEKLY" || monthDay === value.monthDay ? value : { ...value, monthDay };
}

export function buildPaymentBody(value: PaymentFormValue): PaymentBody {
    const amountInCents = parseMoney(value.amount);
    if (amountInCents === null) {
        throw new RangeError("buildPaymentBody: monto no válido");
    }
    const body: PaymentBody = {
        name: value.name.trim(),
        amountInCents,
        frequency: value.frequency,
        payDay: value.frequency === "WEEKLY" ? Number(value.weekday) : value.monthDay,
        accountId: value.accountId,
        category: value.category === "" ? null : (value.category as PaymentCategory),
        processingDays: value.processingDays,
        startDate: value.startDate,
    };
    if (value.frequency === "YEARLY") {
        body.payMonth = Number(value.month);
    }
    return body;
}

export interface ConfirmFormValue {
    occurrenceDate: string;
    amount: string;
    paidDate: string;
    postedDate: string;
    description: string;
}

export function buildConfirmBody(value: ConfirmFormValue, now: Date, timeZone: string | undefined): ConfirmBody {
    const amountInCents = parseMoney(value.amount);
    if (amountInCents === null) {
        throw new RangeError("buildConfirmBody: monto no válido");
    }
    const body: ConfirmBody = {
        occurrenceDate: value.occurrenceDate,
        amountInCents,
        postedDate: value.postedDate,
    };
    if (value.paidDate !== todayCivil(now, timeZone)) {
        body.paidAt = civilNoonIso(value.paidDate, timeZone);
    }
    const description = value.description.trim();
    if (description !== "") {
        body.description = description;
    }
    return body;
}

export interface StatusBadge {
    text: string;
    tone: BadgeTone;
    icon?: string;
}

export function statusBadge(status: OccurrenceStatus): StatusBadge {
    switch (status) {
        case "CONFIRMED":
            return { text: RECURRING_TEXTS.statusConfirmed, tone: "success", icon: "check_circle" };
        case "OVERDUE":
            return { text: RECURRING_TEXTS.statusOverdue, tone: "error", icon: "error" };
        case "UPCOMING":
            return { text: RECURRING_TEXTS.statusUpcoming, tone: "neutral", icon: "schedule" };
    }
}

export function rowBadges(item: Pick<Occurrence, "status" | "posting">, ctx: DateCtx): (StatusBadge | RowBadge)[] {
    const badges: (StatusBadge | RowBadge)[] = [statusBadge(item.status)];
    if (item.status === "CONFIRMED" && item.posting !== null) {
        badges.push(...postingBadges(item.posting, ctx));
    }
    return badges;
}

export function canViewCycle(posting: Posting | null): boolean {
    return posting?.statement !== null && posting?.statement !== undefined;
}

export interface ConfirmResultView {
    amountInCents: number;
    posting: Posting;
    accountId: string;
    figures: { balanceInCents: number; availableCreditInCents: number | null } | null;
    movementId: string | null;
    occurrenceDate: string;
    recovered: boolean;
}

export function resultFromConfirmation(confirmation: Confirmation, occurrenceDate: string): ConfirmResultView {
    return {
        amountInCents: confirmation.movement.amountInCents,
        posting: confirmation.posting,
        accountId: confirmation.account.accountId,
        figures: {
            balanceInCents: confirmation.account.balanceInCents,
            availableCreditInCents: confirmation.account.availableCreditInCents,
        },
        movementId: confirmation.movement.id,
        occurrenceDate,
        recovered: false,
    };
}

export interface FixedMovementBody {
    type: components["schemas"]["Movement"]["type"];
    amountInCents: number;
    accountId: string;
    description: string;
    date: string;
    category: components["schemas"]["Movement"]["category"];
    postedDate: string;
}

export function buildFixBody(movement: components["schemas"]["Movement"], postedDate: string): FixedMovementBody {
    return {
        type: movement.type,
        amountInCents: movement.amountInCents,
        accountId: movement.accountId,
        description: movement.description,
        date: movement.date,
        category: movement.category,
        postedDate,
    };
}

export function nameOfAccount(accounts: ReadonlyMap<string, Account> | null, id: string): string {
    return accounts?.get(id)?.name ?? RECURRING_TEXTS.accountUnavailable;
}

export function accountMap(accounts: readonly Account[] | null): Map<string, Account> | null {
    return accounts === null ? null : new Map(accounts.map((account) => [account.id, account]));
}
