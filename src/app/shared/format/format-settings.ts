import { signal } from "@angular/core";

export const DEFAULT_LOCALE = "es-MX";
export const DEFAULT_CURRENCY = "MXN";
// Es la zona que el servidor usa para quien nunca fijó otra.
export const DEFAULT_TIME_ZONE = "America/Mexico_City";

// Estado de módulo y no un servicio: lo leen funciones puras de modelos y textos que no se inyectan.
const locale = signal(DEFAULT_LOCALE);
const currency = signal(DEFAULT_CURRENCY);
const timeZone = signal(DEFAULT_TIME_ZONE);

export const formatLocale = locale.asReadonly();
export const formatCurrency = currency.asReadonly();
export const formatTimeZone = timeZone.asReadonly();

export function setFormat(next: { locale: string; currency: string; timeZone?: string }): void {
    locale.set(next.locale);
    currency.set(next.currency);
    if (next.timeZone !== undefined) {
        timeZone.set(next.timeZone);
    }
}

export function resetFormat(): void {
    setFormat({ locale: DEFAULT_LOCALE, currency: DEFAULT_CURRENCY, timeZone: DEFAULT_TIME_ZONE });
}

// Una zona explícita (pruebas, un consumidor con zona fija) gana; indefinida significa «la del usuario», nunca la del dispositivo.
export function resolveTimeZone(explicit: string | undefined): string {
    return explicit ?? timeZone();
}
