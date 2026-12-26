import { civilToday, dayOfMonth } from "./accounts";

const MEXICO = "America/Mexico_City";
const NEAR_MIDNIGHT_SECONDS = 180;

// Día del mes que hoy es día de corte en la zona por defecto de los usuarios nuevos.
export const cutOffToday = (): number => dayOfMonth(civilToday());

export function secondsToMidnight(timeZone = MEXICO, now = new Date()): number {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hourCycle: "h23",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    }).formatToParts(now);
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    return 86_400 - (value("hour") * 3600 + value("minute") * 60 + value("second"));
}

// Los casos con el reloj real del servidor se omiten cuando el cambio de día cae dentro de la propia prueba.
export const nearMidnight = (timeZone = MEXICO): boolean => secondsToMidnight(timeZone) < NEAR_MIDNIGHT_SECONDS;
