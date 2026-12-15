import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type AuthStatus, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService } from "@app/shared";
import { recurringWriteGuard, unsavedRecurringChangesGuard } from "./recurring.guards";

const none = undefined as never;

function setup(role: GlobalRole = "MEMBER", answer = true) {
    const confirm = vi.fn().mockResolvedValue(answer);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: AuthService, useValue: { status: signal<AuthStatus>("authenticated"), role: signal(role) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    return { confirm };
}

describe("recurringWriteGuard", () => {
    it("un lector es redirigido a /pagos-recurrentes, no a /cuentas", () => {
        setup("READER");
        const result = TestBed.runInInjectionContext(() => recurringWriteGuard(none, none));
        expect(result).toBeInstanceOf(UrlTree);
        expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe("/pagos-recurrentes");
    });

    it.each(["MEMBER", "HOUSEHOLD_ADMIN"] as const)("%s puede pasar", (role) => {
        setup(role);
        expect(TestBed.runInInjectionContext(() => recurringWriteGuard(none, none))).toBe(true);
    });
});

describe("unsavedRecurringChangesGuard", () => {
    const run = (dirty: boolean) =>
        TestBed.runInInjectionContext(() =>
            unsavedRecurringChangesGuard(
                { hasUnsavedChanges: () => dirty },
                none as ActivatedRouteSnapshot,
                none as RouterStateSnapshot,
                none as RouterStateSnapshot,
            ),
        );

    it("sin cambios deja salir sin preguntar", () => {
        const { confirm } = setup();
        expect(run(false)).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("con cambios pregunta con el texto del pago recurrente", async () => {
        const { confirm } = setup("MEMBER", false);
        expect(await run(true)).toBe(false);
        expect(confirm).toHaveBeenCalledWith(
            expect.objectContaining({
                title: "¿Descartar los cambios?",
                message: "Los datos del pago recurrente no se han guardado.",
                confirmLabel: "Descartar",
                cancelLabel: "Seguir editando",
                destructive: true,
            }),
        );
    });
});
