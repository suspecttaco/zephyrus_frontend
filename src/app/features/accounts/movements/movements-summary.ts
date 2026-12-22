import type { MovementTotals } from "./movement-model";
import { MOVEMENT_TEXTS } from "./movements-texts";

export interface SummaryMetric {
    id: "income" | "expense" | "net" | "transfer";
    label: string;
    cents: number;
    count: number | null;
    note: string | null;
    highlighted: boolean;
    tone: string;
    sign: "always" | "auto";
}

export function summaryMetrics(totals: MovementTotals): SummaryMetric[] {
    return [
        {
            id: "income",
            label: MOVEMENT_TEXTS.totalsIncome,
            cents: totals.incomeInCents,
            count: totals.incomeCount,
            note: null,
            highlighted: true,
            tone: "text-on-primary-container",
            sign: "auto",
        },
        {
            id: "expense",
            label: MOVEMENT_TEXTS.totalsExpense,
            cents: totals.expenseInCents,
            count: totals.expenseCount,
            note: null,
            highlighted: false,
            tone: "text-error",
            sign: "auto",
        },
        {
            id: "net",
            label: MOVEMENT_TEXTS.netBalance,
            cents: totals.netInCents,
            count: null,
            note: MOVEMENT_TEXTS.netNote,
            highlighted: false,
            tone: totals.netInCents < 0 ? "text-error" : "text-success",
            sign: "always",
        },
        {
            id: "transfer",
            label: MOVEMENT_TEXTS.totalsTransfer,
            cents: totals.transferInCents,
            count: totals.transferCount,
            note: null,
            highlighted: false,
            tone: "text-on-surface",
            sign: "auto",
        },
    ];
}
