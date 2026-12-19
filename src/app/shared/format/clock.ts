import { InjectionToken } from "@angular/core";

export const NOW = new InjectionToken<() => Date>("NOW", { factory: () => () => new Date() });

// Indefinida significa «la zona del usuario» (format-settings), no la del dispositivo; una cadena explícita gana.
export const TIME_ZONE = new InjectionToken<string | undefined>("TIME_ZONE", { factory: () => undefined });
