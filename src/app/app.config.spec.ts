import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import type { Provider } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { API_INTERCEPTORS, appConfig } from "@app/app.config";
import { dataChangesInterceptor, errorInterceptor } from "@app/core/api";
import { connectionInterceptor } from "@app/core/connection";
import { AuthChannel, AuthService, SESSION_LIFECYCLE, authInterceptor } from "@app/core/auth";
import { HINT_STORAGE } from "@app/core/auth/session-hint";
import { SESSION_STORAGE_KEY, STORAGE } from "@app/core/auth/session-store";
import { PREFERENCES_STORAGE, PreferencesLifecycle } from "@app/core/preferences";
import { NEWS_NOTICE_LOADER } from "@app/core/release-notes/news-notice-loader";
import { THEME_STORAGE } from "@app/core/theme";
import { formatCurrency, formatLocale } from "@app/shared";
import { AWAKE_SERVER } from "@app/testing/awake-server";

const USER = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana",
    role: "MEMBER",
    createdAt: "2026-12-05T10:00:00.000Z",
    emailVerified: true,
};

describe("appConfig", () => {
    it("registra el ciclo de preferencias como gancho de sesión", () => {
        const providers = appConfig.providers as Provider[];
        expect(providers).toContainEqual({
            provide: SESSION_LIFECYCLE,
            multi: true,
            useExisting: PreferencesLifecycle,
        });
    });

    it("registra la carga diferida del aviso de novedades (F74 R6)", async () => {
        const provider = (appConfig.providers as { provide?: unknown; useValue?: () => Promise<unknown[]> }[]).find(
            (item) => item.provide === NEWS_NOTICE_LOADER,
        );
        expect(await provider?.useValue?.()).toHaveLength(3);
    });

    it("registra los interceptores en orden auth, conexión, escrituras y error", () => {
        expect(API_INTERCEPTORS).toEqual([
            authInterceptor,
            connectionInterceptor,
            dataChangesInterceptor,
            errorInterceptor,
        ]);
    });

    it("la restauración espera la carga de preferencias antes de resolver", async () => {
        sessionStorage.setItem(
            SESSION_STORAGE_KEY,
            JSON.stringify({ accessToken: "aaa.bbb.ccc", expiresAt: Date.now() + 600_000 }),
        );
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
                provideHttpClientTesting(),
                { provide: STORAGE, useValue: sessionStorage },
                { provide: HINT_STORAGE, useValue: localStorage },
                { provide: PREFERENCES_STORAGE, useValue: null },
                { provide: THEME_STORAGE, useValue: null },
                { provide: Router, useValue: { url: "/", navigate: vi.fn() } },
                { provide: AuthChannel, useValue: { onLogout: vi.fn(), postLogout: vi.fn() } },
                { provide: SESSION_LIFECYCLE, multi: true, useExisting: PreferencesLifecycle },
                AWAKE_SERVER,
            ],
        });
        const http = TestBed.inject(HttpTestingController);
        let resolved = false;
        const done = TestBed.inject(AuthService)
            .restore()
            .then(() => {
                resolved = true;
            });
        http.expectOne("/api/v1/auth/me").flush(USER);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const request = http.expectOne(`/api/v1/usuarios/${USER.id}/preferencias`);
        expect(resolved).toBe(false);
        request.flush({ userId: USER.id, currency: "EUR", locale: "es-ES", theme: "LIGHT", updatedAt: null });
        await done;
        expect(resolved).toBe(true);
        expect(formatCurrency()).toBe("EUR");
        expect(formatLocale()).toBe("es-ES");
        sessionStorage.clear();
    });
});
