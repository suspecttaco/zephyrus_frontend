import type { components } from "@app/core/api";
import { formatTime } from "@app/shared";
import { cardDates } from "../card-dates";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
import { statementOf } from "../statement-payable";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

export type DashboardSummary = components["schemas"]["DashboardSummary"];
export type DashboardAccounts = components["schemas"]["DashboardAccounts"];
export type DashboardCard = components["schemas"]["DashboardCard"];
export type DashboardHousehold = components["schemas"]["DashboardHousehold"];
export type DashboardPerson = components["schemas"]["DashboardPerson"];
export type DashboardUpcomingItem = components["schemas"]["DashboardUpcomingItem"];
export type DashboardConceptTotals = components["schemas"]["DashboardConceptTotals"];
export type DashboardConcept = DashboardConceptTotals["concept"];
export type UpcomingKind = DashboardUpcomingItem["kind"];
export type Direction = "owes" | "owed";

export const WINDOW_DAYS = [7, 30, 90] as const;
export type WindowDays = (typeof WINDOW_DAYS)[number];
export const DEFAULT_DAYS: WindowDays = 30;
export const RECENT_LIMIT = 10;
export const ALERT_DAYS = 3;
export const MAX_ALERTS = 5;

export function parseDays(value: string | null): WindowDays {
    return WINDOW_DAYS.find((days) => String(days) === value) ?? DEFAULT_DAYS;
}

export const CONCEPT_LABELS: Record<DashboardConcept, string> = DASHBOARD_TEXTS.conceptLabels;

export interface ConceptView {
    concept: DashboardConcept;
    label: string;
    cents: number;
    lineCount: number;
}

export function conceptsToShow(byConcept: readonly DashboardConceptTotals[], direction: Direction): ConceptView[] {
    return byConcept
        .map((item) => ({
            concept: item.concept,
            label: CONCEPT_LABELS[item.concept],
            cents: direction === "owes" ? item.iOweInCents : item.owedToMeInCents,
            lineCount: item.lineCount,
        }))
        .filter((item) => item.cents > 0)
        .sort((a, b) => b.cents - a.cents);
}

export type DueTone = "neutral" | "warning" | "error";

export interface DueView {
    text: string;
    tone: DueTone;
}

export function describeDue(days: number | null): DueView | null {
    if (days === null) {
        return null;
    }
    if (days < 0) {
        return { text: DASHBOARD_TEXTS.dueAgo(-days), tone: "error" };
    }
    const tone: DueTone = days <= ALERT_DAYS ? "warning" : "neutral";
    if (days === 0) {
        return { text: DASHBOARD_TEXTS.dueToday, tone };
    }
    return { text: days === 1 ? DASHBOARD_TEXTS.dueTomorrow : DASHBOARD_TEXTS.dueIn(days), tone };
}

export function dueWhen(days: number): string {
    if (days === 0) {
        return DASHBOARD_TEXTS.whenToday;
    }
    return days === 1 ? DASHBOARD_TEXTS.whenTomorrow : DASHBOARD_TEXTS.whenIn(days);
}

export interface UpcomingRow {
    key: string;
    sourceId: string | null;
    recurringId: string | null;
    firstOfPayment: boolean;
    kind: UpcomingKind;
    title: string;
    accountName: string | null;
    amountInCents: number;
    dueDate: string | null;
    daysUntilDue: number | null;
    overdue: boolean;
    installmentNumber: number | null;
    totalInstallments: number | null;
    payments: number | null;
}

// El backend entrega la deuda de hogar por pago, sin acreedor ni fecha; aquí se junta por hogar para no repetir filas idénticas.
export function groupDebtItems(items: readonly DashboardUpcomingItem[]): UpcomingRow[] {
    const rows: UpcomingRow[] = [];
    const groups = new Map<string, UpcomingRow>();
    for (const [index, item] of items.entries()) {
        if (item.kind !== "DEBT") {
            rows.push({
                key: `${item.kind}:${item.sourceId}:${item.dueDate ?? ""}:${String(index)}`,
                sourceId: item.kind === "CARD_PAYMENT" ? item.sourceId : null,
                recurringId: item.kind === "RECURRING_PAYMENT" ? item.sourceId : null,
                firstOfPayment: false,
                kind: item.kind,
                title: item.description,
                accountName: item.accountName,
                amountInCents: item.amountInCents,
                dueDate: item.dueDate,
                daysUntilDue: item.daysUntilDue,
                overdue: item.overdue,
                installmentNumber: item.installmentNumber,
                totalInstallments: item.totalInstallments,
                payments: null,
            });
            continue;
        }
        const group = groups.get(item.sourceId);
        if (group) {
            group.amountInCents += item.amountInCents;
            group.payments = (group.payments ?? 0) + 1;
        } else {
            groups.set(item.sourceId, {
                key: `DEBT:${item.sourceId}`,
                sourceId: null,
                recurringId: null,
                firstOfPayment: false,
                kind: "DEBT",
                title: DASHBOARD_TEXTS.debtGroup(item.description),
                accountName: null,
                amountInCents: item.amountInCents,
                dueDate: null,
                daysUntilDue: null,
                overdue: false,
                installmentNumber: null,
                totalInstallments: null,
                payments: 1,
            });
        }
    }
    markFirstOccurrences(rows);
    return [...rows, ...groups.values()];
}

// El backend entrega una fila por ocurrencia; solo la más antigua de cada pago recurrente es confirmable desde el tablero.
function markFirstOccurrences(rows: readonly UpcomingRow[]): void {
    const oldest = new Map<string, UpcomingRow>();
    for (const row of rows) {
        if (row.recurringId === null) {
            continue;
        }
        const current = oldest.get(row.recurringId);
        if (current === undefined || (row.dueDate ?? "") < (current.dueDate ?? "")) {
            oldest.set(row.recurringId, row);
        }
    }
    for (const row of oldest.values()) {
        row.firstOfPayment = true;
    }
}

export type AlertVariant = "error" | "warning" | "info";

export interface AlertLink {
    commands: readonly string[];
    label: string;
    context: string;
    queryParams?: Readonly<Record<string, string>>;
}

export interface DashboardAlert {
    id: string;
    variant: AlertVariant;
    text: string;
    days: number;
    link?: AlertLink;
}

export interface AlertList {
    shown: DashboardAlert[];
    hidden: number;
}

const WITHOUT_DAYS = Number.MAX_SAFE_INTEGER;
const PRIORITY: Record<AlertVariant, number> = { error: 0, warning: 1, info: 2 };

type LinkSource = Pick<DashboardUpcomingItem, "kind" | "sourceId" | "description" | "dueDate" | "accountName">;

function recurringLink(item: LinkSource, canWrite: boolean): AlertLink {
    const context = item.description;
    return canWrite
        ? {
              commands: ["/pagos-recurrentes", item.sourceId, "confirmar"],
              label: DASHBOARD_TEXTS.alertConfirm,
              context,
              queryParams:
                  item.dueDate === null ? { origen: "inicio" } : { ocurrencia: item.dueDate, origen: "inicio" },
          }
        : { commands: ["/pagos-recurrentes", item.sourceId], label: DASHBOARD_TEXTS.alertViewPayment, context };
}

export function paymentLink(item: LinkSource, canWrite: boolean): AlertLink | undefined {
    if (item.kind === "RECURRING_PAYMENT") {
        return recurringLink(item, canWrite);
    }
    if (item.kind !== "CARD_PAYMENT") {
        return undefined;
    }
    const context = item.accountName ?? item.description;
    return canWrite
        ? {
              commands: ["/cortes", item.sourceId, "pagar"],
              label: DASHBOARD_TEXTS.alertPay,
              context,
              queryParams: { origen: "inicio" },
          }
        : { commands: ["/cuentas", item.sourceId], label: DASHBOARD_TEXTS.alertViewCutoffs, context };
}

export type DayFormat = (iso: string) => string;

export interface CardPaymentStatement {
    cutOff: string;
    closed: boolean;
}

// Con estado, el pago de tarjeta es siempre el del estado cerrado; solo sin estado rige la derivación por ciclos.
export function cardPaymentStatement(card: DashboardCard, dueDate: string, today: string): CardPaymentStatement | null {
    const dates = cardDates(card, today);
    if (dates.pending?.dueDate === dueDate) {
        return { cutOff: dates.pending.statementCutOff, closed: true };
    }
    return statementOf(card) === null && dates.open?.dueDate === dueDate
        ? { cutOff: dates.open.cutOff, closed: false }
        : null;
}

function cardPaymentText(
    item: DashboardUpcomingItem,
    summary: DashboardSummary,
    when: string,
    formatDay: DayFormat | undefined,
): string | null {
    const card = summary.owes.cards.find((candidate) => candidate.accountId === item.sourceId);
    if (card === undefined || formatDay === undefined || item.dueDate === null) {
        return null;
    }
    const statement = cardPaymentStatement(card, item.dueDate, summary.today);
    if (statement === null) {
        return null;
    }
    const cutOff = formatDay(statement.cutOff);
    return DASHBOARD_TEXTS.alertCardPayment(
        item.accountName ?? item.description,
        statement.closed ? CARD_DATE_TEXTS.closedState(cutOff) : CARD_DATE_TEXTS.openState(cutOff),
        when,
    );
}

export function allAlerts(summary: DashboardSummary, canWrite = false, formatDay?: DayFormat): DashboardAlert[] {
    const alerts: DashboardAlert[] = [];
    const items = summary.upcoming.items;
    const overdue = items.filter((item) => item.overdue).length;
    if (overdue > 0) {
        alerts.push({
            id: "overdue",
            variant: "error",
            text: DASHBOARD_TEXTS.alertOverdue(overdue),
            days: -WITHOUT_DAYS,
        });
    }
    for (const [index, item] of items.entries()) {
        const days = item.daysUntilDue;
        if (!item.overdue && days !== null && days >= 0 && days <= ALERT_DAYS) {
            const when = dueWhen(days);
            alerts.push({
                id: `due:${item.kind}:${item.sourceId}:${item.dueDate ?? ""}:${String(index)}`,
                variant: "warning",
                text:
                    (item.kind === "CARD_PAYMENT" ? cardPaymentText(item, summary, when, formatDay) : null) ??
                    DASHBOARD_TEXTS.alertDue(item.description, when),
                days,
                link: paymentLink(item, canWrite),
            });
        }
    }
    for (const card of summary.owes.cards) {
        const days = card.daysUntilCutOff;
        if (days !== null && days >= 0 && days <= ALERT_DAYS) {
            alerts.push({
                id: `cutoff:${card.accountId}`,
                variant: "info",
                text: DASHBOARD_TEXTS.alertCutOff(card.name, dueWhen(days)),
                days,
                link: {
                    commands: ["/cuentas", card.accountId],
                    label: DASHBOARD_TEXTS.alertViewCycle,
                    context: card.name,
                },
            });
        }
    }
    if (!summary.reconciled) {
        alerts.push({ id: "stale", variant: "warning", text: DASHBOARD_TEXTS.alertStale, days: WITHOUT_DAYS });
    }
    return alerts
        .map((alert, index) => ({ alert, index }))
        .sort(
            (a, b) =>
                a.alert.days - b.alert.days ||
                PRIORITY[a.alert.variant] - PRIORITY[b.alert.variant] ||
                a.index - b.index,
        )
        .map(({ alert }) => alert);
}

export function buildAlerts(summary: DashboardSummary, canWrite = false, formatDay?: DayFormat): AlertList {
    const ordered = allAlerts(summary, canWrite, formatDay);
    return { shown: ordered.slice(0, MAX_ALERTS), hidden: Math.max(0, ordered.length - MAX_ALERTS) };
}

export { monthLabel } from "@app/shared";

export function formatClock(iso: string, timeZone: string | undefined): string {
    return formatTime(iso, { timeZone });
}

export function isEmptyBoard(summary: DashboardSummary): boolean {
    return (
        summary.accounts.items.length === 0 &&
        summary.owes.households.length === 0 &&
        summary.owes.persons.length === 0 &&
        summary.owed.households.length === 0 &&
        summary.owed.persons.length === 0 &&
        summary.upcoming.items.length === 0 &&
        summary.recentMovements.length === 0
    );
}

export function usagePercentOf(usedInCents: number, limitInCents: number | null): number | null {
    return limitInCents !== null && limitInCents > 0 ? Math.round((usedInCents * 100) / limitInCents) : null;
}
