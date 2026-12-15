import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlTree } from "@angular/router";
import { AuthService, type AuthStatus, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService } from "@app/shared";
import { groupCreateGuard, unsavedGroupChangesGuard } from "./groups.guards";

const none = undefined as never;

function setup(role: GlobalRole | null, answer = true, status: AuthStatus = "authenticated") {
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

describe("unsavedGroupChangesGuard", () => {
    const run = (dirty: boolean) =>
        TestBed.runInInjectionContext(() =>
            unsavedGroupChangesGuard({ hasUnsavedChanges: () => dirty }, none, none, none),
        );

    it("sin cambios deja salir sin preguntar", () => {
        const { confirm } = setup("MEMBER");
        expect(run(false)).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("con cambios pregunta con el texto del grupo y respeta la respuesta", async () => {
        const { confirm } = setup("MEMBER", false);
        expect(await run(true)).toBe(false);
        expect(confirm).toHaveBeenCalledWith(
            expect.objectContaining({ title: "¿Descartar los cambios?", confirmLabel: "Descartar" }),
        );
    });
});
