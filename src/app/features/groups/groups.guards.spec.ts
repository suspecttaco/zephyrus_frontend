import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlTree } from "@angular/router";
import { AuthService, type AuthStatus, type GlobalRole } from "@app/core/auth";
import { groupCreateGuard } from "./groups.guards";

const none = undefined as never;

function setup(role: GlobalRole | null, status: AuthStatus = "authenticated") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: AuthService, useValue: { status: signal(status), role: signal(role) } },
        ],
    });
}

describe("groupCreateGuard", () => {
    it("un lector global es redirigido a /grupo", () => {
        setup("READER");
        const result = TestBed.runInInjectionContext(() => groupCreateGuard(none, none));
        expect(result).toBeInstanceOf(UrlTree);
        expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe("/grupo");
    });

    it.each(["MEMBER", "HOUSEHOLD_ADMIN"] as const)("%s puede pasar", (role) => {
        setup(role);
        expect(TestBed.runInInjectionContext(() => groupCreateGuard(none, none))).toBe(true);
    });
});
