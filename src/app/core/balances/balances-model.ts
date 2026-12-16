import type { components } from "@app/core/api";
import type { BadgeTone } from "@app/shared";

export type NetBalance = components["schemas"]["GroupNetBalances"]["data"][number];
export type DebtPayment = components["schemas"]["GroupDebts"]["data"][number];
export type DirectBalance = components["schemas"]["GroupBalance"]["data"][number];
export type HouseholdSummary = components["schemas"]["HouseholdSummary"]["data"];
export type MyShare = components["schemas"]["MyShareSummary"]["data"];
export type MyShareLine = components["schemas"]["MyShareLine"];
export type MyShareLinePage = components["schemas"]["MyShareLinePage"];
export type MyShareOrigin = components["schemas"]["MyShareOrigin"];
export type MyShareSourceType = components["schemas"]["MyShareSourceType"];
export type MyShareDirection = MyShareLine["direction"];
export type LineStatus = "ACTIVE" | "DISPUTED" | "SETTLED" | "PAID";

export type NetState = "credit" | "debit" | "even";

export function netState(cents: number): NetState {
    if (cents > 0) {
        return "credit";
    }
    return cents < 0 ? "debit" : "even";
}

export function sumOf(values: readonly number[]): number {
    return values.reduce((total, value) => total + value, 0);
}

export function percentOf(part: number, total: number): number {
    return total === 0 ? 0 : Math.round((part * 100) / total);
}

export type DirectMark = { kind: "full" } | { kind: "partial"; directInCents: number } | { kind: "none" };

export interface PlanRow {
    payment: DebtPayment;
    mark: DirectMark | null;
}

export function planRows(plan: readonly DebtPayment[], direct: readonly DirectBalance[] | null): PlanRow[] {
    return plan.map((payment) => {
        if (direct === null) {
            return { payment, mark: null };
        }
        const found = direct.find(
            (item) => item.debtorId === payment.debtorId && item.creditorId === payment.creditorId,
        );
        if (found === undefined || found.amountInCents <= 0) {
            return { payment, mark: { kind: "none" } };
        }
        return {
            payment,
            mark:
                found.amountInCents >= payment.amountInCents
                    ? { kind: "full" }
                    : { kind: "partial", directInCents: found.amountInCents },
        };
    });
}

export const ORIGINS: readonly MyShareOrigin[] = [
    "EXPENSE",
    "SHOPPING_LIST",
    "UTILITY",
    "HOUSEHOLD_DEBT",
    "LOAN",
    "PAYMENT",
];

export const ORIGIN_LABELS = {
    EXPENSE: "Gastos",
    SHOPPING_LIST: "Lista de compras",
    UTILITY: "Servicios",
    HOUSEHOLD_DEBT: "Deudas del hogar",
    LOAN: "Préstamos",
    PAYMENT: "Pagos",
} satisfies Record<MyShareOrigin, string>;

export const ORIGIN_ICONS = {
    EXPENSE: "payments",
    SHOPPING_LIST: "shopping_cart",
    UTILITY: "bolt",
    HOUSEHOLD_DEBT: "account_balance",
    LOAN: "trending_up",
    PAYMENT: "handshake",
} satisfies Record<MyShareOrigin, string>;

export const TYPE_LABELS = {
    expense: "Gasto",
    household_debt: "Deuda del hogar",
    loan: "Préstamo",
    loan_payment: "Abono de préstamo",
    household_debt_collection: "Cobro de deuda",
    settlement: "Liquidación",
} satisfies Record<MyShareSourceType, string>;

export const STATUS_LABELS = {
    ACTIVE: { label: "Activa", tone: "info" },
    DISPUTED: { label: "En disputa", tone: "warning" },
    SETTLED: { label: "Saldada", tone: "success" },
    PAID: { label: "Pagado", tone: "success" },
} satisfies Record<LineStatus, { label: string; tone: BadgeTone }>;

export const DIRECTION_LABELS = {
    owed_to_me: "Te deben",
    i_owe: "Debes",
} satisfies Record<MyShareDirection, string>;

export function labelOf<T extends string>(table: Readonly<Record<T, string>>, key: string, fallback = key): string {
    return Object.hasOwn(table, key) ? table[key as T] : fallback;
}

export function statusBadge(status: string): { label: string; tone: BadgeTone } {
    return Object.hasOwn(STATUS_LABELS, status)
        ? STATUS_LABELS[status as LineStatus]
        : { label: status, tone: "neutral" };
}

export interface LineSentence {
    text: string;
    tone: "credit" | "debit" | "neutral";
    sign: "+" | "−" | "";
}

export function lineSentence(line: Pick<MyShareLine, "direction" | "origin">, name: string): LineSentence {
    // Un pago ya hecho reduce una deuda: no es ni a favor ni en contra, así que no lleva signo ni color.
    if (line.origin === "PAYMENT") {
        return {
            text: line.direction === "owed_to_me" ? `Le pagaste a ${name}` : `${name} te pagó`,
            tone: "neutral",
            sign: "",
        };
    }
    if (line.direction === "owed_to_me") {
        return { text: `${name} te debe`, tone: "credit", sign: "+" };
    }
    return { text: `Le debes a ${name}`, tone: "debit", sign: "−" };
}

export function lineKey(line: Pick<MyShareLine, "type" | "refId" | "counterpartyUserId" | "direction">): string {
    return `${line.type}|${line.refId}|${line.counterpartyUserId}|${line.direction}`;
}

export function isSettlementLine(line: Pick<MyShareLine, "type">): boolean {
    return line.type === "settlement";
}
