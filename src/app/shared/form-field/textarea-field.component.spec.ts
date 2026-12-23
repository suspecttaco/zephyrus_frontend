import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField } from "@angular/forms/signals";
import { query, queryLabel } from "@app/testing/dom";
import { TextareaFieldComponent } from "./textarea-field.component";

@Component({
    imports: [TextareaFieldComponent, FormField],
    template: `
        <zx-textarea-field
            label="Descripción"
            hint="Opcional."
            placeholder="Notas"
            [rows]="2"
            [maxlength]="1000"
            [formField]="f.text"
        />
    `,
})
class HostComponent {
    readonly model = signal({ text: "" });
    readonly f = form(this.model);
}

describe("TextareaFieldComponent", () => {
    it("enlaza la etiqueta con el área de texto, aplica filas, límite y marcador, y escribe en el modelo", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const area = query(el, "textarea") as HTMLTextAreaElement;
        expect(queryLabel(el, "label").htmlFor).toBe(area.id);
        expect(area.rows).toBe(2);
        expect(area.getAttribute("maxlength")).toBe("1000");
        expect(area.getAttribute("placeholder")).toBe("Notas");
        expect(area.getAttribute("aria-describedby")).not.toBeNull();
        area.value = "Cena del viernes";
        area.dispatchEvent(new Event("input"));
        fixture.detectChanges();
        expect(fixture.componentInstance.model().text).toBe("Cena del viernes");
    });
});
