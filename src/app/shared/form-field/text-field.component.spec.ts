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

@Component({
    imports: [TextFieldComponent],
    template: `<zx-text-field label="Día de corte" inputmode="numeric" />`,
})
class InputmodeHostComponent {}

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

    it("sin inputmode no lo declara y con inputmode lo aplica al input", () => {
        const { input } = plain();
        expect(input().hasAttribute("inputmode")).toBe(false);
        const fixture = TestBed.createComponent(InputmodeHostComponent);
        fixture.detectChanges();
        expect(queryInput(fixture.nativeElement as HTMLElement, "input").getAttribute("inputmode")).toBe("numeric");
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

    describe("aparición y vibración del error (R18)", () => {
        function withErrors(messages: string[] = ["Mal."]) {
            const ctx = plain();
            ctx.host.invalid.set(true);
            ctx.host.touched.set(true);
            ctx.host.errors.set(messages.map((message) => ({ kind: "server", message })));
            ctx.fixture.detectChanges();
            return ctx;
        }

        it("sin errores el input no vibra y no hay lista", () => {
            const { fixture, host, el, input } = plain();
            host.invalid.set(true);
            host.touched.set(true);
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(false);
            expect(el.querySelector("ul")).toBeNull();
        });

        it("al pasar a mostrar errores el input lleva zx-field-shake y la lista zx-error-msg", () => {
            const { el, input } = withErrors();
            expect(input().classList.contains("zx-field-shake")).toBe(true);
            expect(el.querySelector("ul")?.classList.contains("zx-error-msg")).toBe(true);
        });

        it("tras animationend la clase de vibración se retira", () => {
            const { fixture, input } = withErrors();
            input().dispatchEvent(new Event("animationend"));
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(false);
        });

        it("escribir sin cambiar el estado de error, o repetir los mismos mensajes, no vuelve a vibrar", () => {
            const { fixture, host, input } = withErrors();
            input().dispatchEvent(new Event("animationend"));
            fixture.detectChanges();
            host.value.set("a");
            fixture.detectChanges();
            host.errors.set([{ kind: "server", message: "Mal." }]);
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(false);
        });

        it("cuando cambian los mensajes mientras se muestran, vibra de nuevo y la lista reaparece con fundido", () => {
            const { fixture, host, el, input } = withErrors();
            input().dispatchEvent(new Event("animationend"));
            fixture.detectChanges();
            const before = el.querySelector("ul");
            host.errors.set([{ kind: "server", message: "Otro error." }]);
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(true);
            const after = el.querySelector("ul");
            expect(after).not.toBe(before);
            expect(after?.classList.contains("zx-error-msg")).toBe(true);
            expect(after?.id).toBe(before?.id);
        });

        it("al corregir y volver a fallar vibra otra vez", () => {
            const { fixture, host, input } = withErrors();
            input().dispatchEvent(new Event("animationend"));
            host.invalid.set(false);
            fixture.detectChanges();
            host.invalid.set(true);
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(true);
        });

        it("no cambia aria-invalid, aria-describedby, id, etiqueta ni texto de los errores", () => {
            const { el, input, label } = withErrors(["Primero.", "Segundo."]);
            const list = el.querySelector("ul") as HTMLElement;
            expect(input().getAttribute("aria-invalid")).toBe("true");
            expect(input().getAttribute("aria-describedby")).toBe(list.id);
            expect(label().htmlFor).toBe(input().id);
            expect([...list.querySelectorAll("li")].map((li) => li.textContent.replace("error", "").trim())).toEqual([
                "Primero.",
                "Segundo.",
            ]);
        });
    });
});

describe("TextFieldComponent dentro de un modal", () => {
    it("marca su rótulo y toma el fondo que le fije el contenedor", () => {
        const fixture = TestBed.createComponent(TextFieldComponent);
        fixture.componentRef.setInput("label", "Nombre");
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        expect(root.querySelector("label")?.hasAttribute("data-field-label")).toBe(true);
        expect(root.querySelector("input")?.classList.contains("bg-(--zx-field-bg,var(--zx-surface))")).toBe(true);
    });
});
