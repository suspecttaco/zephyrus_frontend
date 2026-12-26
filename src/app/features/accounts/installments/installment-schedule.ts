import { addCivilDays } from "@app/shared";
import type { InstallmentPurchase } from "./installment-model";

export type CalendarState = "charged" | "next" | "pending" | "advanced" | "cancelled";

export interface CalendarRow {
    number: number;
    state: CalendarState;
    date: string | null;
    amountInCents: number;
    partialInCents: number;
}

export const WINDOW_SIZE = 12;

type SchedulePurchase = Pick<
    InstallmentPurchase,
    | "totalInstallments"
    | "paidInstallments"
    | "advancedInstallments"
    | "monthlyPaymentInCents"
    | "partialPaidInCents"
    | "nextChargeAmountInCents"
    | "nextChargeDate"
    | "status"
>;

function daysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function civil(year: number, month: number, day: number): string {
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Misma regla que el backend: el corte siguiente al cargo anterior, con el día ajustado al largo del mes.
export function nextChargeAfter(day: number, previous: string): string {
    const [year, month, from] = addCivilDays(previous, 1).split("-").map(Number) as [number, number, number];
    const thisMonth = Math.min(day, daysInMonth(year, month));
    if (thisMonth >= from) {
        return civil(year, month, thisMonth);
    }
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    return civil(nextYear, nextMonth, Math.min(day, daysInMonth(nextYear, nextMonth)));
}

export type PurchaseCycle = "NEXT" | "CLOSING";

// Misma regla que el backend: con CLOSING el ciclo abre al día siguiente del corte, con NEXT el propio día del corte.
export function nextOpeningAfter(day: number, cycle: PurchaseCycle, previous: string): string {
    return cycle === "CLOSING"
        ? addCivilDays(nextChargeAfter(day, addCivilDays(previous, -1)), 1)
        : nextChargeAfter(day, previous);
}

export function buildCalendar(
    purchase: SchedulePurchase,
    cutOffDay: number | null,
    cycle: PurchaseCycle = "NEXT",
): CalendarRow[] {
    const total = purchase.totalInstallments;
    const monthly = purchase.monthlyPaymentInCents;
    const firstAdvanced = total - purchase.advancedInstallments + 1;
    const active = purchase.status === "ACTIVE";
    const day = cutOffDay ?? (purchase.nextChargeDate ? Number(purchase.nextChargeDate.slice(8, 10)) : null);
    const rule = cutOffDay === null ? "NEXT" : cycle;
    const rows: CalendarRow[] = [];
    let previousDate: string | null = null;
    for (let number = 1; number <= total; number++) {
        if (number <= purchase.paidInstallments) {
            rows.push({ number, state: "charged", date: null, amountInCents: monthly, partialInCents: 0 });
        } else if (number >= firstAdvanced) {
            rows.push({ number, state: "advanced", date: null, amountInCents: monthly, partialInCents: 0 });
        } else if (!active) {
            rows.push({ number, state: "cancelled", date: null, amountInCents: monthly, partialInCents: 0 });
        } else {
            const first = number === purchase.paidInstallments + 1;
            const last = number === firstAdvanced - 1;
            const date: string | null = first
                ? purchase.nextChargeDate
                : previousDate !== null && day !== null
                  ? nextOpeningAfter(day, rule, previousDate)
                  : null;
            const partial = last ? purchase.partialPaidInCents : 0;
            rows.push({
                number,
                state: first ? "next" : "pending",
                date,
                amountInCents: first ? purchase.nextChargeAmountInCents : monthly - partial,
                partialInCents: partial,
            });
            previousDate = date;
        }
    }
    return rows;
}

export function calendarWindow(
    rows: readonly CalendarRow[],
    expanded: boolean,
): { rows: CalendarRow[]; hidden: number } {
    if (expanded || rows.length <= WINDOW_SIZE) {
        return { rows: [...rows], hidden: 0 };
    }
    const lastCharged = rows.map((row) => row.state).lastIndexOf("charged");
    const start = Math.min(Math.max(lastCharged, 0), rows.length - WINDOW_SIZE);
    return { rows: rows.slice(start, start + WINDOW_SIZE), hidden: rows.length - WINDOW_SIZE };
}
