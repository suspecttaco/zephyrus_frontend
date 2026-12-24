import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { queryButton } from "@app/testing/dom";
import { SwitchComponent } from "./switch.component";

@Component({
    imports: [SwitchComponent],
    template: `<zx-switch label="Modo oscuro" hint="Se guarda solo aquí." [(checked)]="on" [disabled]="disabled()" />`,
})
class HostComponent {
    readonly on = signal(false);
    readonly disabled = signal(false);
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, root, button: queryButton(root, "button") };
}

describe("SwitchComponent", () => {
    it("expone role=switch, aria-checked y 44 px de alto", () => {
        const { root, button } = setup();
        expect(button.getAttribute("role")).toBe("switch");
        expect(button.getAttribute("aria-checked")).toBe("false");
        expect(button.classList.contains("min-h-11")).toBe(true);
        expect(root.querySelector("zx-switch")?.classList.contains("min-h-11")).toBe(true);
    });

    it("la etiqueta y la ayuda nombran y describen el interruptor", () => {
        const { button } = setup();
        const label = document.getElementById(button.getAttribute("aria-labelledby") ?? "");
        const hint = document.getElementById(button.getAttribute("aria-describedby") ?? "");
        expect(label?.textContent.trim()).toBe("Modo oscuro");
        expect(hint?.textContent.trim()).toBe("Se guarda solo aquí.");
    });

    it("clic y teclado (Espacio e Intro disparan el clic nativo) alternan el modelo", () => {
        const { fixture, host, button } = setup();
        button.click();
        fixture.detectChanges();
        expect(host.on()).toBe(true);
        expect(button.getAttribute("aria-checked")).toBe("true");
        expect(button.querySelector(".translate-x-5")).not.toBeNull();
        button.click();
        fixture.detectChanges();
        expect(host.on()).toBe(false);
        expect(button.tagName).toBe("BUTTON");
        expect(button.type).toBe("button");
    });

    it("deshabilitado no cambia", () => {
        const { fixture, host, button } = setup();
        host.disabled.set(true);
        fixture.detectChanges();
        expect(button.disabled).toBe(true);
        button.click();
        expect(host.on()).toBe(false);
    });

    it("apagado lleva contorno y botón oscuro en los dos tamaños; encendido no", () => {
        for (const large of [false, true]) {
            const fixture = TestBed.createComponent(SwitchComponent);
            fixture.componentRef.setInput("label", "Modo");
            fixture.componentRef.setInput("large", large);
            fixture.detectChanges();
            const button = queryButton(fixture.nativeElement as HTMLElement, "button");
            const track = button.firstElementChild as HTMLElement;
            const knob = track.firstElementChild as HTMLElement;
            const outline = large ? "border-outline" : "ring-outline";
            expect(track.classList.contains(outline)).toBe(true);
            expect(knob.classList.contains("bg-on-surface-variant")).toBe(true);
            button.click();
            fixture.detectChanges();
            expect(track.classList.contains(outline)).toBe(false);
            expect(knob.classList.contains("bg-on-surface-variant")).toBe(false);
        }
    });
});
