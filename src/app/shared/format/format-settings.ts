import { signal } from "@angular/core";

export const DEFAULT_LOCALE = "es-MX";
export const DEFAULT_CURRENCY = "MXN";

// Estado de módulo y no un servicio: lo leen funciones puras de modelos y textos que no se inyectan.
const locale = signal(DEFAULT_LOCALE);
const currency = signal(DEFAULT_CURRENCY);

export const formatLocale = locale.asReadonly();
export const formatCurrency = currency.asReadonly();

export function setFormat(next: { locale: string; currency: string }): void {
    locale.set(next.locale);
    currency.set(next.currency);
}

export function resetFormat(): void {
    setFormat({ locale: DEFAULT_LOCALE, currency: DEFAULT_CURRENCY });
}
