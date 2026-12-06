export type DateStyle = "short" | "medium" | "long";

export interface DateContext {
    now: Date;
    timeZone?: string;
}

export const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as const;

export const MONTHS_LONG = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
] as const;

export const WEEKDAYS_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;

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
    const key = timeZone ?? "";
    let format = zoneFormatters.get(key);
    if (!format) {
        format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
        zoneFormatters.set(key, format);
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

export function formatDate(value: string | Date, ctx: DateContext, style: DateStyle = "short"): string {
    const day = toCivil(value, ctx.timeZone);
    const today = civilInZone(ctx.now, ctx.timeZone);
    const diff = dayIndex(day) - dayIndex(today);
    const otherYear = day.y !== today.y;
    if (style === "short" && diff === 0) {
        return "Hoy";
    }
    if (style === "short" && diff === -1) {
        return "Ayer";
    }
    if (style === "long") {
        const weekday = WEEKDAYS_LONG[new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay()];
        const head = `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${String(day.d)} de ${MONTHS_LONG[day.m - 1]}`;
        return otherYear ? `${head} de ${String(day.y)}` : head;
    }
    const base = `${String(day.d)} ${MONTHS[day.m - 1]}`;
    return style === "medium" || otherYear ? `${base} ${String(day.y)}` : base;
}
