import { addCivilDays, civilStartIso, shiftMonth, todayCivil } from "@app/shared";

// La del backend (`timeZone` del reporte mensual): el «mes» de la persona y el de los reportes deben coincidir al viajar.
export const BUSINESS_TIME_ZONE = "America/Mexico_City";

export const MONTHS_BACK = 60;
export const MONTHS_FORWARD = 1;
export const BUDGET_MONTHS_FORWARD = 12;
export const MAX_BUDGET_DAYS = 366;

export type PeriodKey = "mes" | "3m" | "6m" | "12m";

export const PERIOD_KEYS: readonly PeriodKey[] = ["mes", "3m", "6m", "12m"];

const WINDOW_MONTHS = { "3m": 3, "6m": 6, "12m": 12 } as const;

export interface PeriodQuery {
    mes?: string;
    from?: string;
    to?: string;
}

export function currentMonth(now: Date): string {
    return todayCivil(now, BUSINESS_TIME_ZONE).slice(0, 7);
}

export { shiftMonth };

export function monthBounds(month: string): { from: string; to: string } {
    return {
        from: civilStartIso(`${month}-01`, BUSINESS_TIME_ZONE),
        to: civilStartIso(`${shiftMonth(month, 1)}-01`, BUSINESS_TIME_ZONE),
    };
}

export function monthWindow(now: Date): { min: string; max: string } {
    const current = currentMonth(now);
    return { min: shiftMonth(current, -MONTHS_BACK), max: shiftMonth(current, MONTHS_FORWARD) };
}

export function clampMonth(month: string, now: Date): string {
    const { min, max } = monthWindow(now);
    return month < min ? min : month > max ? max : month;
}

// «Últimos N meses» incluye el mes en curso: de su primer día N−1 meses atrás al primer día del siguiente.
export function windowFor(period: Exclude<PeriodKey, "mes">, now: Date): { from: string; to: string } {
    const current = currentMonth(now);
    const first = shiftMonth(current, -(WINDOW_MONTHS[period] - 1));
    return {
        from: civilStartIso(`${first}-01`, BUSINESS_TIME_ZONE),
        to: civilStartIso(`${shiftMonth(current, 1)}-01`, BUSINESS_TIME_ZONE),
    };
}

// Nunca devuelve una consulta sin periodo: sin parámetros el servidor elige por su cuenta (6 meses en analítica y archivos).
export function reportQuery(params: { period: PeriodKey; month: string | null }, now: Date): PeriodQuery {
    if (params.period === "mes") {
        return { mes: clampMonth(params.month ?? currentMonth(now), now) };
    }
    return windowFor(params.period, now);
}

export function civilDaysBetween(from: string, to: string): number {
    const [fy = 0, fm = 1, fd = 1] = from.split("-").map(Number);
    const [ty = 0, tm = 1, td = 1] = to.split("-").map(Number);
    return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function lastDayOfMonth(month: string): string {
    return addCivilDays(`${shiftMonth(month, 1)}-01`, -1);
}

export function civilOf(iso: string): string {
    return todayCivil(new Date(iso), BUSINESS_TIME_ZONE);
}
