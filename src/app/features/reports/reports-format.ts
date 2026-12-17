import { addCivilDays, monthLabel } from "@app/shared";
import type { components } from "@app/core/api";
import { civilOf } from "./reports-time";

export type MovementCategory = NonNullable<components["schemas"]["Movement"]["category"]>;
export type AccountType = components["schemas"]["Account"]["type"];

export const MOVEMENT_CATEGORY_LABELS = {
    GROCERIES: "Supermercado",
    RENT: "Renta",
    TRANSPORT: "Transporte",
    UTILITIES: "Servicios",
    ENTERTAINMENT: "Entretenimiento",
    OTHER: "Otros",
} satisfies Record<MovementCategory, string>;

export const ACCOUNT_TYPE_LABELS = {
    DEBIT: "Débito",
    CREDIT: "Crédito",
    CASH: "Efectivo",
} satisfies Record<AccountType, string>;

export function labelOfMovementCategory(value: string): string {
    if (Object.hasOwn(MOVEMENT_CATEGORY_LABELS, value)) {
        return MOVEMENT_CATEGORY_LABELS[value as MovementCategory];
    }
    const lower = value.toLowerCase();
    return lower === "" ? "Sin nombre" : lower.charAt(0).toUpperCase() + lower.slice(1);
}

const percentNumber = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 1 });

export interface PercentOptions {
    // true redondea hacia arriba (nunca ≤ 100 % con un presupuesto excedido); false hacia abajo (nunca 100 % sin estarlo).
    exceeded?: boolean;
    sign?: boolean;
}

export function formatPercent(value: number | null, options: PercentOptions = {}): string {
    if (value === null) {
        return "—";
    }
    // El servidor entrega dos decimales: se pasa a centésimas enteras antes de acotar a décimas.
    const hundredths = Math.round(value * 100);
    const tenths =
        options.exceeded === true
            ? Math.ceil(hundredths / 10)
            : options.exceeded === false
              ? Math.floor(hundredths / 10)
              : Math.round(hundredths / 10);
    const text = `${percentNumber.format(Math.abs(tenths) / 10)} %`;
    if (tenths < 0) {
        return `−${text}`;
    }
    return options.sign === true && tenths > 0 ? `+${text}` : text;
}

export function formatMonth(month: string): string {
    return monthLabel(month);
}

const dayOnly = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

function utc(civil: string): Date {
    const [y = 0, m = 1, d = 1] = civil.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
}

export function civilRangeLabel(first: string, last: string): string {
    const [fy, ly] = [first.slice(0, 4), last.slice(0, 4)];
    const clean = (text: string) => text.replaceAll(".", "");
    if (fy === ly) {
        return `${clean(dayOnly.format(utc(first)))} – ${clean(dayOnly.format(utc(last)))} de ${ly}`;
    }
    return `${clean(dayOnly.format(utc(first)))} de ${fy} – ${clean(dayOnly.format(utc(last)))} de ${ly}`;
}

// `to` es exclusivo: el último día mostrado es el anterior, en la zona de negocio.
export function formatPeriod(from: string, to: string): string {
    const first = civilOf(from);
    const last = addCivilDays(civilOf(to), -1);
    const wholeMonths = first.endsWith("-01") && addCivilDays(last, 1).endsWith("-01");
    if (!wholeMonths) {
        return civilRangeLabel(first, last);
    }
    const [a, b] = [first.slice(0, 7), last.slice(0, 7)];
    if (a === b) {
        return monthLabel(a);
    }
    if (a.slice(0, 4) === b.slice(0, 4)) {
        return `${monthLabel(a).replace(/ de \d{4}$/, "")} – ${monthLabel(b)}`;
    }
    return `${monthLabel(a)} – ${monthLabel(b)}`;
}
