import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { AlertComponent, type AlertVariant } from "./alert.component";
import { query } from "@app/testing/dom";

@Component({
    imports: [AlertComponent],
    template: `<zx-alert [variant]="variant()" [icon]="icon()">Mensaje de prueba</zx-alert>`,
})
class HostComponent {
    readonly variant = signal<AlertVariant>("error");
    readonly icon = signal<string | undefined>(undefined);
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const alert = query(fixture.nativeElement as HTMLElement, "zx-alert");
    return { fixture, host: fixture.componentInstance, alert };
}

describe("AlertComponent", () => {
    it("aparece con la entrada de mensajes (zx-error-msg)", () => {
        expect(setup().alert.classList.contains("zx-error-msg")).toBe(true);
    });

    it("error: role=alert, tokens de error, icono error y contenido proyectado", () => {
        const { alert } = setup();
        expect(alert.getAttribute("role")).toBe("alert");
        expect(alert.classList.contains("bg-error-container")).toBe(true);
        expect(alert.classList.contains("text-on-error-container")).toBe(true);
        expect(alert.querySelector(".material-symbols-outlined")?.textContent).toBe("error");
        expect(alert.querySelector(".material-symbols-outlined")?.getAttribute("aria-hidden")).toBe("true");
        expect(alert.textContent).toContain("Mensaje de prueba");
    });

    it("warning: role=status, tokens de advertencia e icono warning", () => {
        const { fixture, host, alert } = setup();
        host.variant.set("warning");
        fixture.detectChanges();
        expect(alert.getAttribute("role")).toBe("status");
        expect(alert.classList.contains("bg-warning-container")).toBe(true);
        expect(alert.classList.contains("border-outline-variant")).toBe(true);
        expect(alert.querySelector(".material-symbols-outlined")?.textContent).toBe("warning");
    });

    it("info: role=status, superficie neutra con borde y icono info", () => {
        const { fixture, host, alert } = setup();
        host.variant.set("info");
        fixture.detectChanges();
        expect(alert.getAttribute("role")).toBe("status");
        expect(alert.classList.contains("bg-surface-container-low")).toBe(true);
        expect(alert.classList.contains("border-outline-variant")).toBe(true);
        expect(alert.querySelector(".material-symbols-outlined")?.textContent).toBe("info");
    });

    it("permite cambiar el icono (lock_clock)", () => {
        const { fixture, host, alert } = setup();
        host.icon.set("lock_clock");
        fixture.detectChanges();
        expect(alert.querySelector(".material-symbols-outlined")?.textContent).toBe("lock_clock");
    });
});
