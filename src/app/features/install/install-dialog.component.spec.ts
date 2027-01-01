import { DIALOG_DATA } from "@angular/cdk/dialog";
import { TestBed } from "@angular/core/testing";
import { ModalSession } from "@app/shared/modal/modal-session";
import { query, queryButton } from "@app/testing/dom";
import { convertToParamMap } from "@angular/router";
import { InstallDialogComponent } from "./install-dialog.component";
import routes from "./install-modal.routes";

describe("InstallDialogComponent", () => {
    it("muestra el título, los tres pasos, la nota y «Entendido», que cierra (R5)", () => {
        const host = { requestClose: vi.fn(() => Promise.resolve()), complete: () => Promise.resolve() };
        const session = new ModalSession(convertToParamMap({}), "md", "t", "d", host);
        TestBed.configureTestingModule({ providers: [{ provide: DIALOG_DATA, useValue: { session } }] });
        const fixture = TestBed.createComponent(InstallDialogComponent);
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        expect(query(root, "h2").textContent.trim()).toBe("Instalar Zaldeo");
        expect([...root.querySelectorAll("ol li")].map((step) => step.textContent.trim())).toEqual([
            "Toca Compartir en el navegador.",
            "Elige «Agregar a inicio».",
            "Toca «Agregar».",
        ]);
        expect(root.textContent).toContain("Después tendrás que iniciar sesión en la app instalada.");
        const done = queryButton(root, "[zxModalFooter] button");
        expect(done.textContent.trim()).toBe("Entendido");
        done.click();
        expect(host.requestClose).toHaveBeenCalledTimes(1);
    });

    it("la ruta usa el anfitrión de modales, sin confirmación al salir (R5)", () => {
        expect(routes[0]?.data?.["modal"]).toMatchObject({ size: "md" });
        expect(routes[0]?.data?.["modal"]).not.toHaveProperty("discard");
        expect(routes[0]?.canDeactivate).toHaveLength(1);
    });
});
