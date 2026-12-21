import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { convertToParamMap } from "@angular/router";
import { query } from "@app/testing/dom";
import { ModalFrameComponent } from "./modal-frame.component";
import { ModalSession } from "./modal-session";

@Component({
    imports: [ModalFrameComponent],
    template: `
        <zx-modal-frame [session]="session" title="Agregar" [subtitle]="subtitle()">
            <p id="body">Cuerpo</p>
            @if (withFooter()) {
                <div zxModalFooter id="footer">Pie</div>
            }
        </zx-modal-frame>
    `,
})
class HostComponent {
    readonly subtitle = signal<string | undefined>("Subtítulo");
    readonly withFooter = signal(true);
    session = new ModalSession(convertToParamMap({}), "xl", false, "t-id", "d-id", {
        requestClose: () => Promise.resolve(),
        complete: () => Promise.resolve(),
    });
}

function setup(mutate: (host: HostComponent) => void = () => undefined) {
    const fixture = TestBed.createComponent(HostComponent);
    mutate(fixture.componentInstance);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, el, frame: query(el, "zx-modal-frame") };
}

describe("ModalFrameComponent", () => {
    it("muestra título y subtítulo con los ids que enlaza el diálogo y un h2 para el título", () => {
        const { el } = setup();
        const title = query(el, "h2");
        expect(title.id).toBe("t-id");
        expect(title.textContent.trim()).toBe("Agregar");
        expect(query(el, "#d-id").textContent.trim()).toBe("Subtítulo");
    });

    it("sin subtítulo no pinta el párrafo descriptivo", () => {
        const { el } = setup((host) => {
            host.subtitle.set(undefined);
        });
        expect(el.querySelector("#d-id")).toBeNull();
    });

    it("la «x» llama a requestClose con nombre accesible «Cerrar» y objetivo de 44 px", () => {
        const requestClose = vi.fn().mockResolvedValue(undefined);
        const { el } = setup((host) => {
            host.session = new ModalSession(convertToParamMap({}), "xl", false, "t", "d", {
                requestClose,
                complete: () => Promise.resolve(),
            });
        });
        const button = query(el, "header button");
        expect(button.getAttribute("aria-label")).toBe("Cerrar modal");
        expect(button.className).toContain("h-11");
        expect(button.className).toContain("w-11");
        button.click();
        expect(requestClose).toHaveBeenCalledOnce();
    });

    it("el cuerpo desplaza y el pie queda aparte; sin pie el contenedor se oculta (empty:hidden)", () => {
        const { el, host, fixture } = setup();
        expect(query(el, "#body").parentElement?.className).toContain("overflow-y-auto");
        expect(query(el, "footer").contains(query(el, "#footer"))).toBe(true);
        host.withFooter.set(false);
        fixture.detectChanges();
        expect(query(el, "footer").className).toContain("empty:hidden");
        expect(el.querySelector("#footer")).toBeNull();
    });

    it("en escritorio entra con zx-surface-in, tiene esquinas completas y no fija altura", () => {
        const { frame } = setup();
        expect(frame.classList.contains("zx-surface-in")).toBe(true);
        expect(frame.classList.contains("zx-sheet-panel")).toBe(false);
        expect(frame.className).toContain("rounded-lg");
        expect(frame.style.height).toBe("");
    });

    it("al cerrar en escritorio sale con zx-surface-out", () => {
        const { frame, host, fixture } = setup();
        host.session.closing.set(true);
        fixture.detectChanges();
        expect(frame.classList.contains("zx-surface-out")).toBe(true);
        expect(frame.classList.contains("zx-surface-in")).toBe(false);
    });

    it("bajo 640 px es una hoja inferior con zx-sheet-panel, tope de 92 % y sale con zx-sheet-out", () => {
        const { frame, host, fixture } = setup((h) => {
            h.session.mobile.set(true);
        });
        expect(frame.classList.contains("zx-sheet-panel")).toBe(true);
        expect(frame.className).toContain("rounded-t-lg");
        expect(frame.style.maxHeight).toContain("92dvh");
        host.session.closing.set(true);
        fixture.detectChanges();
        expect(frame.classList.contains("zx-sheet-out")).toBe(true);
        expect(frame.classList.contains("zx-sheet-panel")).toBe(false);
    });

    it("la variante tall fija la altura de la hoja y la normal solo el tope", () => {
        const tall = setup((host) => {
            host.session = new ModalSession(convertToParamMap({}), "xl", true, "t", "d", {
                requestClose: () => Promise.resolve(),
                complete: () => Promise.resolve(),
            });
            host.session.mobile.set(true);
        });
        expect(tall.frame.style.height).toContain("92dvh");
        TestBed.resetTestingModule();
        const auto = setup((host) => {
            host.session.mobile.set(true);
        });
        expect(auto.frame.style.height).toBe("");
    });
});
