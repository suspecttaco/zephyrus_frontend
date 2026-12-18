import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { AuthService, type AuthStatus } from "@app/core/auth";
import { ConfirmDialogService } from "@app/shared";
import type { ProfilePageComponent } from "./profile-page.component";
import { unsavedChangesGuard } from "./unsaved-changes.guard";

function setup(status: AuthStatus, dirty: boolean, answer = true) {
    const discardChanges = vi.fn();
    const confirm = vi.fn().mockResolvedValue(answer);
    TestBed.configureTestingModule({
        providers: [
            { provide: AuthService, useValue: { status: signal(status) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const component = { hasUnsavedChanges: () => dirty, discardChanges } as unknown as ProfilePageComponent;
    const run = () =>
        TestBed.runInInjectionContext(() =>
            unsavedChangesGuard(
                component,
                undefined as unknown as ActivatedRouteSnapshot,
                undefined as unknown as RouterStateSnapshot,
                undefined as unknown as RouterStateSnapshot,
            ),
        );
    return { confirm, run, discardChanges };
}

describe("unsavedChangesGuard", () => {
    it("sin cambios deja salir sin preguntar", () => {
        const { confirm, run } = setup("authenticated", false);
        expect(run()).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("con cambios pregunta con los textos exactos y devuelve la respuesta", async () => {
        const accepted = setup("authenticated", true, true);
        await expect(accepted.run()).resolves.toBe(true);
        expect(accepted.confirm).toHaveBeenCalledExactlyOnceWith({
            title: "¿Descartar los cambios?",
            message: "Los cambios que hiciste en tu perfil no se han guardado.",
            confirmLabel: "Descartar",
            cancelLabel: "Seguir editando",
            destructive: true,
        });
        TestBed.resetTestingModule();
        const refused = setup("authenticated", true, false);
        await expect(refused.run()).resolves.toBe(false);
    });

    it.each(["anonymous", "checking"] as const)("no actúa si la sesión está %s", (status) => {
        const { confirm, run } = setup(status, true);
        expect(run()).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("descartar restablece los selectores de preferencias y seguir editando no", async () => {
        const accepted = setup("authenticated", true, true);
        await accepted.run();
        expect(accepted.discardChanges).toHaveBeenCalledTimes(1);
        TestBed.resetTestingModule();
        const refused = setup("authenticated", true, false);
        await refused.run();
        expect(refused.discardChanges).not.toHaveBeenCalled();
    });
});
