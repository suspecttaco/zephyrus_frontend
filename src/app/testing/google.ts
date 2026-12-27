import { signal } from "@angular/core";
import { GoogleProviders } from "@app/core/auth/google-providers";
import { GoogleSignIn, type GoogleFlow } from "@app/core/auth/google-sign-in";
import { vi } from "vitest";

export function fakeGoogle(isAvailable = false) {
    const available = signal(isAvailable);
    const load = vi.fn(() => Promise.resolve());
    const start = vi.fn((_flow: GoogleFlow, _stillWanted?: () => boolean) => Promise.resolve(true));
    return {
        available,
        load,
        start,
        providers: [
            { provide: GoogleProviders, useValue: { available, load } },
            { provide: GoogleSignIn, useValue: { start } },
        ],
    };
}
