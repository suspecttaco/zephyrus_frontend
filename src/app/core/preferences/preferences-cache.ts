import { Injectable, InjectionToken, inject } from "@angular/core";
import { DEFAULT_TIME_ZONE } from "@app/shared/format/format-settings";
import { PALETTES, type Palette } from "../theme";
import {
    isCurrencyCode,
    isLocaleCode,
    isTheme,
    isTimeZoneCode,
    type FormatPreferences,
    type Preferences,
} from "./preferences.model";

export const PREFERENCES_KEY = "zx.prefs";

// Tema y paleta son los que confirmó el servidor: así las demás pestañas no comparan ni revierten contra valores viejos.
export type CachedPreferences = FormatPreferences & Partial<Pick<Preferences, "theme" | "palette">>;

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

export function parseCachedPreferences(raw: string | null | undefined, userId: string): CachedPreferences | null {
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
            const theme = value["theme"];
            const palette = value["palette"] as Palette;
            return {
                currency: value["currency"],
                locale: value["locale"],
                timeZone,
                ...(isTheme(theme) && { theme }),
                ...(PALETTES.includes(palette) && { palette }),
            };
        }
    } catch {
        return null;
    }
    return null;
}

@Injectable({ providedIn: "root" })
export class PreferencesCache {
    private readonly storage = inject(PREFERENCES_STORAGE);

    read(userId: string): CachedPreferences | null {
        try {
            return parseCachedPreferences(this.storage?.getItem(PREFERENCES_KEY), userId);
        } catch {
            return null;
        }
    }

    write(userId: string, value: CachedPreferences): void {
        try {
            this.storage?.setItem(
                PREFERENCES_KEY,
                JSON.stringify({
                    userId,
                    currency: value.currency,
                    locale: value.locale,
                    timeZone: value.timeZone,
                    theme: value.theme,
                    palette: value.palette,
                }),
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
