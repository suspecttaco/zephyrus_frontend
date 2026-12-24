import type { ApiError } from "@app/core/api";

export const BACKOFF_MS = [2000, 4000, 8000, 16000, 30000] as const;
export const JITTER = 0.2;
export const PROBE_TIMEOUT_MS = 15_000;
export const WAKE_TIMEOUT_MS = 90_000;
export const WAKE_ATTEMPT_MS = 45_000;
export const WAKE_PAUSE_MS = 2000;
export const WARM_MS = 600_000;
export const SLOW_MS = 5000;
export const MAX_ATTEMPTS = 12;
export const RECOVERED_MS = 6000;
export const IDLE_MS = 600_000;
export const PING_STORAGE = "zx.health-ping";
export const RATE_LIMIT_DEFAULT_S = 30;
export const RATE_LIMIT_MAX_S = 60;

export type FailureClass = "unreachable" | "alive-error" | "ignore";
export type DatabaseState = "up" | "down" | "disabled" | "unknown";

export type ConnectionOutcome = { kind: "alive" } | { kind: "unreachable" } | { kind: "alive-error" };

// Un 502/503/504 sin cuerpo del backend viene de un intermediario (Vercel, Render): el servidor no está contestando.
// Con cuerpo, el backend está vivo y la causa (por ejemplo la base) la decide /health.
export function classifyFailure(error: ApiError): FailureClass {
    if (error.code === "network_error") {
        return "unreachable";
    }
    const gateway = error.status === 502 || error.status === 503 || error.status === 504;
    if (gateway && error.code === "unexpected_error") {
        return "unreachable";
    }
    if ((error.status === 503 || error.status === 504) && error.code !== "unexpected_error") {
        return "alive-error";
    }
    return "ignore";
}

export function parseHealth(body: unknown): { database: DatabaseState } | null {
    if (typeof body !== "object" || body === null) {
        return null;
    }
    const { status, services } = body as { status?: unknown; services?: unknown };
    if (status !== "ok" && status !== "degraded") {
        return null;
    }
    if (typeof services !== "object" || services === null) {
        return null;
    }
    const { database } = services as { database?: unknown };
    if (typeof database !== "string") {
        return null;
    }
    return { database: database === "up" || database === "down" || database === "disabled" ? database : "unknown" };
}

export function backoffDelay(step: number, random: number): number {
    const base = BACKOFF_MS[Math.min(step, BACKOFF_MS.length - 1)] ?? BACKOFF_MS[BACKOFF_MS.length - 1];
    return Math.round(base * (1 + (random * 2 - 1) * JITTER));
}

export function rateLimitDelayMs(retryAfterSeconds: number | null): number {
    return Math.min(retryAfterSeconds ?? RATE_LIMIT_DEFAULT_S, RATE_LIMIT_MAX_S) * 1000;
}
