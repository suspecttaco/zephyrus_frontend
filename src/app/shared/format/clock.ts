import { InjectionToken } from "@angular/core";

export const NOW = new InjectionToken<() => Date>("NOW", { factory: () => () => new Date() });

export const TIME_ZONE = new InjectionToken<string | undefined>("TIME_ZONE", { factory: () => undefined });
