import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField, minLength } from "@angular/forms/signals";
import { PasswordFieldComponent } from "./password-field.component";
import { query, queryInput, queryButton } from "@app/testing/dom";

@Component({
    imports: [PasswordFieldComponent, FormField],
    template: `
        <zx-password-field
            label="Contraseña"
            autocomplete="new-password"
            hint="Mínimo 8 caracteres."
            [formField]="f.password"
        />
    `,
})
class FormHostComponent {
    readonly model = signal({ password: "" });
    readonly f = form(this.model, (path) => {
        minLength(path.password, 8, { message: "Muy corta." });
    });
}

@Component({
    imports: [PasswordFieldComponent],
    template: `
        <zx-password-field
            label="Contraseña"
            autocomplete="current-password"
            [value]="'secreto1'"
            [touched]="true"
            [invalid]="invalid()"
            [errors]="errors()"
        />
    `,
})
class PlainHostComponent {
    readonly invalid = signal(false);
    readonly errors = signal<{ kind: string; message?: string }[]>([]);
}

function setup() {
    const fixture = TestBed.createComponent(PlainHostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        input: () => queryInput(el, "input"),
        toggle: () => queryButton(el, "button"),
    };
}

describe("PasswordFieldComponent", () => {
    it("empieza oculta con autocompletado y botón de 44 px", () => {
        const { input, toggle } = setup();
        expect(input().type).toBe("password");
        expect(input().getAttribute("autocomplete")).toBe("current-password");
        expect(input().classList.contains("pr-12")).toBe(true);
        expect(toggle().classList.contains("w-11")).toBe(true);
        expect(toggle().classList.contains("h-11")).toBe(true);
        expect(toggle().type).toBe("button");
        expect(toggle().getAttribute("aria-label")).toBe("Mostrar contraseña");
        expect(toggle().getAttribute("aria-pressed")).toBe("false");
        expect(toggle().querySelector(".material-symbols-outlined")?.textContent).toBe("visibility");
    });

    it("alterna el tipo sin perder valor ni foco", () => {
        const { fixture, input, toggle } = setup();
        document.body.append(fixture.nativeElement as HTMLElement);
        input().focus();
        toggle().click();
        fixture.detectChanges();
        expect(input().type).toBe("text");
        expect(input().value).toBe("secreto1");
        expect(document.activeElement).toBe(input());
        expect(toggle().getAttribute("aria-label")).toBe("Ocultar contraseña");
        expect(toggle().getAttribute("aria-pressed")).toBe("true");
        expect(toggle().querySelector(".material-symbols-outlined")?.textContent).toBe("visibility_off");
        toggle().click();
        fixture.detectChanges();
        expect(input().type).toBe("password");
        (fixture.nativeElement as HTMLElement).remove();
    });

    it("el botón no roba el foco al pulsar con el ratón", () => {
        const { toggle } = setup();
        const event = new MouseEvent("mousedown", { cancelable: true, bubbles: true });
        toggle().dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
    });

    it("muestra los errores tocados con aria-invalid y describedby", () => {
        const { fixture, host, el, input } = setup();
        host.invalid.set(true);
        host.errors.set([
            { kind: "server", message: "Falta un número." },
            { kind: "server", message: "Muy corta." },
        ]);
        fixture.detectChanges();
        expect(input().getAttribute("aria-invalid")).toBe("true");
        expect([...el.querySelectorAll("li")].length).toBe(2);
        expect(input().getAttribute("aria-describedby")).toBe(el.querySelector("ul")?.id);
    });

    it("se integra con form()/[formField] y mantiene el hint en describedby", () => {
        const fixture = TestBed.createComponent(FormHostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const input = queryInput(el, "input");
        input.value = "abc";
        input.dispatchEvent(new Event("input"));
        expect(fixture.componentInstance.model().password).toBe("abc");
        input.dispatchEvent(new Event("blur"));
        fixture.detectChanges();
        const hint = query(el, "span.text-on-surface-variant");
        const list = el.querySelector("ul") as HTMLElement;
        expect(list.textContent).toContain("Muy corta.");
        expect(input.getAttribute("aria-describedby")).toBe(`${hint.id} ${list.id}`);
    });

    describe("aparición y vibración del error (R18)", () => {
        it("al pasar a mostrar errores el input vibra, la lista tiene zx-error-msg y se limpia con animationend", () => {
            const { fixture, host, el, input } = setup();
            expect(input().classList.contains("zx-field-shake")).toBe(false);
            host.invalid.set(true);
            host.errors.set([{ kind: "server", message: "Muy corta." }]);
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(true);
            expect(el.querySelector("ul")?.classList.contains("zx-error-msg")).toBe(true);
            input().dispatchEvent(new Event("animationend"));
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(false);
        });

        it("mensajes iguales no repiten la vibración; mensajes distintos sí; aria intacto", () => {
            const { fixture, host, el, input } = setup();
            host.invalid.set(true);
            host.errors.set([{ kind: "server", message: "Muy corta." }]);
            fixture.detectChanges();
            input().dispatchEvent(new Event("animationend"));
            host.errors.set([{ kind: "server", message: "Muy corta." }]);
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(false);
            host.errors.set([{ kind: "server", message: "Falta un número." }]);
            fixture.detectChanges();
            expect(input().classList.contains("zx-field-shake")).toBe(true);
            expect(input().getAttribute("aria-invalid")).toBe("true");
            expect(input().getAttribute("aria-describedby")).toBe(el.querySelector("ul")?.id);
        });
    });
});
