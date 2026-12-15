import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField } from "@angular/forms/signals";
import { CheckboxComponent } from "./checkbox.component";

@Component({
    imports: [CheckboxComponent],
    template: `<zx-checkbox
        label="Mantener sesión iniciada en este equipo"
        hint="Cierra sesión al terminar."
        [(checked)]="on"
        [disabled]="disabled()"
    />`,
})
class HostComponent {
    readonly on = signal(false);
    readonly disabled = signal(false);
}

@Component({
    imports: [CheckboxComponent, FormField],
    template: `<zx-checkbox label="Recordar" [formField]="f.remember" />`,
})
class FormHostComponent {
    readonly model = signal({ remember: false });
    readonly f = form(this.model);
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!input) {
        throw new Error("checkbox no encontrado");
    }
    return { fixture, host: fixture.componentInstance, root, input };
}

describe("CheckboxComponent", () => {
    it("la etiqueta está enlazada con la casilla nativa y mide al menos 44 px", () => {
        const { root, input } = setup();
        const label = root.querySelector("label");
        expect(label?.htmlFor).toBe(input.id);
        expect(label?.textContent).toContain("Mantener sesión iniciada en este equipo");
        expect(label?.classList.contains("min-h-11")).toBe(true);
    });

    it("nace desmarcada y un clic (lo que hacen Espacio y la etiqueta) actualiza el modelo", () => {
        const { fixture, host, input } = setup();
        expect(input.checked).toBe(false);
        input.click();
        fixture.detectChanges();
        expect(host.on()).toBe(true);
        expect(input.checked).toBe(true);
        input.click();
        fixture.detectChanges();
        expect(host.on()).toBe(false);
    });

    it("pulsar la etiqueta alterna la casilla", () => {
        const { fixture, host, root } = setup();
        root.querySelector("label")?.click();
        fixture.detectChanges();
        expect(host.on()).toBe(true);
    });

    it("refleja un cambio del modelo en la casilla y en el icono de marca", () => {
        const { fixture, host, root, input } = setup();
        const mark = root.querySelector(".material-symbols-outlined");
        expect(mark?.classList.contains("opacity-0")).toBe(true);
        host.on.set(true);
        fixture.detectChanges();
        expect(input.checked).toBe(true);
        expect(mark?.classList.contains("opacity-0")).toBe(false);
    });

    it("la ayuda describe la casilla", () => {
        const { root, input } = setup();
        const hint = root.querySelector(`[id="${input.getAttribute("aria-describedby") ?? ""}"]`);
        expect(hint?.textContent.trim()).toBe("Cierra sesión al terminar.");
    });

    it("deshabilitada no cambia", () => {
        const { fixture, host, input } = setup();
        host.disabled.set(true);
        fixture.detectChanges();
        expect(input.disabled).toBe(true);
        input.click();
        expect(host.on()).toBe(false);
    });

    it("usa tokens del tema y la animación de cambio de estado, sin colores fijos", () => {
        const { root } = setup();
        const box = root.querySelector("label span.rounded-sm");
        expect(box?.className).toContain("duration-state-change");
        expect(box?.className).toContain("bg-surface");
        expect(root.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    });

    it("se integra con [formField]", () => {
        const fixture = TestBed.createComponent(FormHostComponent);
        fixture.detectChanges();
        const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>("input");
        expect(input?.checked).toBe(false);
        input?.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.model().remember).toBe(true);
        fixture.componentInstance.model.set({ remember: false });
        fixture.detectChanges();
        expect(input?.checked).toBe(false);
    });
});
