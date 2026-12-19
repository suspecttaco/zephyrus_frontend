import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField } from "@angular/forms/signals";
import { query } from "@app/testing/dom";
import { SelectFieldComponent, type SelectOption } from "./select-field.component";

const OPTIONS: SelectOption[] = [
    { value: "", label: "Sin categoría" },
    { value: "RENT", label: "Renta" },
    { value: "OTHER", label: "Otro" },
];

@Component({
    imports: [SelectFieldComponent],
    template: `
        <zx-select-field
            label="Categoría"
            [options]="options"
            [hint]="hint()"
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
    readonly options = OPTIONS;
    readonly hint = signal<string | undefined>(undefined);
    readonly value = signal("");
    readonly touched = signal(false);
    readonly invalid = signal(false);
    readonly disabled = signal(false);
    readonly errors = signal<{ kind: string; message?: string }[]>([]);
    readonly touches = signal(0);
}

@Component({
    imports: [SelectFieldComponent, FormField],
    template: `<zx-select-field label="Categoría" [options]="options" [formField]="f.category" />`,
})
class FormHostComponent {
    readonly options = OPTIONS;
    readonly model = signal({ category: "RENT" });
    readonly f = form(this.model);
}

@Component({
    imports: [SelectFieldComponent],
    template: `<zx-select-field label="Persona" [options]="options" value="A" />`,
})
class DisabledOptionHostComponent {
    readonly options: SelectOption[] = [
        { value: "A", label: "Ana" },
        { value: "B", label: "Beto", disabled: true },
    ];
}

function plain() {
    const fixture = TestBed.createComponent(PlainHostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, el, select: () => query(el, "select") as HTMLSelectElement };
}

@Component({
    imports: [SelectFieldComponent],
    template: `<zx-select-field label="Zona" [options]="options" [(value)]="value" />`,
})
class GroupedHostComponent {
    readonly options: SelectOption[] = [
        { value: "A/1", label: "Uno", group: "América" },
        { value: "A/2", label: "Dos", group: "América" },
        { value: "E/1", label: "Tres", group: "Europa" },
        { value: "U", label: "UTC" },
    ];
    readonly value = signal("A/2");
}

describe("SelectFieldComponent: grupos", () => {
    it("agrupa las opciones consecutivas en optgroup y deja sin grupo las demás", () => {
        const fixture = TestBed.createComponent(GroupedHostComponent);
        fixture.detectChanges();
        const select = query(fixture.nativeElement as HTMLElement, "select") as HTMLSelectElement;
        const groups = [...select.querySelectorAll("optgroup")];
        expect(groups.map((group) => group.label)).toEqual(["América", "Europa"]);
        expect([...groups[0].querySelectorAll("option")].map((option) => option.value)).toEqual(["A/1", "A/2"]);
        expect(select.querySelector(":scope > option")?.textContent.trim()).toBe("UTC");
        expect(select.value).toBe("A/2");
    });

    it("sin ningún grupo la lista es plana, como siempre", () => {
        const { select } = plain();
        expect(select().querySelectorAll("optgroup")).toHaveLength(0);
        expect(select().querySelectorAll(":scope > option")).toHaveLength(3);
    });
});

describe("SelectFieldComponent", () => {
    it("enlaza la etiqueta con el select, mide 44 px y lista las opciones", () => {
        const { el, select } = plain();
        const label = query(el, "label") as HTMLLabelElement;
        expect(label.htmlFor).toBe(select().id);
        expect(label.textContent).toBe("Categoría");
        expect(select().classList.contains("min-h-11")).toBe(true);
        expect([...select().options].map((option) => option.textContent.trim())).toEqual([
            "Sin categoría",
            "Renta",
            "Otro",
        ]);
    });

    it("refleja el valor y lo escribe al elegir una opción", () => {
        const { fixture, host, select } = plain();
        host.value.set("OTHER");
        fixture.detectChanges();
        expect(select().value).toBe("OTHER");
        select().value = "RENT";
        select().dispatchEvent(new Event("change"));
        fixture.detectChanges();
        expect(host.value()).toBe("RENT");
    });

    it("con Signal Forms toma el valor inicial del modelo", () => {
        const fixture = TestBed.createComponent(FormHostComponent);
        fixture.detectChanges();
        const select = query(fixture.nativeElement as HTMLElement, "select") as HTMLSelectElement;
        expect(select.value).toBe("RENT");
        select.value = "OTHER";
        select.dispatchEvent(new Event("change"));
        expect(fixture.componentInstance.model().category).toBe("OTHER");
    });

    it("muestra errores solo con touched e invalid, con aria-invalid y borde de error", () => {
        const { fixture, host, el, select } = plain();
        host.invalid.set(true);
        host.errors.set([{ kind: "server", message: "Mal." }]);
        fixture.detectChanges();
        expect(el.querySelector("ul")).toBeNull();
        host.touched.set(true);
        fixture.detectChanges();
        expect(el.querySelector("ul")?.textContent.replace("error", "").trim()).toBe("Mal.");
        expect(select().getAttribute("aria-invalid")).toBe("true");
        expect(select().getAttribute("aria-describedby")).toBe(el.querySelector("ul")?.id);
        expect(select().classList.contains("border-error")).toBe(true);
    });

    it("emite touch al perder el foco y se deshabilita", () => {
        const { fixture, host, select } = plain();
        select().dispatchEvent(new Event("blur"));
        expect(host.touches()).toBe(1);
        host.disabled.set(true);
        fixture.detectChanges();
        expect(select().disabled).toBe(true);
    });

    it("una opción con disabled queda deshabilitada y las demás no", () => {
        const fixture = TestBed.createComponent(DisabledOptionHostComponent);
        fixture.detectChanges();
        const options = [...(fixture.nativeElement as HTMLElement).querySelectorAll("option")];
        expect(options.map((option) => option.disabled)).toEqual([false, true]);
    });
});
