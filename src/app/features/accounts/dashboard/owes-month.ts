import { addCivilDays } from "@app/shared";
import { cardDates, type CardDates } from "../card-dates";
import {
    conceptsToShow,
    type ConceptView,
    type DashboardCard,
    type DashboardHousehold,
    type DashboardPerson,
    type DashboardSummary,
    type DashboardUpcomingItem,
    type WindowDays,
} from "./dashboard-model";

export const MIN_REQUEST_DAYS = 30;
export const UPCOMING_VISIBLE = 6;

export type CardDateState = "closed" | "open" | "none";

export interface CardMonthRow {
    accountId: string;
    name: string;
    amountInCents: number;
    dates: CardDates;
    state: CardDateState;
    days: number | null;
}

export interface HouseholdMonthRow {
    groupId: string;
    name: string;
    amountInCents: number;
    members: DashboardHousehold["members"];
    byConcept: ConceptView[];
}

export interface InstallmentMonthLine {
    purchaseId: string;
    description: string;
    dueDate: string;
    number: number | null;
    total: number | null;
    amountInCents: number;
    overdue: boolean;
}

export interface InstallmentCardGroup {
    accountId: string | null;
    accountName: string | null;
    subtotalInCents: number;
    lines: InstallmentMonthLine[];
}

export interface InstallmentCoverage {
    complete: boolean;
    throughDate: string | null;
}

export interface InstallmentsView {
    totalInCents: number;
    count: number;
    byCard: InstallmentCardGroup[];
    coverage: InstallmentCoverage;
}

export interface OwesMonthView {
    totalInCents: number;
    cardsInCents: number;
    householdsInCents: number;
    cards: CardMonthRow[];
    outsideMonthCards: number;
    households: HouseholdMonthRow[];
    householdsTruncated: boolean;
    persons: DashboardPerson[];
    installments: InstallmentsView | null;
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

function cardRow(card: DashboardCard, today: string): CardMonthRow {
    const dates = cardDates(card, today);
    const state: CardDateState = dates.pending ? "closed" : dates.open ? "open" : "none";
    return {
        accountId: card.accountId,
        name: card.name,
        amountInCents: card.dueThisMonthInCents,
        dates,
        state,
        days: dates.pending?.days ?? dates.open?.days ?? null,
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
    const groups = new Map<string, InstallmentCardGroup>();
    for (const item of lines) {
        const key = item.accountId ?? "";
        const group = groups.get(key) ?? {
            accountId: item.accountId,
            accountName: item.accountName,
            subtotalInCents: 0,
            lines: [],
        };
        group.subtotalInCents += item.amountInCents;
        group.lines.push({
            purchaseId: item.sourceId,
            description: item.description,
            dueDate: item.dueDate ?? "",
            number: item.installmentNumber,
            total: item.totalInstallments,
            amountInCents: item.amountInCents,
            overdue: item.overdue,
        });
        groups.set(key, group);
    }
    return {
        totalInCents: lines.reduce((sum, item) => sum + item.amountInCents, 0),
        count: lines.length,
        byCard: [...groups.values()],
        coverage: installmentCoverage(summary.upcoming, summary.today, monthEnd),
    };
}

export function buildOwesMonth(summary: DashboardSummary): OwesMonthView {
    const { month, cards, households, householdsTruncated, persons } = summary.owes;
    return {
        totalInCents: month.totalInCents,
        cardsInCents: month.cardsInCents,
        householdsInCents: month.householdsInCents,
        cards: cards.filter((card) => card.dueThisMonthInCents > 0).map((card) => cardRow(card, summary.today)),
        outsideMonthCards: cards.filter((card) => card.usedCreditInCents > 0 && card.dueThisMonthInCents === 0).length,
        households: households.map((house) => ({
            groupId: house.groupId,
            name: house.name,
            amountInCents: house.iOweInCents,
            members: house.members,
            byConcept: conceptsToShow(house.byConcept, "owes"),
        })),
        householdsTruncated,
        persons,
        installments: installmentsOf(summary),
    };
}
