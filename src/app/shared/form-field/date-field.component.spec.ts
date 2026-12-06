import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField } from "@angular/forms/signals";
import { query, queryInput, queryLabel } from "@app/testing/dom";
import { DateFieldComponent } from "./date-field.component";

@Component({
    imports: [DateFieldComponent],
    template: `
        <zx-date-field
            label="Fecha"
            [min]="min()"
            [touched]="touched()"
            [invalid]="invalid()"
            [disabled]="disabled()"
            [errors]="errors()"
            [(value)]="value"
            (touch)="touches.set(touches() + 1)"
        />
    `,
})
class PlainHostComponent {
    readonly min = signal<string | undefined>(undefined);
    readonly value = signal("2026-12-06");
    readonly touched = signal(false);
    readonly invalid = signal(false);
    readonly disabled = signal(false);
    readonly errors = signal<{ kind: string; message?: string }[]>([]);
    readonly touches = signal(0);
}

@Component({
    imports: [DateFieldComponent, FormField],
    template: `<zx-date-field label="Desde" [formField]="f.from" />`,
})
class FormHostComponent {
    readonly model = signal({ from: "" });
    readonly f = form(this.model);
}

function plain() {
    const fixture = TestBed.createComponent(PlainHostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, el, input: () => queryInput(el, "input") };
}

describe("DateFieldComponent", () => {
    it("es un input de tipo fecha con la etiqueta enlazada y 44 px", () => {
        const { el, input } = plain();
        expect(input().type).toBe("date");
        expect(queryLabel(el, "label").htmlFor).toBe(input().id);
        expect(input().classList.contains("min-h-11")).toBe(true);
        expect(input().value).toBe("2026-12-06");
    });

    it("escribe el valor civil YYYY-MM-DD sin transformarlo", () => {
        const { fixture, host, input } = plain();
        input().value = "2026-11-01";
        input().dispatchEvent(new Event("input"));
        fixture.detectChanges();
        expect(host.value()).toBe("2026-11-01");
    });

    it("con Signal Forms escribe en el modelo", () => {
        const fixture = TestBed.createComponent(FormHostComponent);
        fixture.detectChanges();
        const input = queryInput(fixture.nativeElement as HTMLElement, "input");
        input.value = "2026-12-01";
        input.dispatchEvent(new Event("input"));
        expect(fixture.componentInstance.model().from).toBe("2026-12-01");
    });

    it("aplica min solo si existe", () => {
        const { fixture, host, input } = plain();
        expect(input().hasAttribute("min")).toBe(false);
        host.min.set("2026-12-01");
        fixture.detectChanges();
        expect(input().getAttribute("min")).toBe("2026-12-01");
    });

    it("muestra errores solo con touched e invalid, y se deshabilita", () => {
        const { fixture, host, el, input } = plain();
        host.invalid.set(true);
        host.errors.set([{ kind: "server", message: "Fecha mala." }]);
        fixture.detectChanges();
        expect(el.querySelector("ul")).toBeNull();
        host.touched.set(true);
        host.disabled.set(true);
        fixture.detectChanges();
        expect(query(el, "ul").textContent.replace("error", "").trim()).toBe("Fecha mala.");
        expect(input().getAttribute("aria-invalid")).toBe("true");
        expect(input().disabled).toBe(true);
        input().dispatchEvent(new Event("blur"));
        expect(host.touches()).toBe(1);
    });
});
