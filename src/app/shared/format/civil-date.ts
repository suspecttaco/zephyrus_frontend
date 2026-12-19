import { resolveTimeZone } from "./format-settings";

const CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

const offsetFormatters = new Map<string, Intl.DateTimeFormat>();
const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function pad(value: number, length = 2): string {
    return String(value).padStart(length, "0");
}

function parts(civil: string): [number, number, number] {
    const match = CIVIL.exec(civil);
    if (!match) {
        throw new RangeError(`Fecha civil no válida: ${JSON.stringify(civil)}`);
    }
    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isCivilDate(value: string): boolean {
    const match = CIVIL.exec(value);
    if (!match) {
        return false;
    }
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const check = new Date(Date.UTC(y, m - 1, d));
    return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
}

function formatCivil(date: Date): string {
    return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function addCivilDays(civil: string, days: number): string {
    const [y, m, d] = parts(civil);
    return formatCivil(new Date(Date.UTC(y, m - 1, d) + days * DAY_MS));
}

export function civilDaysBetween(from: string, to: string): number {
    const [fy, fm, fd] = parts(from);
    const [ty, tm, td] = parts(to);
    return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS);
}

export function todayCivil(now: Date, timeZone: string | undefined): string {
    const zone = resolveTimeZone(timeZone);
    let format = dayFormatters.get(zone);
    if (!format) {
        format = new Intl.DateTimeFormat("en-CA", {
            timeZone: zone,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        });
        dayFormatters.set(zone, format);
    }
    const read = (type: string) => format.formatToParts(now).find((part) => part.type === type)?.value ?? "";
    return `${read("year")}-${read("month")}-${read("day")}`;
}

export function zoneOffsetMinutes(instant: Date, timeZone: string | undefined): number {
    const zone = resolveTimeZone(timeZone);
    let format = offsetFormatters.get(zone);
    if (!format) {
        format = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" });
        offsetFormatters.set(zone, format);
    }
    const name = format.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value ?? "GMT";
    const match = /^GMT(?:([+-])(\d{2}):(\d{2}))?$/.exec(name);
    if (!match?.[1]) {
        return 0;
    }
    const minutes = Number(match[2]) * 60 + Number(match[3]);
    return match[1] === "-" ? -minutes : minutes;
}

function formatOffset(minutes: number): string {
    const sign = minutes < 0 ? "-" : "+";
    const abs = Math.abs(minutes);
    return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function atHour(civil: string, hour: number, timeZone: string | undefined): string {
    const [y, m, d] = parts(civil);
    const wall = Date.UTC(y, m - 1, d, hour);
    // El desfase depende del instante; se resuelve en dos pasos para que un cambio de horario entre medianoche y la hora pedida no lo desvíe.
    const first = zoneOffsetMinutes(new Date(wall), timeZone);
    const offset = zoneOffsetMinutes(new Date(wall - first * MINUTE_MS), timeZone);
    return `${civil}T${pad(hour)}:00:00${formatOffset(offset)}`;
}

export function civilStartIso(civil: string, timeZone: string | undefined): string {
    return atHour(civil, 0, timeZone);
}

export function civilNoonIso(civil: string, timeZone: string | undefined): string {
    return atHour(civil, 12, timeZone);
}
