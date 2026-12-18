import { DEFAULT_CURRENCY, DEFAULT_LOCALE } from "@app/shared/format/format-settings";

export type ThemePreference = "LIGHT" | "DARK" | "SYSTEM";

export interface FormatPreferences {
    currency: string;
    locale: string;
}

export interface Preferences extends FormatPreferences {
    theme: ThemePreference;
}

export interface ConfirmedPreferences extends Preferences {
    updatedAt: string | null;
}

export interface PreferencesChange {
    currency?: string | null;
    locale?: string | null;
    theme?: ThemePreference | null;
}

export const DEFAULT_PREFERENCES: Preferences = { currency: DEFAULT_CURRENCY, locale: DEFAULT_LOCALE, theme: "LIGHT" };

export const FACTORY_PREFERENCES: ConfirmedPreferences = { ...DEFAULT_PREFERENCES, updatedAt: null };

let knownCurrencies: Set<string> | null = null;

export function isCurrencyCode(value: unknown): value is string {
    if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value)) {
        return false;
    }
    knownCurrencies ??= new Set(Intl.supportedValuesOf("currency"));
    return knownCurrencies.has(value);
}

export function isLocaleCode(value: unknown): value is string {
    if (typeof value !== "string" || value === "") {
        return false;
    }
    try {
        return Intl.NumberFormat.supportedLocalesOf([value]).length === 1;
    } catch {
        return false;
    }
}

export function isTheme(value: unknown): value is ThemePreference {
    return value === "LIGHT" || value === "DARK" || value === "SYSTEM";
}

// Cada clave se valida sola: una moneda desconocida no descarta un tema válido.
export function normalizePreferences(raw: unknown): ConfirmedPreferences {
    const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    const updatedAt = source["updatedAt"];
    return {
        currency: isCurrencyCode(source["currency"]) ? source["currency"] : DEFAULT_PREFERENCES.currency,
        locale: isLocaleCode(source["locale"]) ? source["locale"] : DEFAULT_PREFERENCES.locale,
        theme: isTheme(source["theme"]) ? source["theme"] : DEFAULT_PREFERENCES.theme,
        updatedAt: typeof updatedAt === "string" ? updatedAt : null,
    };
}
