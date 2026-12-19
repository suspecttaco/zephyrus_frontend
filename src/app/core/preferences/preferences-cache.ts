import { Injectable, InjectionToken, inject } from "@angular/core";
import { DEFAULT_TIME_ZONE } from "@app/shared/format/format-settings";
import { isCurrencyCode, isLocaleCode, isTimeZoneCode, type FormatPreferences } from "./preferences.model";

export const PREFERENCES_KEY = "zx.prefs";

function safeLocalStorage(): Storage | null {
    try {
        return "localStorage" in globalThis ? globalThis.localStorage : null;
    } catch {
        return null;
    }
}

export const PREFERENCES_STORAGE = new InjectionToken<Storage | null>("PREFERENCES_STORAGE", {
    factory: safeLocalStorage,
});

export function parseCachedPreferences(raw: string | null | undefined, userId: string): FormatPreferences | null {
    if (!raw) {
        return null;
    }
    try {
        const value = JSON.parse(raw) as Record<string, unknown> | null;
        if (
            typeof value === "object" &&
            value !== null &&
            value["userId"] === userId &&
            isCurrencyCode(value["currency"]) &&
            isLocaleCode(value["locale"])
        ) {
            // Un registro anterior a la zona sigue siendo válido: cae al defecto del servidor.
            const timeZone = isTimeZoneCode(value["timeZone"]) ? value["timeZone"] : DEFAULT_TIME_ZONE;
            return { currency: value["currency"], locale: value["locale"], timeZone };
        }
    } catch {
        return null;
    }
    return null;
}

@Injectable({ providedIn: "root" })
export class PreferencesCache {
    private readonly storage = inject(PREFERENCES_STORAGE);

    read(userId: string): FormatPreferences | null {
        try {
            return parseCachedPreferences(this.storage?.getItem(PREFERENCES_KEY), userId);
        } catch {
            return null;
        }
    }

    write(userId: string, value: FormatPreferences): void {
        try {
            this.storage?.setItem(
                PREFERENCES_KEY,
                JSON.stringify({ userId, currency: value.currency, locale: value.locale, timeZone: value.timeZone }),
            );
        } catch {
            // Sin almacenamiento la caché simplemente no existe.
        }
    }

    clear(): void {
        try {
            this.storage?.removeItem(PREFERENCES_KEY);
        } catch {
            // Ídem.
        }
    }
}
