import type { ApiError, components } from "@app/core/api";
import { civilNoonIso, formatDate, parseMoney, todayCivil, type BadgeTone } from "@app/shared";
import { chargedDebt, isCredit, sortByName, usagePercent, type Account, type AccountSummary } from "../account-model";
import { cardDates, type CardDates } from "../card-dates";
import { ALERT_DAYS, describeDue, type DueView } from "../dashboard/dashboard-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

export type CardCutoff = components["schemas"]["CardCutoff"];
export type StatementCycleView = components["schemas"]["StatementCycleView"];
export type CycleMovement = components["schemas"]["CycleMovement"];
export type ProjectedItem = components["schemas"]["ProjectedItem"];
export type CycleTotals = components["schemas"]["CycleTotals"];
export type CardPayment = components["schemas"]["CardPayment"];
export type CardPaymentPage = components["schemas"]["CardPaymentPage"];
export type CardPaymentResult = components["schemas"]["CardPaymentResult"];
export type CreateCardPaymentBody = components["schemas"]["CardPaymentRequest"];
export type CycleStatus = StatementCycleView["cycle"]["status"];
export type Posting = CycleMovement["posting"];

export const CYCLE_PAGE_SIZE = 20;

export interface RowBadge {
    text: string;
    tone: Exclude<BadgeTone, "error">;
    icon?: string;
}

export interface CutoffRow {
    id: string;
    name: string;
    cutOffDay: number;
    nextCutOffDate: string;
    daysUntilCutOff: number;
    chargedInCents: number;
    favorInCents: number;
    installmentsDueInCents: number;
    usage: number;
    paymentDueDays: number | null;
    dates: CardDates;
}

export interface NoCutRow {
    id: string;
    name: string;
    chargedInCents: number;
}

export interface CutoffRows {
    timeline: CutoffRow[];
    noCut: NoCutRow[];
}

export function buildCutoffRows(
    cutoffs: readonly CardCutoff[],
    accounts: readonly Account[] | null,
    today: string,
): CutoffRows {
    const timeline = cutoffs
        .filter((cutoff) => isCredit(cutoff.type))
        .map((cutoff): CutoffRow => {
            return {
                id: cutoff.accountId,
                name: cutoff.name,
                cutOffDay: cutoff.cutOffDay,
                nextCutOffDate: cutoff.nextCutOffDate,
                daysUntilCutOff: cutoff.daysUntilCutOff,
                chargedInCents: chargedDebt(cutoff.balanceInCents),
                favorInCents: Math.max(-cutoff.balanceInCents, 0),
                installmentsDueInCents: cutoff.installmentsDueAtCutOffInCents,
                usage: usagePercent(cutoff.creditLimitInCents, cutoff.availableCreditInCents),
                paymentDueDays: cutoff.paymentDueDays,
                dates: cardDates(cutoff, today),
            };
        });
    const withCutoff = new Set(cutoffs.map((cutoff) => cutoff.accountId));
    const noCut = sortByName(
        (accounts ?? []).filter((account) => isCredit(account.type) && !withCutoff.has(account.id)),
    ).map((account) => ({
        id: account.id,
        name: account.name,
        chargedInCents: chargedDebt(account.balanceInCents),
    }));
    return { timeline, noCut };
}

export interface DaysBadge {
    text: string;
    tone: BadgeTone;
    icon: string;
}

export function cutOffBadge(days: number): DaysBadge {
    const text =
        days === 0
            ? CUTOFF_TEXTS.cutOffToday
            : days === 1
              ? CUTOFF_TEXTS.cutOffTomorrow
              : CUTOFF_TEXTS.cutOffInDays(days);
    return days <= ALERT_DAYS
        ? { text, tone: "warning", icon: "notifications_active" }
        : { text, tone: "neutral", icon: "event" };
}

export interface DatePair {
    kind: "closed" | "open";
    cutOff: string;
    dueDate: string;
    due: DueView | null;
}

// El pago pendiente del estado cerrado va primero: es lo que se debe pagar ya; el ciclo abierto le sigue.
export function datePairs(dates: CardDates): DatePair[] {
    const pairs: DatePair[] = [];
    if (dates.pending) {
        pairs.push({
            kind: "closed",
            cutOff: dates.pending.statementCutOff,
            dueDate: dates.pending.dueDate,
            due: describeDue(dates.pending.days),
        });
    }
    if (dates.open) {
        pairs.push({
            kind: "open",
            cutOff: dates.open.cutOff,
            dueDate: dates.open.dueDate,
            due: describeDue(dates.open.days),
        });
    }
    return pairs;
}

export function canPayRow(row: { chargedInCents: number }): boolean {
    return row.chargedInCents > 0;
}

export interface StatusMeta {
    label: string;
    tone: BadgeTone;
    icon: string;
}

export function cycleStatusMeta(status: CycleStatus): StatusMeta {
    switch (status) {
        case "CLOSED":
            return { label: CUTOFF_TEXTS.statusClosed, tone: "neutral", icon: "lock" };
        case "CURRENT":
            return { label: CUTOFF_TEXTS.statusCurrent, tone: "info", icon: "schedule" };
        case "FUTURE":
            return { label: CUTOFF_TEXTS.statusFuture, tone: "warning", icon: "upcoming" };
    }
}

export interface CycleNav {
    previous: string | null;
    next: string | null;
}

export function cycleNav(view: Pick<StatementCycleView, "previous" | "next">): CycleNav {
    return { previous: view.previous?.cutOffDate ?? null, next: view.next?.cutOffDate ?? null };
}

export function movementNames(data: readonly CycleMovement[]): Map<string, string> {
    const names = new Map<string, string>();
    for (const movement of data) {
        names.set(movement.accountId, movement.accountName);
        if (movement.destinationAccountId !== null && movement.destinationAccountName !== null) {
            names.set(movement.destinationAccountId, movement.destinationAccountName);
        }
    }
    return names;
}

interface DateCtx {
    now: Date;
    timeZone: string | undefined;
}

export function postingBadges(posting: Posting, ctx: DateCtx): RowBadge[] {
    const badges: RowBadge[] = [];
    if (posting.status === "IN_PROCESS") {
        badges.push({ text: CUTOFF_TEXTS.postingInProcess, tone: "warning", icon: "schedule" });
    } else if (posting.paidDate !== posting.postedDate) {
        badges.push({
            text: CUTOFF_TEXTS.postedOn(formatDate(posting.postedDate, ctx, "short")),
            tone: "info",
        });
    }
    if (posting.statement?.shiftedToNextCycle) {
        badges.push({
            text: CUTOFF_TEXTS.shiftedTo(formatDate(posting.statement.cutOffDate, ctx, "short")),
            tone: "info",
        });
    }
    return badges;
}

export interface ProjectedMeta {
    icon: string;
    label: string;
    badge: { text: string; tone: BadgeTone } | null;
    link: readonly string[] | null;
    linkText: string;
}

export function projectedMeta(item: ProjectedItem): ProjectedMeta {
    if (item.kind === "INSTALLMENT") {
        return {
            icon: "event_repeat",
            label: CUTOFF_TEXTS.installmentOf(item.installmentNumber ?? 0, item.totalInstallments ?? 0),
            badge: null,
            link: ["/tarjetas", item.sourceId],
            linkText: CUTOFF_TEXTS.viewPurchase,
        };
    }
    return {
        icon: "autorenew",
        label: CUTOFF_TEXTS.recurring,
        badge:
            item.occurrenceStatus === "OVERDUE"
                ? { text: CUTOFF_TEXTS.occurrenceOverdue, tone: "error" }
                : item.occurrenceStatus === "UPCOMING"
                  ? { text: CUTOFF_TEXTS.occurrenceUpcoming, tone: "neutral" }
                  : null,
        link: ["/pagos-recurrentes", item.sourceId],
        linkText: CUTOFF_TEXTS.viewRecurring,
    };
}

export function maxPayable(summary: Pick<AccountSummary, "balanceInCents">): number {
    return chargedDebt(summary.balanceInCents);
}

export interface PaymentPreview {
    debtAfter: number;
    originAfter: number;
}

export function paymentPreview(debt: number, originBalance: number, amount: number | null): PaymentPreview | null {
    if (amount === null || !Number.isInteger(amount) || amount <= 0 || amount > debt) {
        return null;
    }
    return { debtAfter: debt - amount, originAfter: originBalance - amount };
}

export interface PaymentFormValue {
    originId: string;
    amount: string;
    date: string;
    description: string;
}

export function buildPaymentBody(
    value: PaymentFormValue,
    now: Date,
    timeZone: string | undefined,
): CreateCardPaymentBody {
    const amountInCents = parseMoney(value.amount);
    if (amountInCents === null) {
        throw new RangeError("buildPaymentBody: monto no válido");
    }
    const body: CreateCardPaymentBody = { sourceAccountId: value.originId, amountInCents };
    const description = value.description.trim();
    if (description !== "") {
        body.description = description;
    }
    if (value.date !== todayCivil(now, timeZone)) {
        body.date = civilNoonIso(value.date, timeZone);
    }
    return body;
}

export function isUnknownResult(error: ApiError): boolean {
    return error.code === "network_error" || error.code === "unexpected_error" || error.status >= 500;
}
