import { REALTIME_LIMITS } from "./realtime-model";

// Espera creciente con ±20 % de variación para que varias pestañas no reconecten a la vez.
export function nextDelay(attempt: number, random: number): number {
    const base = Math.min(REALTIME_LIMITS.backoffCapMs, 1000 * 2 ** Math.max(0, attempt));
    return Math.round(base * (0.8 + 0.4 * random));
}
