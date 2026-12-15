import type { ComponentFixture } from "@angular/core/testing";

export const API = "/api/v1";
export const TODAY_NOW = new Date("2026-12-14T18:00:00Z");
export const MX = "America/Mexico_City";

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

export function failure(status: number, code: string, details?: unknown[]) {
    return {
        body: { error: { code, message: "x", ...(details ? { details } : {}) } },
        init: { status, statusText: "e" },
    };
}

export function found<T>(value: T | null | undefined): T {
    if (value === null || value === undefined) {
        throw new Error("Elemento no encontrado");
    }
    return value;
}
