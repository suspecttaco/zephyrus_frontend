import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from "@angular/router";
import { AuthService, type AuthStatus } from "@app/core/auth";
import { ConfirmDialogService } from "../dialog/confirm-dialog.service";
import { createUnsavedChangesGuard } from "./unsaved-changes.guard";

const TEXTS = {
    discardTitle: "Título propio",
    discardMessage: "Mensaje propio",
    discardConfirm: "Salir",
    discardCancel: "Quedarme",
};

function setup(status: AuthStatus, answer = true) {
    const confirm = vi.fn().mockResolvedValue(answer);
    TestBed.configureTestingModule({
        providers: [
            { provide: AuthService, useValue: { status: signal(status) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    return { confirm };
}

const run = (dirty: boolean) =>
    TestBed.runInInjectionContext(() =>
        createUnsavedChangesGuard(TEXTS)(
            { hasUnsavedChanges: () => dirty },
            undefined as never as ActivatedRouteSnapshot,
            undefined as never as RouterStateSnapshot,
            undefined as never as RouterStateSnapshot,
        ),
    );

describe("createUnsavedChangesGuard", () => {
    it("sin cambios deja salir sin preguntar", () => {
        const { confirm } = setup("authenticated");
        expect(run(false)).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("con cambios abre la confirmación con los textos recibidos y respeta la respuesta", async () => {
        const { confirm } = setup("authenticated", false);
        await expect(run(true)).resolves.toBe(false);
        expect(confirm).toHaveBeenCalledExactlyOnceWith({
            title: "Título propio",
            message: "Mensaje propio",
            confirmLabel: "Salir",
            cancelLabel: "Quedarme",
            destructive: true,
        });
    });

    it("si la respuesta es afirmativa deja salir", async () => {
        setup("authenticated", true);
        await expect(run(true)).resolves.toBe(true);
    });

    it.each(["anonymous", "checking"] as const)("con la sesión %s no pregunta", (status) => {
        const { confirm } = setup(status);
        expect(run(true)).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });
});
