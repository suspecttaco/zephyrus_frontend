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
    session = new ModalSession(convertToParamMap({}), "xl", "t-id", "d-id", {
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
            host.session = new ModalSession(convertToParamMap({}), "xl", "t", "d", {
                requestClose,
                complete: () => Promise.resolve(),
            });
        });
        const button = query(el, "header button");
        expect(button.getAttribute("aria-label")).toBe("Cerrar modal");
        expect(button.classList.contains("h-10!")).toBe(true);
        expect(button.classList.contains("w-10!")).toBe(true);
        expect(button.classList.contains("border-0!")).toBe(true);
        button.click();
        expect(requestClose).toHaveBeenCalledOnce();
    });

    it("el cuerpo desplaza y el pie queda aparte; sin pie el contenedor se oculta (empty:hidden)", () => {
        const { el, host, fixture } = setup();
        expect(query(el, "#body").parentElement?.parentElement?.className).toContain("overflow-y-auto");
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

    describe("hoja adaptable", () => {
        let inner = 200;
        const observers: (() => void)[] = [];
        const disconnected: boolean[] = [];

        beforeEach(() => {
            inner = 200;
            observers.length = 0;
            disconnected.length = 0;
            vi.stubGlobal(
                "ResizeObserver",
                class {
                    constructor(callback: () => void) {
                        observers.push(callback);
                    }
                    observe() {
                        return undefined;
                    }
                    disconnect() {
                        disconnected.push(true);
                    }
                },
            );
            vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
                if (this.tagName === "HEADER") {
                    return 60;
                }
                if (this.tagName === "FOOTER") {
                    return 50;
                }
                return this.parentElement?.classList.contains("overflow-y-auto") === true ? inner : 0;
            });
        });

        afterEach(() => {
            vi.unstubAllGlobals();
            vi.restoreAllMocks();
        });

        it("en móvil toma el alto natural del contenido y el tope de 92 % del alto de la ventana", async () => {
            const { fixture, frame } = setup((host) => {
                host.session.mobile.set(true);
            });
            await fixture.whenStable();
            fixture.detectChanges();
            expect(frame.classList.contains("zx-sheet-fit")).toBe(true);
            expect(frame.style.height).toBe("310px");
            inner = 5000;
            for (const callback of observers) {
                callback();
            }
            fixture.detectChanges();
            expect(Number.parseFloat(frame.style.height)).toBeCloseTo(window.innerHeight * 0.92, 1);
            inner = 100;
            for (const callback of observers) {
                callback();
            }
            fixture.detectChanges();
            expect(frame.style.height).toBe("210px");
        });

        it("al destruir el marco desconecta el observador sin errores de contexto de inyección", async () => {
            const { fixture } = setup((host) => {
                host.session.mobile.set(true);
            });
            await fixture.whenStable();
            fixture.detectChanges();
            expect(disconnected).toHaveLength(0);
            fixture.destroy();
            expect(disconnected).toHaveLength(1);
        });

        it("en escritorio no fija altura ni lleva la transición de la hoja", async () => {
            const { fixture, frame } = setup();
            await fixture.whenStable();
            fixture.detectChanges();
            expect(frame.style.height).toBe("");
            expect(frame.classList.contains("zx-sheet-fit")).toBe(false);
        });
    });
});

describe("ModalFrameComponent: medidas y campos del mockup", () => {
    it("en la hoja móvil «Cerrar» conserva los 44 px", () => {
        const { el } = setup((host) => {
            host.session.mobile.set(true);
        });
        const button = query(el, "header button");
        expect(button.classList.contains("h-11")).toBe(true);
        expect(button.classList.contains("h-10!")).toBe(false);
    });

    it("da a sus campos el fondo `surface-container-low`", () => {
        const { frame } = setup();
        expect(frame.classList.contains("[--zx-field-bg:var(--zx-surface-container-low)]")).toBe(true);
    });

    it("`compactLabels` baja los rótulos de campo a label-md", () => {
        const fixture = TestBed.createComponent(ModalFrameComponent);
        fixture.componentRef.setInput("session", new HostComponent().session);
        fixture.componentRef.setInput("title", "Agregar");
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        const body = () => query(root, "header").nextElementSibling as HTMLElement;
        const compact = "[&_[data-field-label]]:text-label-md";
        expect(body().classList.contains(compact)).toBe(false);
        fixture.componentRef.setInput("compactLabels", true);
        fixture.detectChanges();
        expect(body().classList.contains(compact)).toBe(true);
    });
});

@Component({
    imports: [ModalFrameComponent],
    template: `
        <zx-modal-frame [session]="session" title="Avisos" [stacked]="true" [flush]="true">
            <button zxModalActions type="button" id="action">Actualizar</button>
            <p>Cuerpo</p>
        </zx-modal-frame>
    `,
})
class ActionsHostComponent {
    session = new ModalSession(convertToParamMap({}), "3xl", "t-id", "d-id", {
        requestClose: () => Promise.resolve(),
        complete: () => Promise.resolve(),
    });
}

describe("ModalFrameComponent con acciones y cuerpo a sangre", () => {
    it("proyecta las acciones junto a «Cerrar», apila la cabecera y quita el relleno del cuerpo", () => {
        const fixture = TestBed.createComponent(ActionsHostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const header = query(el, "header");
        expect(header.classList.contains("flex-col")).toBe(true);
        const action = query(header, "#action");
        expect(action.parentElement?.querySelector("button[aria-label='Cerrar modal']")).not.toBeNull();
        const body = query(el, "p").parentElement?.parentElement;
        expect(body?.className).not.toContain("px-gutter-md");
    });
});
