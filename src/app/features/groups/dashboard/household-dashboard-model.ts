import type { components } from "@app/core/api";
import type { DebtPayment, DirectBalance, NetBalance, PlanRow } from "@app/core/balances";
import { planRows } from "@app/core/balances";
import { progressState, type ProgressState } from "@app/core/budgets";
import { categoryIcon, resolvedName } from "@app/core/categories";
import { myShareOf, othersShareOf } from "@app/core/group-expenses";
import { planAction, type ActionContext } from "@app/core/settlements";
import {
    formatCurrency,
    formatDate,
    formatLocale,
    formatMoney,
    formatRate,
    isMonth,
    monthLabel,
    shiftMonth,
} from "@app/shared";
import { DASHBOARD_PANEL_TEXTS as TEXTS } from "./dashboard-texts";

export type Expense = components["schemas"]["Expense"];
export type ExpensePage = components["schemas"]["ExpensePage"];
export type BudgetReport = components["schemas"]["BudgetReport"]["data"];
export type BudgetRow = BudgetReport["rows"][number];
export type ShoppingListPage = components["schemas"]["ShoppingListPage"];
export type InvestmentPage = components["schemas"]["InvestmentPage"];

export const MONTHS_OFFERED = 12;
export const RECENT_EXPENSES = 5;
export const PLAN_LIMIT = 3;
export const BUDGET_LIMIT = 3;
export const AVATAR_LIMIT = 8;

export interface MonthOption {
    value: string;
    label: string;
}

function capitalize(text: string): string {
    return `${text.charAt(0).toLocaleUpperCase(formatLocale())}${text.slice(1)}`;
}

export function monthName(month: string): string {
    return monthLabel(month).split(/\s/)[0] ?? month;
}

export function monthTitle(month: string): string {
    return `${capitalize(monthName(month))} ${month.slice(0, 4)}`;
}

export function monthOptions(current: string): MonthOption[] {
    return Array.from({ length: MONTHS_OFFERED }, (_, index) => {
        const value = shiftMonth(current, -index);
        return { value, label: monthTitle(value) };
    });
}

export function resolveMonth(param: string | null, current: string): string {
    const oldest = shiftMonth(current, 1 - MONTHS_OFFERED);
    return isMonth(param) && param >= oldest && param <= current ? param : current;
}

export type NetTone = "credit" | "debit" | "even" | "none";

export interface NetView {
    tone: NetTone;
    value: string;
    note: string;
    icon: string;
}

export function netView(nets: readonly NetBalance[], myId: string | null): NetView {
    const mine = nets.find((item) => item.userId === myId);
    if (mine === undefined) {
        return { tone: "none", value: TEXTS.netUnavailable, note: TEXTS.netNone, icon: "trending_flat" };
    }
    const cents = mine.netInCents;
    if (cents > 0) {
        return {
            tone: "credit",
            value: formatMoney(cents, { sign: "always" }),
            note: TEXTS.netCredit,
            icon: "trending_up",
        };
    }
    if (cents < 0) {
        return { tone: "debit", value: formatMoney(cents), note: TEXTS.netDebit, icon: "trending_down" };
    }
    return { tone: "even", value: formatMoney(0), note: TEXTS.netEven, icon: "trending_flat" };
}

export interface ShareView {
    text: string;
    tone: "credit" | "neutral";
}

export function shareView(expense: Expense, myId: string | null): ShareView {
    if (myId !== null && expense.paidBy === myId) {
        return { text: TEXTS.owedToYou(formatMoney(othersShareOf(expense, myId))), tone: "credit" };
    }
    const mine = myShareOf(expense, myId);
    return mine === null
        ? { text: TEXTS.notParticipating, tone: "neutral" }
        : { text: TEXTS.yourShare(formatMoney(mine)), tone: "neutral" };
}

export interface ExpenseView {
    id: string;
    icon: string;
    title: string;
    meta: string;
    amount: string;
    share: ShareView;
}

export interface ViewContext {
    myId: string | null;
    now: Date;
    timeZone: string | undefined;
    nameOf: (userId: string) => string;
}

export function expenseView(expense: Expense, ctx: ViewContext): ExpenseView {
    const day = formatDate(expense.date, { now: ctx.now, timeZone: ctx.timeZone }, "day");
    const category = resolvedName(expense.categoryName);
    return {
        id: expense.id,
        icon: categoryIcon(expense.categoryId),
        title: expense.description,
        meta: [TEXTS.paidBy(ctx.nameOf(expense.paidBy)), day, ...(category === null ? [] : [category])].join(" · "),
        amount: formatMoney(expense.amountInCents),
        share: shareView(expense, ctx.myId),
    };
}

export interface PlanView {
    key: string;
    pair: string;
    amount: string;
    mine: boolean;
    settle: { de: string; a: string; monto: number } | null;
}

export function planViews(
    plan: readonly DebtPayment[],
    direct: readonly DirectBalance[] | null,
    ctx: ActionContext,
    nameOf: (userId: string) => string,
): PlanView[] {
    return planRows(plan, direct)
        .slice(0, PLAN_LIMIT)
        .map((row: PlanRow) => {
            const { debtorId, creditorId, amountInCents } = row.payment;
            const action = planAction(row, ctx);
            return {
                key: `${debtorId}|${creditorId}`,
                pair: TEXTS.pair(nameOf(debtorId), nameOf(creditorId)),
                amount: formatMoney(amountInCents),
                mine: ctx.me !== null && creditorId === ctx.me,
                settle: action.kind === "settle" ? { de: debtorId, a: creditorId, monto: action.amountInCents } : null,
            };
        });
}

const wholeFormats = new Map<string, Intl.NumberFormat>();

// Los presupuestos se muestran sin centavos; se trunca para no dar por alcanzado un límite que no lo está.
export function wholeMoney(cents: number): string {
    const locale = formatLocale();
    const currency = formatCurrency();
    const key = `${locale}|${currency}`;
    let found = wholeFormats.get(key);
    if (!found) {
        found = new Intl.NumberFormat(locale, {
            style: "currency",
            currency,
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
        });
        wholeFormats.set(key, found);
    }
    return found.format(Math.trunc(cents / 100));
}

// Nunca 100 % sin estarlo ni 100 % o menos estando excedido.
export function wholePercent(value: number, exceeded: boolean): string {
    return `${String(exceeded ? Math.ceil(value) : Math.floor(value))}%`;
}

export type BudgetTotalView =
    { kind: "none" } | { kind: "budget"; limit: string; percent: string; value: number; state: ProgressState };

export function budgetTotalView(report: BudgetReport): BudgetTotalView {
    const { limitInCents, consumedInCents, usedPercent } = report.totals;
    if (report.rows.length === 0 || usedPercent === null) {
        return { kind: "none" };
    }
    const exceeded = consumedInCents > limitInCents;
    return {
        kind: "budget",
        limit: formatMoney(limitInCents),
        percent: wholePercent(usedPercent, exceeded),
        value: usedPercent,
        state: progressState({ usedPercent, exceeded }),
    };
}

export interface BudgetView {
    id: string;
    name: string;
    amounts: string;
    percent: string;
    value: number;
    state: ProgressState;
}

export function budgetViews(rows: readonly BudgetRow[]): BudgetView[] {
    return [...rows]
        .sort((a, b) => b.usedPercent - a.usedPercent)
        .slice(0, BUDGET_LIMIT)
        .map((row) => ({
            id: row.budgetId,
            name: resolvedName(row.categoryName) ?? "Sin nombre",
            amounts: TEXTS.budgetAmounts(wholeMoney(row.consumedInCents), wholeMoney(row.limitInCents)),
            percent: wholePercent(row.usedPercent, row.exceeded),
            value: row.usedPercent,
            state: progressState(row),
        }));
}

export interface LoansSummary {
    count: number;
    remainingInCents: number;
}

export interface ListsSummary {
    open: number;
    pending: number;
}

export function listsSummary(page: ShoppingListPage): ListsSummary {
    return {
        open: page.total,
        pending: page.data.reduce((sum, list) => sum + list.itemCount - list.purchasedCount, 0),
    };
}

export interface InvestmentsSummary {
    count: number;
    name: string | null;
    valueInCents: number;
    expectedRate: number | null;
}

// El rendimiento esperado se pondera por lo aportado y solo entre las inversiones que lo declaran.
function expectedRate(items: InvestmentPage["data"]): number | null {
    const rated = items.flatMap(({ expectedReturn, investedInCents }) =>
        expectedReturn === null ? [] : [{ rate: expectedReturn, weight: investedInCents }],
    );
    if (rated.length === 0) {
        return null;
    }
    const total = rated.reduce((sum, item) => sum + item.weight, 0);
    // Sin aportes todavía no hay con qué ponderar: todas pesan igual.
    return total > 0
        ? rated.reduce((sum, item) => sum + item.rate * item.weight, 0) / total
        : rated.reduce((sum, item) => sum + item.rate, 0) / rated.length;
}

export function investmentsSummary(page: InvestmentPage): InvestmentsSummary {
    return {
        count: page.total,
        name: page.total === 1 ? (page.data[0]?.name ?? null) : null,
        valueInCents: page.data.reduce((sum, item) => sum + item.investedInCents + item.totalReturnInCents, 0),
        expectedRate: expectedRate(page.data),
    };
}

export interface ActivitySummary {
    today: number;
    lastAt: string | null;
}

const MINUTE_MS = 60_000;

export function ago(instant: string, now: Date): string {
    const minutes = Math.floor((now.getTime() - new Date(instant).getTime()) / MINUTE_MS);
    const format = new Intl.RelativeTimeFormat("es-MX", { style: "short" });
    if (minutes < 1) {
        return TEXTS.justNow;
    }
    if (minutes < 60) {
        return format.format(-minutes, "minute");
    }
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? format.format(-hours, "hour") : format.format(-Math.floor(hours / 24), "day");
}

export function listsLine({ open, pending }: ListsSummary): string {
    return open === 0 ? TEXTS.noLists : TEXTS.listsLine(open, pending);
}

export function loansLine({ count, remainingInCents }: LoansSummary): string {
    return count === 0 ? TEXTS.noLoans : TEXTS.loansLine(count, formatMoney(remainingInCents));
}

export function investmentsLine({ count, valueInCents, expectedRate }: InvestmentsSummary): string {
    if (count === 0) {
        return TEXTS.noInvestments;
    }
    const value = formatMoney(valueInCents);
    if (expectedRate === null) {
        return value;
    }
    return TEXTS.investmentsLine(value, `${expectedRate > 0 ? "+" : ""}${formatRate(expectedRate)}%`);
}

export function activityLine({ today, lastAt }: ActivitySummary, now: Date): string {
    return lastAt === null ? TEXTS.noActivity : TEXTS.activityLine(today, ago(lastAt, now));
}
