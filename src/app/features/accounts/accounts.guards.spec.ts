import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlTree } from "@angular/router";
import { AuthService, type AuthStatus, type GlobalRole } from "@app/core/auth";
import { writeAccessGuard } from "./accounts.guards";

const none = undefined as never;

function setup(status: AuthStatus, role: GlobalRole | null = "MEMBER") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: AuthService, useValue: { status: signal(status), role: signal(role) } },
        ],
    });
}

describe("writeAccessGuard", () => {
    it("un lector es redirigido a /cuentas", () => {
        setup("authenticated", "READER");
        const result = TestBed.runInInjectionContext(() => writeAccessGuard(none, none));
        expect(result).toBeInstanceOf(UrlTree);
        expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe("/cuentas");
    });

    it.each(["MEMBER", "HOUSEHOLD_ADMIN"] as const)("%s puede pasar", (role) => {
        setup("authenticated", role);
        expect(TestBed.runInInjectionContext(() => writeAccessGuard(none, none))).toBe(true);
    });
});
