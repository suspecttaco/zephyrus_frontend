import { addCivilDays, civilStartIso, todayCivil } from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import type { AuditPeriod } from "./audit-params";

export interface AuditRange {
    from?: string;
    to?: string;
}

const DAY_MS = 86_400_000;
const ROLLING_DAYS = { "7d": 7, "30d": 30 } as const;

// El servidor trata `to` como exclusivo: «Hasta» (inclusivo para la persona) viaja como el inicio del día siguiente.
export function periodToRange(
    period: AuditPeriod,
    from: string,
    to: string,
    now: Date,
    timeZone: string | undefined,
): AuditRange {
    switch (period) {
        case "todo":
            return {};
        case "hoy":
            return { from: civilStartIso(todayCivil(now, timeZone), timeZone) };
        case "7d":
        case "30d":
            return { from: new Date(now.getTime() - ROLLING_DAYS[period] * DAY_MS).toISOString() };
        case "rango":
            return {
                ...(from === "" ? {} : { from: civilStartIso(from, timeZone) }),
                ...(to === "" ? {} : { to: civilStartIso(addCivilDays(to, 1), timeZone) }),
            };
    }
}

export function validateRange(period: AuditPeriod, from: string, to: string): string | null {
    return period === "rango" && from !== "" && to !== "" && from > to ? ADMIN_TEXTS.filters.rangeOrder : null;
}
