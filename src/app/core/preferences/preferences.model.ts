import { PALETTES, type Palette } from "../theme";
import { DEFAULT_CURRENCY, DEFAULT_LOCALE, DEFAULT_TIME_ZONE } from "@app/shared/format/format-settings";

export type ThemePreference = "LIGHT" | "DARK" | "SYSTEM";

export interface FormatPreferences {
    currency: string;
    locale: string;
    timeZone: string;
}

export interface ReminderSettings {
    reminderLeadDays: number;
    cardCutOffReminders: boolean;
    cardPaymentReminders: boolean;
    installmentChargeReminders: boolean;
    recurringPaymentReminders: boolean;
    debtReminders: boolean;
}

export const REMINDER_SWITCH_KEYS = [
    "cardCutOffReminders",
    "cardPaymentReminders",
    "installmentChargeReminders",
    "recurringPaymentReminders",
    "debtReminders",
] as const satisfies readonly (keyof ReminderSettings)[];

export const REMINDER_KEYS = ["reminderLeadDays", ...REMINDER_SWITCH_KEYS] as const;

export type ReminderSwitchKey = (typeof REMINDER_SWITCH_KEYS)[number];
export type ReminderChange = Partial<ReminderSettings>;

export const MAX_REMINDER_LEAD_DAYS = 30;

export const DEFAULT_REMINDERS: ReminderSettings = {
    reminderLeadDays: 3,
    cardCutOffReminders: true,
    cardPaymentReminders: true,
    installmentChargeReminders: true,
    recurringPaymentReminders: true,
    debtReminders: true,
};

export interface Preferences extends FormatPreferences, ReminderSettings {
    theme: ThemePreference;
    palette: Palette;
}

export interface ConfirmedPreferences extends Preferences {
    updatedAt: string | null;
}

export interface PreferencesChange extends ReminderChange {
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
    ...DEFAULT_REMINDERS,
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

function leadDaysOf(value: unknown): number {
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_REMINDER_LEAD_DAYS
        ? value
        : DEFAULT_REMINDERS.reminderLeadDays;
}

function remindersOf(source: Record<string, unknown>): ReminderSettings {
    const reminders = { ...DEFAULT_REMINDERS, reminderLeadDays: leadDaysOf(source["reminderLeadDays"]) };
    for (const key of REMINDER_SWITCH_KEYS) {
        const value = source[key];
        if (typeof value === "boolean") {
            reminders[key] = value;
        }
    }
    return reminders;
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
        ...remindersOf(source),
        updatedAt: typeof updatedAt === "string" ? updatedAt : null,
    };
}
