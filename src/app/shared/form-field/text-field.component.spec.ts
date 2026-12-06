import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField, required } from "@angular/forms/signals";
import { TextFieldComponent } from "./text-field.component";
import { query, queryInput, queryLabel } from "@app/testing/dom";

@Component({
    imports: [TextFieldComponent, FormField],
    template: `
        <zx-text-field
            label="Correo electrónico"
            hint="Usa el que ya tienes."
            type="email"
            autocomplete="username"
            [formField]="f.email"
        />
    `,
})
class FormHostComponent {
    readonly model = signal({ email: "" });
    readonly f = form(this.model, (path) => {
        required(path.email, { message: "Escribe tu correo electrónico." });
    });
}

@Component({
    imports: [TextFieldComponent],
    template: `
        <zx-text-field
            label="Nombre"
            [hint]="hint()"
            [value]="value()"
            [touched]="touched()"
            [invalid]="invalid()"
            [disabled]="disabled()"
            [errors]="errors()"
            (touch)="touches.set(touches() + 1)"
        />
    `,
})
class PlainHostComponent {
    readonly hint = signal<string | undefined>(undefined);
    readonly value = signal("");
    readonly touched = signal(false);
    readonly invalid = signal(false);
    readonly disabled = signal(false);
    readonly errors = signal<{ kind: string; message?: string }[]>([]);
    readonly touches = signal(0);
}

function plain() {
    const fixture = TestBed.createComponent(PlainHostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        input: () => queryInput(el, "input"),
        label: () => queryLabel(el, "label"),
    };
}

describe("TextFieldComponent", () => {
    it("enlaza la etiqueta con el input por un id único y mide 44 px", () => {
        const a = plain();
        const b = plain();
        expect(a.label().htmlFor).toBe(a.input().id);
        expect(a.label().textContent).toBe("Nombre");
        expect(a.input().id).not.toBe(b.input().id);
        expect(a.input().classList.contains("min-h-11")).toBe(true);
        expect(a.input().className).toContain("focus:ring-2");
        expect(a.input().className).not.toMatch(/light-|dark-/);
    });

    it("no muestra errores si el campo no fue tocado", () => {
        const { fixture, host, el, input } = plain();
        host.invalid.set(true);
        host.errors.set([{ kind: "server", message: "Mal." }]);
        fixture.detectChanges();
        expect(el.querySelector("ul")).toBeNull();
        expect(input().hasAttribute("aria-invalid")).toBe(false);
    });

    it("muestra todos los mensajes distintos con icono, aria-invalid y borde de error si fue tocado", () => {
        const { fixture, host, el, input } = plain();
        host.invalid.set(true);
        host.touched.set(true);
        host.errors.set([
            { kind: "server", message: "Primero." },
            { kind: "server", message: "Segundo." },
            { kind: "server", message: "Primero." },
        ]);
        fixture.detectChanges();
        const items = [...el.querySelectorAll("li")];
        expect(items.map((li) => li.textContent.replace("error", "").trim())).toEqual(["Primero.", "Segundo."]);
        expect(items[0]?.querySelector(".material-symbols-outlined")?.getAttribute("aria-hidden")).toBe("true");
        expect(input().getAttribute("aria-invalid")).toBe("true");
        expect(input().classList.contains("border-error")).toBe(true);
        expect(el.querySelector("[role=alert]")).toBeNull();
    });

    it("aria-describedby apunta solo a los elementos presentes", () => {
        const { fixture, host, el, input } = plain();
        expect(input().hasAttribute("aria-describedby")).toBe(false);
        host.hint.set("Ayuda");
        fixture.detectChanges();
        const hint = query(el, "span.text-on-surface-variant");
        expect(input().getAttribute("aria-describedby")).toBe(hint.id);
        host.invalid.set(true);
        host.touched.set(true);
        host.errors.set([{ kind: "server", message: "Mal." }]);
        fixture.detectChanges();
        const list = el.querySelector("ul") as HTMLElement;
        expect(input().getAttribute("aria-describedby")).toBe(`${hint.id} ${list.id}`);
        host.hint.set(undefined);
        fixture.detectChanges();
        expect(input().getAttribute("aria-describedby")).toBe(list.id);
    });

    it("deshabilitado desactiva el input", () => {
        const { fixture, host, input } = plain();
        host.disabled.set(true);
        fixture.detectChanges();
        expect(input().disabled).toBe(true);
    });

    it("emite touch al salir del campo y expone focus()", () => {
        const { fixture, host, input } = plain();
        document.body.append(fixture.nativeElement as HTMLElement);
        (fixture.debugElement.children[0]?.componentInstance as TextFieldComponent).focus();
        expect(document.activeElement).toBe(input());
        input().dispatchEvent(new Event("blur"));
        expect(host.touches()).toBe(1);
        (fixture.nativeElement as HTMLElement).remove();
    });

    it("se integra con form()/[formField]: valor, tipo y autocompletado", async () => {
        const fixture = TestBed.createComponent(FormHostComponent);
        fixture.detectChanges();
        const input = queryInput(fixture.nativeElement as HTMLElement, "input");
        expect(input.type).toBe("email");
        expect(input.getAttribute("autocomplete")).toBe("username");
        input.value = "ana@example.com";
        input.dispatchEvent(new Event("input"));
        expect(fixture.componentInstance.model().email).toBe("ana@example.com");
        fixture.componentInstance.model.set({ email: "otro@example.com" });
        fixture.detectChanges();
        await fixture.whenStable();
        expect(input.value).toBe("otro@example.com");
    });

    it("con form(): el error de required aparece solo tras tocar el campo", () => {
        const fixture = TestBed.createComponent(FormHostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const input = queryInput(el, "input");
        expect(el.querySelector("ul")).toBeNull();
        input.dispatchEvent(new Event("blur"));
        fixture.detectChanges();
        expect(el.querySelector("ul")?.textContent).toContain("Escribe tu correo electrónico.");
        expect(input.getAttribute("aria-invalid")).toBe("true");
    });
});
