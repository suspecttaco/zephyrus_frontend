import type { RingSegment, RingTone } from "@app/shared";
import type { MovementTotals } from "../movements/movement-model";
import type { DashboardAccounts } from "./dashboard-model";

export function flowPercent(month: Pick<MovementTotals, "incomeInCents" | "expenseInCents">): number | null {
    return month.incomeInCents > 0 ? Math.round((month.expenseInCents / month.incomeInCents) * 100) : null;
}

export interface SpentBar {
    spentPercent: number;
    over: boolean;
}

// Sin ingresos no hay proporción: con egresos la barra queda llena de gasto, sin ellos queda vacía.
export function spentBar(month: Pick<MovementTotals, "incomeInCents" | "expenseInCents">): SpentBar {
    const percent = flowPercent(month);
    if (percent === null) {
        return month.expenseInCents > 0 ? { spentPercent: 100, over: true } : { spentPercent: 0, over: false };
    }
    return { spentPercent: Math.min(percent, 100), over: percent > 100 };
}

export function flowRingSegments(month: Pick<MovementTotals, "incomeInCents" | "expenseInCents">): RingSegment[] {
    const { spentPercent, over } = spentBar(month);
    const percent = flowPercent(month) ?? 0;
    const tone: RingTone = over ? "error" : percent >= 80 ? "warning" : "success";
    return [{ tone, value: spentPercent }];
}

export interface CreditSupport {
    usedInCents: number;
    limitInCents: number;
    percent: number | null;
}

export function creditPercentOf(accounts: Pick<DashboardAccounts, "creditUtilizationPercent">): number | null {
    return accounts.creditUtilizationPercent === null ? null : Math.round(accounts.creditUtilizationPercent);
}

export function creditSupport(
    accounts: Pick<DashboardAccounts, "creditUsedInCents" | "creditLimitInCents" | "creditUtilizationPercent">,
): CreditSupport | null {
    if (accounts.creditLimitInCents <= 0) {
        return null;
    }
    return {
        usedInCents: accounts.creditUsedInCents,
        limitInCents: accounts.creditLimitInCents,
        percent: creditPercentOf(accounts),
    };
}

export function creditRingSegments(accounts: Pick<DashboardAccounts, "creditUtilizationPercent">): RingSegment[] {
    const percent = creditPercentOf(accounts) ?? 0;
    const tone: RingTone = percent >= 90 ? "error" : percent >= 70 ? "warning" : "primary";
    return [{ tone, value: Math.min(percent, 100) }];
}

export function afterMonthOf(assetsInCents: number, dueInCents: number): number {
    return assetsInCents - dueInCents;
}

export function typeBalance(accounts: Pick<DashboardAccounts, "byType">, type: "DEBIT" | "CASH"): number {
    return accounts.byType.find((group) => group.type === type)?.balanceInCents ?? 0;
}
