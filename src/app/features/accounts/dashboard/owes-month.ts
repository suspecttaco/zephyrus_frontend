import { addCivilDays } from "@app/shared";
import type { DashboardSummary, DashboardUpcomingItem, WindowDays } from "./dashboard-model";

export const MIN_REQUEST_DAYS = 30;
export const UPCOMING_VISIBLE = 6;

export interface InstallmentCoverage {
    complete: boolean;
    throughDate: string | null;
}

export interface InstallmentsView {
    totalInCents: number;
    count: number;
    coverage: InstallmentCoverage;
}

export interface OwesMonthView {
    totalInCents: number;
    cardsInCents: number;
    householdsInCents: number;
    installments: InstallmentsView | null;
}

export interface MonthSplit {
    statementInCents: number;
    unbilledInCents: number;
    noStatementInCents: number;
    householdsInCents: number;
    ownShareInCents: number;
    owedToMeInCents: number;
    totalInCents: number;
}

export function monthEndIso(month: string): string {
    const [year, number] = month.split("-").map(Number);
    const next =
        number === 12 ? `${String(year + 1)}-01-01` : `${String(year)}-${String(number + 1).padStart(2, "0")}-01`;
    return addCivilDays(next, -1);
}

// Una ventana de 7 días no alcanza el fin de mes (a lo más 30 días): se pide al menos 30 y «Próximos pagos» filtra a lo elegido.
export function requestDays(selected: WindowDays): WindowDays {
    return selected < MIN_REQUEST_DAYS ? 30 : selected;
}

export function withinWindow(items: readonly DashboardUpcomingItem[], days: number): DashboardUpcomingItem[] {
    return items.filter((item) => item.overdue || item.dueDate === null || (item.daysUntilDue ?? 0) <= days);
}

export function windowedSummary(summary: DashboardSummary, days: number): DashboardSummary {
    return { ...summary, upcoming: { ...summary.upcoming, items: withinWindow(summary.upcoming.items, days) } };
}

export function installmentCoverage(
    upcoming: DashboardSummary["upcoming"],
    today: string,
    monthEnd: string,
): InstallmentCoverage {
    const windowEnd = addCivilDays(today, upcoming.windowDays);
    if (windowEnd < monthEnd) {
        return { complete: false, throughDate: windowEnd };
    }
    if (!upcoming.truncated) {
        return { complete: true, throughDate: null };
    }
    const last = upcoming.items.at(-1);
    if (last === undefined || last.dueDate === null) {
        return { complete: true, throughDate: null };
    }
    const through = addCivilDays(last.dueDate, -1);
    return through >= monthEnd ? { complete: true, throughDate: null } : { complete: false, throughDate: through };
}

export function upcomingIncomplete(upcoming: DashboardSummary["upcoming"], today: string, days: number): boolean {
    if (!upcoming.truncated) {
        return false;
    }
    const last = upcoming.items.at(-1);
    if (last === undefined || last.dueDate === null) {
        return false;
    }
    return addCivilDays(last.dueDate, -1) < addCivilDays(today, days);
}

export function splitUpcoming<T>(rows: readonly T[], visible = UPCOMING_VISIBLE): { shown: T[]; rest: T[] } {
    return { shown: rows.slice(0, visible), rest: rows.slice(visible) };
}

// Se suma sobre todas las tarjetas, sin filtrar por crédito usado ni por monto: así cada vista del desglose cuadra con la cabecera.
export function monthSplit(summary: DashboardSummary): MonthSplit {
    let statementInCents = 0;
    let unbilledInCents = 0;
    let noStatementInCents = 0;
    let ownShareInCents = 0;
    let owedToMeInCents = 0;
    for (const card of summary.owes.cards) {
        const due = Math.max(card.dueThisMonthInCents, 0);
        const theirs = Math.min(Math.max(card.owedToMeInCents, 0), due);
        owedToMeInCents += theirs;
        ownShareInCents += due - theirs;
        if (card.payableInCents === null) {
            noStatementInCents += due;
        } else {
            const afterCutOff = Math.min(Math.max(card.unbilledInCents ?? 0, 0), due);
            unbilledInCents += afterCutOff;
            statementInCents += due - afterCutOff;
        }
    }
    return {
        statementInCents,
        unbilledInCents,
        noStatementInCents,
        householdsInCents: summary.owes.month.householdsInCents,
        ownShareInCents,
        owedToMeInCents,
        totalInCents: summary.owes.month.totalInCents,
    };
}

function installmentsOf(summary: DashboardSummary): InstallmentsView | null {
    const monthEnd = monthEndIso(summary.month);
    const lines = summary.upcoming.items.filter(
        (item) => item.kind === "INSTALLMENT" && item.dueDate !== null && item.dueDate <= monthEnd,
    );
    if (lines.length === 0) {
        return null;
    }
    return {
        totalInCents: lines.reduce((sum, item) => sum + item.amountInCents, 0),
        count: lines.length,
        coverage: installmentCoverage(summary.upcoming, summary.today, monthEnd),
    };
}

export function buildOwesMonth(summary: DashboardSummary): OwesMonthView {
    const { month } = summary.owes;
    return {
        totalInCents: month.totalInCents,
        cardsInCents: month.cardsInCents,
        householdsInCents: month.householdsInCents,
        installments: installmentsOf(summary),
    };
}
