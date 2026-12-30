import { ApiError } from "@app/core/api";
import type { MemberDirectory } from "@app/core/groups";
import { formatLocale, formatMoney, type ChartSeries } from "@app/shared";
import { resolvedName } from "@app/core/categories/category-model";
import { formatPercent } from "./reports-format";
import { REPORTS_TEXTS } from "./reports-texts";

export interface Person {
    id: string;
    name: string;
    isMe: boolean;
}

export function personOf(id: string, me: string | null, directory: MemberDirectory): Person {
    const isMe = me !== null && id === me;
    return { id, name: isMe ? REPORTS_TEXTS.you : directory.nameOf(id), isMe };
}

export interface ErrorText {
    title?: string;
    message: string;
    retryable?: boolean;
}

// Se decide por estado y código, nunca por el texto que escribe el servidor.
export function reportErrorText(error: unknown): ErrorText | null {
    if (!(error instanceof ApiError)) {
        return null;
    }
    const texts = REPORTS_TEXTS.errors;
    switch (error.status) {
        case 422:
            return { message: texts.tooLarge, retryable: false };
        case 400:
            return { message: texts.invalidPeriod, retryable: false };
        case 403:
            return { message: texts.access, retryable: false };
        case 503:
            return {
                message: error.retryAfterSeconds === null ? texts.busy : texts.busyAfter(error.retryAfterSeconds),
            };
        case 504:
            return { message: texts.timeout };
        default:
            return null;
    }
}

const shortMonthFormats = new Map<string, Intl.DateTimeFormat>();

function shortMonthFormat(locale: string): Intl.DateTimeFormat {
    let found = shortMonthFormats.get(locale);
    if (!found) {
        found = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
        shortMonthFormats.set(locale, found);
    }
    return found;
}

export function shortMonth(month: string): string {
    const [year = 2000, number = 1] = month.split("-").map(Number);
    return shortMonthFormat(formatLocale())
        .format(new Date(Date.UTC(year, number - 1, 1)))
        .replace(".", "");
}

const UNNAMED_CATEGORY = "Sin nombre";

export function movementSeries(
    rows: readonly { category: string; categoryName: string; totalInCents: number; percent?: number }[],
): ChartSeries[] {
    return rows.map((row) => ({
        id: row.category,
        label: resolvedName(row.categoryName) ?? UNNAMED_CATEGORY,
        valueInCents: row.totalInCents,
        displayValue: formatMoney(row.totalInCents),
        ...(row.percent === undefined ? {} : { share: formatPercent(row.percent) }),
    }));
}

export function moneyFormatter(cents: number): string {
    return formatMoney(cents);
}
