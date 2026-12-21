import { CARD_DATE_TEXTS } from "../card-dates-texts";
import {
    allAlerts,
    cardPaymentStatement,
    describeDue,
    groupDebtItems,
    paymentLink,
    usagePercentOf,
    ALERT_DAYS,
    type AlertLink,
    type DashboardAlert,
    type DashboardCard,
    type DashboardSummary,
    type DayFormat,
    type DueView,
    type UpcomingKind,
    type UpcomingRow,
    type WindowDays,
} from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { upcomingIncomplete } from "./owes-month";

export type AgendaKind = UpcomingKind | "CUTOFF";
export type AgendaEmphasis = "primary" | "secondary" | "link";

export const CUTOFF_AMOUNT_LIMIT = 4;

export interface AgendaAction {
    label: string;
    commands: AlertLink["commands"];
    queryParams?: Readonly<Record<string, string>>;
    context: string;
    emphasis: AgendaEmphasis;
}

export interface CutoffAmount {
    amountInCents: number;
    estimated: boolean;
}

export interface AgendaRow {
    key: string;
    kind: AgendaKind;
    dueDate: string | null;
    days: number | null;
    overdue: boolean;
    urgent: boolean;
    due: DueView | null;
    title: string;
    support: string | null;
    amountInCents: number | null;
    estimated: boolean;
    link: readonly string[] | null;
    action: AgendaAction | null;
}

export interface Agenda {
    rows: AgendaRow[];
    notices: DashboardAlert[];
    noticeCount: number;
    incomplete: boolean;
}

const KIND_ORDER: Record<AgendaKind, number> = {
    CARD_PAYMENT: 0,
    RECURRING_PAYMENT: 1,
    INSTALLMENT: 2,
    CUTOFF: 3,
    DEBT: 4,
};
const NO_DATE = "9999-12-31";

function inWindow(card: DashboardCard, days: number): boolean {
    return (
        card.nextCutOffDate !== null &&
        card.daysUntilCutOff !== null &&
        card.daysUntilCutOff >= 0 &&
        card.daysUntilCutOff <= days
    );
}

// Las cuatro tarjetas con el corte más cercano de la ventana son las únicas que piden su importe al ciclo.
export function cutoffTargets(summary: DashboardSummary, days: number, limit = CUTOFF_AMOUNT_LIMIT): string[] {
    return summary.owes.cards
        .filter((card) => inWindow(card, days))
        .sort((a, b) => (a.daysUntilCutOff ?? 0) - (b.daysUntilCutOff ?? 0) || a.name.localeCompare(b.name, "es"))
        .slice(0, limit)
        .map((card) => card.accountId);
}

function paymentSupport(row: UpcomingRow, summary: DashboardSummary, formatDay: DayFormat): string | null {
    const parts: string[] = [];
    if (row.kind === "CARD_PAYMENT") {
        const card = summary.owes.cards.find((candidate) => candidate.accountId === row.sourceId);
        if (card !== undefined && row.dueDate !== null) {
            const statement = cardPaymentStatement(card, row.dueDate, summary.today);
            if (statement !== null) {
                const cutOff = formatDay(statement.cutOff);
                parts.push(
                    statement.closed
                        ? CARD_DATE_TEXTS.closedStateLabel(cutOff)
                        : CARD_DATE_TEXTS.openStateLabel(cutOff),
                );
            }
        }
    } else if (row.accountName) {
        parts.push(row.accountName);
    }
    if (row.installmentNumber !== null && row.totalInstallments !== null) {
        parts.push(DASHBOARD_TEXTS.installmentNumber(row.installmentNumber, row.totalInstallments));
    }
    if (row.payments !== null) {
        parts.push(DASHBOARD_TEXTS.debtPayments(row.payments));
    }
    return parts.length > 0 ? parts.join(" · ") : null;
}

function paymentRow(row: UpcomingRow, summary: DashboardSummary, canWrite: boolean, formatDay: DayFormat): AgendaRow {
    const days = row.daysUntilDue;
    const urgent = row.overdue || (days !== null && days <= ALERT_DAYS);
    const sourceId = row.sourceId ?? row.recurringId;
    const link =
        canWrite && sourceId !== null && row.kind === "RECURRING_PAYMENT" && row.firstOfPayment
            ? paymentLink(
                  {
                      kind: row.kind,
                      sourceId,
                      description: row.title,
                      dueDate: row.dueDate,
                      accountName: row.accountName,
                  },
                  canWrite,
              )
            : undefined;
    return {
        key: row.key,
        kind: row.kind,
        dueDate: row.dueDate,
        days,
        overdue: row.overdue,
        urgent,
        due: describeDue(days),
        title: row.title,
        support: paymentSupport(row, summary, formatDay),
        amountInCents: row.amountInCents,
        estimated: false,
        link:
            row.sourceId !== null
                ? ["/cuentas", row.sourceId]
                : row.recurringId !== null
                  ? ["/pagos-recurrentes", row.recurringId]
                  : null,
        action: link
            ? {
                  label: link.label,
                  commands: link.commands,
                  queryParams: link.queryParams,
                  context: link.context,
                  emphasis: urgent ? "primary" : "secondary",
              }
            : null,
    };
}

function cutoffRow(card: DashboardCard, formatDay: DayFormat, amount: CutoffAmount | undefined): AgendaRow {
    const days = card.daysUntilCutOff;
    const date = card.nextCutOffDate ?? "";
    return {
        key: `CUTOFF:${card.accountId}`,
        kind: "CUTOFF",
        dueDate: date,
        days,
        overdue: false,
        urgent: days !== null && days <= ALERT_DAYS,
        due: describeDue(days),
        title: DASHBOARD_TEXTS.agendaCutoffTitle(card.name),
        support: DASHBOARD_TEXTS.agendaCutoffSupport(
            formatDay(date),
            usagePercentOf(card.totalDebtInCents, card.creditLimitInCents),
        ),
        amountInCents: amount?.amountInCents ?? null,
        estimated: amount?.estimated ?? false,
        link: ["/cuentas", card.accountId],
        action: {
            label: DASHBOARD_TEXTS.alertViewCycle,
            commands: ["/cuentas", card.accountId],
            context: card.name,
            emphasis: "link",
        },
    };
}

export function buildAgenda(
    summary: DashboardSummary,
    days: WindowDays,
    canWrite: boolean,
    formatDay: DayFormat,
    amounts: ReadonlyMap<string, CutoffAmount> = new Map(),
): Agenda {
    const rows = [
        ...groupDebtItems(summary.upcoming.items).map((row) => paymentRow(row, summary, canWrite, formatDay)),
        ...summary.owes.cards
            .filter((card) => inWindow(card, days))
            .map((card) => cutoffRow(card, formatDay, amounts.get(card.accountId))),
    ]
        .map((row, index) => ({ row, index }))
        .sort(
            (a, b) =>
                (a.row.dueDate ?? NO_DATE).localeCompare(b.row.dueDate ?? NO_DATE) ||
                KIND_ORDER[a.row.kind] - KIND_ORDER[b.row.kind] ||
                a.index - b.index,
        )
        .map(({ row }) => row);
    const alerts = allAlerts(summary, canWrite, formatDay);
    return {
        rows,
        notices: alerts.filter((alert) => alert.id === "overdue" || alert.id === "stale"),
        noticeCount: alerts.length,
        incomplete: upcomingIncomplete(summary.upcoming, summary.today, days),
    };
}
