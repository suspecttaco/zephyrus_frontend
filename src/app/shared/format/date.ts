import { formatLocale, resolveTimeZone } from "./format-settings";

export type DateStyle = "short" | "medium" | "long" | "day";

export interface DateContext {
    now: Date;
    timeZone?: string;
    locale?: string;
}

interface CivilDay {
    y: number;
    m: number;
    d: number;
}

const DAY_MS = 86_400_000;
const CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
const WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

function invalid(value: unknown): never {
    throw new RangeError(`formatDate: fecha no válida: ${JSON.stringify(value)}`);
}

function civilFromParts(y: number, m: number, d: number, original: unknown): CivilDay {
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
        invalid(original);
    }
    return { y, m, d };
}

function civilInZone(instant: Date, timeZone: string | undefined): CivilDay {
    if (Number.isNaN(instant.getTime())) {
        invalid(instant);
    }
    const zone = resolveTimeZone(timeZone);
    let format = zoneFormatters.get(zone);
    if (!format) {
        format = new Intl.DateTimeFormat("en-CA", {
            timeZone: zone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        });
        zoneFormatters.set(zone, format);
    }
    const parts = format.formatToParts(instant);
    const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    return { y: read("year"), m: read("month"), d: read("day") };
}

function toCivil(value: string | Date, timeZone: string | undefined): CivilDay {
    if (value instanceof Date) {
        return civilInZone(value, timeZone);
    }
    const civil = CIVIL.exec(value);
    if (civil) {
        return civilFromParts(Number(civil[1]), Number(civil[2]), Number(civil[3]), value);
    }
    if (!WITH_OFFSET.test(value)) {
        invalid(value);
    }
    return civilInZone(new Date(value), timeZone);
}

function dayIndex({ y, m, d }: CivilDay): number {
    return Date.UTC(y, m - 1, d) / DAY_MS;
}

const dayFormatters = new Map<string, Intl.DateTimeFormat>();
const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();

function dayFormatter(locale: string, style: DateStyle, withYear: boolean): Intl.DateTimeFormat {
    const key = `${locale}|${style}|${withYear ? "y" : "n"}`;
    let found = dayFormatters.get(key);
    if (!found) {
        // UTC sobre el día civil: la zona del navegador no debe mover el día que se escribe.
        found = new Intl.DateTimeFormat(locale, {
            timeZone: "UTC",
            day: "numeric",
            ...(style === "long" ? { weekday: "long", month: "long" } : { month: "short" }),
            ...(withYear ? { year: "numeric" } : {}),
        });
        dayFormatters.set(key, found);
    }
    return found;
}

function relativeFormatter(locale: string): Intl.RelativeTimeFormat {
    let found = relativeFormatters.get(locale);
    if (!found) {
        found = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
        relativeFormatters.set(locale, found);
    }
    return found;
}

function capitalize(text: string, locale: string): string {
    return `${text.charAt(0).toLocaleUpperCase(locale)}${text.slice(1)}`;
}

export function formatDate(value: string | Date, ctx: DateContext, style: DateStyle = "short"): string {
    const locale = ctx.locale ?? formatLocale();
    const day = toCivil(value, ctx.timeZone);
    const today = civilInZone(ctx.now, ctx.timeZone);
    const diff = dayIndex(day) - dayIndex(today);
    if (style === "short" && (diff === 0 || diff === -1)) {
        return capitalize(relativeFormatter(locale).format(diff, "day"), locale);
    }
    const instant = new Date(Date.UTC(day.y, day.m - 1, day.d));
    const text = dayFormatter(locale, style, style === "medium" || (style !== "day" && day.y !== today.y)).format(
        instant,
    );
    return style === "long" ? capitalize(text, locale) : text;
}
