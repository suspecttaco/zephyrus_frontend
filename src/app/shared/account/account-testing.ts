import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { type ComponentFixture } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type SessionUser } from "@app/core/auth";
import { fakeAuthMethods } from "@app/testing/auth-methods";
import { vi } from "vitest";

export const USER: SessionUser = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana López",
    role: "MEMBER",
    createdAt: "2026-12-05T00:00:00.000Z",
    emailVerified: false,
};

export function fakeAuth(user: SessionUser | null = USER) {
    const current = signal<SessionUser | null>(user);
    const auth = {
        user: current,
        role: signal(user?.role ?? null),
        status: signal(user ? "authenticated" : "anonymous"),
        ready: Promise.resolve(),
        isAuthenticated: () => current() !== null,
        accessToken: () => (current() ? "aaa.bbb.ccc" : null),
        updateUser: vi.fn((next: SessionUser) => {
            current.set(next);
        }),
        logout: vi.fn(() => {
            current.set(null);
            return Promise.resolve();
        }),
        replaceSession: vi.fn(async (send: () => Promise<unknown>) => {
            await send();
        }),
        closeDeletedAccount: vi.fn(async (send: () => Promise<void>) => {
            await send();
            current.set(null);
        }),
        handleUnauthorized: vi.fn(() => Promise.resolve({ kind: "ended" as const })),
    };
    return auth;
}

export const httpProviders = (auth: ReturnType<typeof fakeAuth>) => [
    provideHttpClient(withInterceptors([errorInterceptor])),
    provideHttpClientTesting(),
    { provide: AuthService, useValue: auth },
    fakeAuthMethods().provider,
];

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

export function problem(
    status: number,
    code: string,
    details: { field: string; message: string; reason?: string }[] = [],
    headers: Record<string, string> = {},
) {
    return { body: { error: { code, message: "x", details } }, init: { status, statusText: "err", headers } };
}

export function setVisibility(state: "visible" | "hidden"): void {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
}
