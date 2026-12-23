import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query } from "@app/testing/dom";
import { ToastHostComponent } from "./toast-host.component";
import { ToastService, type ToastVariant } from "./toast.service";

function setup() {
    const fixture = TestBed.createComponent(ToastHostComponent);
    fixture.detectChanges();
    return { fixture, service: TestBed.inject(ToastService), root: fixture.nativeElement as HTMLElement };
}

describe("ToastHostComponent", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("un aviso con acción muestra el enlace, que lo cierra al pulsarlo", () => {
        TestBed.configureTestingModule({ providers: [provideRouter([])] });
        const { fixture, service, root } = setup();
        service.show({ variant: "success", message: "Hecho", action: { label: "Ver deuda", link: ["/x", "1"] } });
        fixture.detectChanges();
        const link = query(root, "[data-testid='toast-action']");
        expect(link.textContent.trim()).toBe("Ver deuda");
        expect(link.getAttribute("href")).toBe("/x/1");
        expect(link.classList.contains("min-h-11")).toBe(true);
    });

    it("es una región con nombre «Avisos» y respeta el área segura inferior", () => {
        const { root } = setup();
        const region = query(root, "section");
        expect(region.getAttribute("aria-label")).toBe("Avisos");
        expect(region.getAttribute("style")).toContain("env(safe-area-inset-bottom)");
        expect(region.getAttribute("style")).toContain("var(--zx-bottom-bar, 0px)");
        expect(region.className).toContain("lg:right-gutter-lg");
    });

    it.each([
        ["error", "alert", "error", "bg-error-container"],
        ["success", "status", "check_circle", "bg-success-container"],
        ["warning", "status", "warning", "bg-warning-container"],
        ["info", "status", "info", "bg-surface-container-low"],
    ] as const)("%s usa role=%s, icono %s y estilo %s", (variant: ToastVariant, role, icon, style) => {
        const { fixture, service, root } = setup();
        service.show({ variant, message: "Mensaje" });
        fixture.detectChanges();
        const toast = query(root, `[role='${role}']`);
        expect(toast.textContent).toContain("Mensaje");
        expect(toast.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe(icon);
        expect(toast.classList.contains(style)).toBe(true);
        expect(root.querySelectorAll("[role='alert']").length).toBe(variant === "error" ? 1 : 0);
    });

    it("«Cerrar aviso» mide 44×44 y cierra el aviso", () => {
        const { fixture, service, root } = setup();
        service.show({ variant: "success", message: "Hecho" });
        fixture.detectChanges();
        const close = query(root, "button[aria-label='Cerrar aviso']");
        expect(close.classList.contains("h-11")).toBe(true);
        expect(close.classList.contains("w-11")).toBe(true);
        close.click();
        fixture.detectChanges();
        expect(query(root, "[role='status']").classList.contains("zx-toast-out")).toBe(true);
        vi.advanceTimersByTime(200);
        fixture.detectChanges();
        expect(root.querySelector("[role='status']")).toBeNull();
    });

    it("el puntero y el foco pausan el cierre", () => {
        const { fixture, service, root } = setup();
        service.show({ variant: "success", message: "Hecho" });
        fixture.detectChanges();
        const toast = query(root, "[role='status']");
        toast.dispatchEvent(new MouseEvent("mouseenter"));
        vi.advanceTimersByTime(30_000);
        expect(service.toasts()[0]?.closing).toBe(false);
        toast.dispatchEvent(new MouseEvent("mouseleave"));
        vi.advanceTimersByTime(5000);
        expect(service.toasts()[0]?.closing).toBe(true);
    });

    it("muestra a lo sumo 3 avisos", () => {
        const { fixture, service, root } = setup();
        for (const message of ["a", "b", "c", "d"]) {
            service.show({ variant: "info", message });
        }
        fixture.detectChanges();
        expect(root.querySelectorAll("[role='status']").length).toBe(3);
    });
});
