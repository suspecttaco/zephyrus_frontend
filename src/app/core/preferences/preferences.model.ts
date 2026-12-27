import { PALETTES, type Palette } from "../theme";
import { DEFAULT_CURRENCY, DEFAULT_LOCALE, DEFAULT_TIME_ZONE } from "@app/shared/format/format-settings";

export type ThemePreference = "LIGHT" | "DARK" | "SYSTEM";

export interface FormatPreferences {
    currency: string;
    locale: string;
    timeZone: string;
}

export interface Preferences extends FormatPreferences {
    theme: ThemePreference;
    palette: Palette;
}

export interface ConfirmedPreferences extends Preferences {
    updatedAt: string | null;
}

export interface PreferencesChange {
    currency?: string | null;
    locale?: string | null;
    theme?: ThemePreference | null;
    palette?: Palette | null;
    timeZone?: string | null;
}

export const DEFAULT_PREFERENCES: Preferences = {
    currency: DEFAULT_CURRENCY,
    locale: DEFAULT_LOCALE,
    timeZone: DEFAULT_TIME_ZONE,
    theme: "LIGHT",
    palette: "bosque",
};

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

const knownZones = new Map<string, boolean>();

// Se valida contra Intl y no contra el catálogo: el catálogo se carga a demanda y una zona nueva del servidor no debe descartarse.
export function isTimeZoneCode(value: unknown): value is string {
    if (typeof value !== "string" || value === "") {
        return false;
    }
    let known = knownZones.get(value);
    if (known === undefined) {
        try {
            new Intl.DateTimeFormat("en-US", { timeZone: value });
            known = true;
        } catch {
            known = false;
        }
        knownZones.set(value, known);
    }
    return known;
}

export function isTheme(value: unknown): value is ThemePreference {
    return value === "LIGHT" || value === "DARK" || value === "SYSTEM";
}

// Cada clave se valida sola: una moneda desconocida no descarta un tema válido.
export function normalizePreferences(raw: unknown): ConfirmedPreferences {
    const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    const updatedAt = source["updatedAt"];
    const palette = String(source["palette"]).toLowerCase() as Palette;
    return {
        currency: isCurrencyCode(source["currency"]) ? source["currency"] : DEFAULT_PREFERENCES.currency,
        locale: isLocaleCode(source["locale"]) ? source["locale"] : DEFAULT_PREFERENCES.locale,
        timeZone: isTimeZoneCode(source["timeZone"]) ? source["timeZone"] : DEFAULT_PREFERENCES.timeZone,
        theme: isTheme(source["theme"]) ? source["theme"] : DEFAULT_PREFERENCES.theme,
        palette: PALETTES.includes(palette) ? palette : DEFAULT_PREFERENCES.palette,
        updatedAt: typeof updatedAt === "string" ? updatedAt : null,
    };
}
