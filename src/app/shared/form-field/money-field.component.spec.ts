import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField, validate } from "@angular/forms/signals";
import { query, queryInput, queryLabel } from "@app/testing/dom";
import { MoneyFieldComponent } from "./money-field.component";

@Component({
    imports: [MoneyFieldComponent, FormField],
    template: `<zx-money-field label="Límite de crédito" hint="En pesos." [formField]="f.limit" />`,
})
class HostComponent {
    readonly model = signal({ limit: "" });
    readonly f = form(this.model, (path) => {
        validate(path.limit, ({ value }) =>
            value() === "0" ? { kind: "min", message: "Debe ser mayor que cero." } : undefined,
        );
    });
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, el, input: () => queryInput(el, "input") };
}

describe("MoneyFieldComponent", () => {
    it("por defecto es de tamaño normal y con `large` el monto se agranda", () => {
        const { fixture, input } = setup();
        expect(input().className).not.toContain("text-title-lg!");
        const large = TestBed.createComponent(MoneyFieldComponent);
        large.componentRef.setInput("label", "Monto");
        large.componentRef.setInput("large", true);
        large.detectChanges();
        expect(queryInput(large.nativeElement as HTMLElement, "input").className).toContain("text-title-lg!");
        expect(fixture).toBeTruthy();
    });

    it("enlaza la etiqueta con el input y usa teclado decimal", () => {
        const { el, input } = setup();
        expect(queryLabel(el, "label").htmlFor).toBe(input().id);
        expect(input().getAttribute("inputmode")).toBe("decimal");
        expect(input().getAttribute("autocomplete")).toBe("off");
        expect(input().classList.contains("min-h-11")).toBe(true);
    });

    it("muestra el prefijo «$» oculto a lectores y la ayuda enlazada", () => {
        const { el, input } = setup();
        expect(query(el, "span[aria-hidden='true']").textContent).toBe("$");
        expect(input().getAttribute("aria-describedby")).toBe(
            query(el, "span.text-on-surface-variant:not([aria-hidden])").id,
        );
    });

    it("conserva lo escrito sin transformarlo", () => {
        const { fixture, host, input } = setup();
        input().value = "1,234.5";
        input().dispatchEvent(new Event("input"));
        fixture.detectChanges();
        expect(host.model().limit).toBe("1,234.5");
        expect(input().value).toBe("1,234.5");
    });

    it("muestra los errores como zx-text-field una vez tocado", () => {
        const { fixture, el, input } = setup();
        input().value = "0";
        input().dispatchEvent(new Event("input"));
        input().dispatchEvent(new Event("blur"));
        fixture.detectChanges();
        expect(input().getAttribute("aria-invalid")).toBe("true");
        expect(query(el, "ul li").textContent).toContain("Debe ser mayor que cero.");
        expect(input().getAttribute("aria-describedby")).toContain(query(el, "ul").id);
    });
});
