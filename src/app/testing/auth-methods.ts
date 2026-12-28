import { signal } from "@angular/core";
import { AuthMethodsStore, type AuthMethods } from "@app/core/auth/auth-methods";
import { vi } from "vitest";

export const WITH_PASSWORD: AuthMethods = { hasPassword: true, codeRequired: true, google: null };
export const WITHOUT_PASSWORD: AuthMethods = {
    hasPassword: false,
    codeRequired: true,
    google: { email: "ana@gmail.com", linkedAt: "2026-12-05T00:00:00.000Z" },
};

export function fakeAuthMethods(initial: AuthMethods | null = WITH_PASSWORD) {
    const methods = signal(initial);
    const error = signal<unknown>(null);
    const load = vi.fn(() => Promise.resolve());
    const passwordSaved = vi.fn(() => {
        methods.update((value) => value && { ...value, hasPassword: true });
    });
    const googleUnlinked = vi.fn(() => {
        methods.update((value) => value && { ...value, google: null });
    });
    const refresh = vi.fn(() => Promise.resolve());
    const store = { methods, error, load, refresh, passwordSaved, googleUnlinked };
    return { ...store, provider: { provide: AuthMethodsStore, useValue: store } };
}
