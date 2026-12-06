import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type AuthStatus, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService } from "@app/shared";
import { unsavedAccountChangesGuard, writeAccessGuard } from "./accounts.guards";

const none = undefined as never;

function setup(status: AuthStatus, role: GlobalRole | null = "MEMBER", answer = true) {
    const confirm = vi.fn().mockResolvedValue(answer);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: AuthService, useValue: { status: signal(status), role: signal(role) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    return { confirm };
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

describe("unsavedAccountChangesGuard", () => {
    const run = (dirty: boolean) =>
        TestBed.runInInjectionContext(() =>
            unsavedAccountChangesGuard(
                { hasUnsavedChanges: () => dirty },
                none as ActivatedRouteSnapshot,
                none as RouterStateSnapshot,
                none as RouterStateSnapshot,
            ),
        );

    it("sin cambios deja salir sin preguntar", () => {
        const { confirm } = setup("authenticated");
        expect(run(false)).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("con cambios pregunta con los textos exactos y devuelve la respuesta", async () => {
        const { confirm } = setup("authenticated", "MEMBER", false);
        await expect(run(true)).resolves.toBe(false);
        expect(confirm).toHaveBeenCalledExactlyOnceWith({
            title: "¿Descartar los cambios?",
            message: "Los cambios que hiciste en la cuenta no se han guardado.",
            confirmLabel: "Descartar",
            cancelLabel: "Seguir editando",
            destructive: true,
        });
    });

    it("si la respuesta es afirmativa deja salir", async () => {
        setup("authenticated", "MEMBER", true);
        await expect(run(true)).resolves.toBe(true);
    });

    it.each(["anonymous", "checking"] as const)("con la sesión %s no pregunta", (status) => {
        const { confirm } = setup(status);
        expect(run(true)).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });
});
