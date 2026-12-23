import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { disabled, form, FormField, validate } from "@angular/forms/signals";
import { query, queryButton, queryInput, queryLabel } from "@app/testing/dom";
import { NumericStepperComponent } from "./numeric-stepper.component";

@Component({
    imports: [NumericStepperComponent, FormField],
    template: `<zx-numeric-stepper
        label="Mensualidades"
        hint="De 1 a 12."
        [minValue]="1"
        [maxValue]="max()"
        decrementLabel="Restar mes"
        incrementLabel="Sumar mes"
        [formField]="f.count"
    />`,
})
class HostComponent {
    readonly model = signal({ count: 6 });
    readonly max = signal<number | undefined>(12);
    readonly off = signal(false);
    readonly f = form(this.model, (path) => {
        disabled(path.count, { when: () => this.off() });
        validate(path.count, ({ value }) => (value() === 7 ? { kind: "seven", message: "No uses siete." } : undefined));
    });
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const input = () => queryInput(el, "input");
    const buttons = () => ({
        minus: queryButton(el, "button:first-of-type"),
        plus: queryButton(el, "button:last-of-type"),
    });
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        input,
        ...buttons(),
        type: (text: string) => {
            input().value = text;
            input().dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        blur: () => {
            input().dispatchEvent(new Event("blur"));
            fixture.detectChanges();
        },
        press: (key: string) => {
            const event = new KeyboardEvent("keydown", { key, cancelable: true });
            input().dispatchEvent(event);
            fixture.detectChanges();
            return event;
        },
    };
}

describe("NumericStepperComponent", () => {
    it("muestra el valor inicial como espinbutón con límites y valor actual", () => {
        const { input } = setup();
        expect(input().value).toBe("6");
        expect(input().getAttribute("role")).toBe("spinbutton");
        expect(input().getAttribute("inputmode")).toBe("numeric");
        expect(input().getAttribute("aria-valuemin")).toBe("1");
        expect(input().getAttribute("aria-valuemax")).toBe("12");
        expect(input().getAttribute("aria-valuenow")).toBe("6");
    });

    it("enlaza la etiqueta con el campo y la ayuda con aria-describedby", () => {
        const { el, input } = setup();
        expect(queryLabel(el, "label").htmlFor).toBe(input().id);
        expect(queryLabel(el, "label").textContent.trim()).toBe("Mensualidades");
        expect(query(el, `#${input().getAttribute("aria-describedby") ?? ""}`).textContent).toBe("De 1 a 12.");
    });

    it("«+» y «−» cambian el valor en uno, con etiquetas configurables y de 44 px", () => {
        const { fixture, host, minus, plus, input } = setup();
        expect(plus.getAttribute("aria-label")).toBe("Sumar mes");
        expect(minus.getAttribute("aria-label")).toBe("Restar mes");
        expect(plus.classList.contains("h-11") && plus.classList.contains("w-11")).toBe(true);
        plus.click();
        fixture.detectChanges();
        expect(host.model().count).toBe(7);
        minus.click();
        minus.click();
        fixture.detectChanges();
        expect(host.model().count).toBe(5);
        expect(input().getAttribute("aria-valuenow")).toBe("5");
    });

    it("en el tope máximo «+» queda aria-disabled y no cambia el valor; igual en el mínimo con «−»", () => {
        const { fixture, host, minus, plus } = setup();
        host.model.set({ count: 12 });
        fixture.detectChanges();
        expect(plus.getAttribute("aria-disabled")).toBe("true");
        expect(minus.getAttribute("aria-disabled")).toBeNull();
        plus.click();
        fixture.detectChanges();
        expect(host.model().count).toBe(12);
        host.model.set({ count: 1 });
        fixture.detectChanges();
        expect(minus.getAttribute("aria-disabled")).toBe("true");
        minus.click();
        fixture.detectChanges();
        expect(host.model().count).toBe(1);
    });

    it("escribir 999 con máximo 12 deja 12 al perder el foco", () => {
        const { host, input, type, blur } = setup();
        type("999");
        expect(host.model().count).toBe(6);
        blur();
        expect(host.model().count).toBe(12);
        expect(input().value).toBe("12");
    });

    it("un valor válido escrito se aplica de inmediato y 0 se acota al mínimo al salir", () => {
        const { host, input, type, blur } = setup();
        type("9");
        expect(host.model().count).toBe(9);
        type("0");
        blur();
        expect(host.model().count).toBe(1);
        expect(input().value).toBe("1");
    });

    it("el texto no numérico se descarta y conserva el valor anterior", () => {
        const { host, input, type, blur } = setup();
        type("abc");
        expect(input().value).toBe("");
        blur();
        expect(host.model().count).toBe(6);
        expect(input().value).toBe("6");
        type("1a2");
        expect(input().value).toBe("12");
    });

    it("las flechas suman y restan, Inicio va al mínimo y Fin al máximo", () => {
        const { host, press } = setup();
        expect(press("ArrowUp").defaultPrevented).toBe(true);
        expect(host.model().count).toBe(7);
        press("ArrowDown");
        press("ArrowDown");
        expect(host.model().count).toBe(5);
        press("Home");
        expect(host.model().count).toBe(1);
        press("End");
        expect(host.model().count).toBe(12);
        press("ArrowUp");
        expect(host.model().count).toBe(12);
        expect(press("a").defaultPrevented).toBe(false);
    });

    it("sin máximo, Fin no cambia nada y «+» sigue disponible", () => {
        const { fixture, host, plus, press } = setup();
        host.max.set(undefined);
        fixture.detectChanges();
        press("End");
        expect(host.model().count).toBe(6);
        expect(plus.getAttribute("aria-disabled")).toBeNull();
    });

    it("muestra los errores solo con touched e invalid y enlaza el mensaje", () => {
        const { fixture, host, el, input, type, blur } = setup();
        host.model.set({ count: 7 });
        fixture.detectChanges();
        expect(el.querySelector("ul")).toBeNull();
        type("7");
        blur();
        expect(input().getAttribute("aria-invalid")).toBe("true");
        expect(query(el, "ul li").textContent).toContain("No uses siete.");
        expect(input().getAttribute("aria-describedby")).toContain(query(el, "ul").id);
        expect(input().classList.contains("border-error")).toBe(true);
    });

    it("deshabilitado bloquea el campo, los botones y las flechas", () => {
        const { fixture, host, input, minus, plus, press } = setup();
        host.off.set(true);
        fixture.detectChanges();
        expect(input().disabled).toBe(true);
        expect(minus.disabled).toBe(true);
        expect(plus.disabled).toBe(true);
        press("ArrowUp");
        expect(host.model().count).toBe(6);
    });

    it("los controles transicionan color y se hunden al pulsar", () => {
        const { input, minus, plus } = setup();
        for (const button of [minus, plus]) {
            expect(button.classList.contains("transition-colors")).toBe(true);
            expect(button.classList.contains("duration-state-change")).toBe(true);
            expect(button.classList.contains("active:scale-[0.98]")).toBe(true);
        }
        expect(input().classList.contains("transition-colors")).toBe(true);
        expect(plus.classList.contains("bg-primary")).toBe(true);
        expect(plus.classList.contains("hover:opacity-95")).toBe(true);
        expect(plus.classList.contains("hover:bg-primary-container")).toBe(false);
    });
});

@Component({
    imports: [NumericStepperComponent, FormField],
    template: `<zx-numeric-stepper
        label="Día de pago"
        hint="Ayuda."
        look="flat"
        [minValue]="1"
        [maxValue]="31"
        decrementLabel="Disminuir día de pago"
        incrementLabel="Aumentar día de pago"
        [formField]="f.day"
    />`,
})
class FlatHostComponent {
    readonly model = signal({ day: 19 });
    readonly f = form(this.model);
}

describe("NumericStepperComponent: trazo «flat» del diseño de los modales", () => {
    it("pinta «−» y «+» en botones neutros de 44 px, campo de 64 px sobre surface-container-low y la ayuda en label-sm", () => {
        const fixture = TestBed.createComponent(FlatHostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const minus = queryButton(el, "button:first-of-type");
        const plus = queryButton(el, "button:last-of-type");
        expect(minus.textContent.trim()).toBe("−");
        expect(plus.textContent.trim()).toBe("+");
        expect(minus.getAttribute("aria-label")).toBe("Disminuir día de pago");
        for (const button of [minus, plus]) {
            expect(button.classList.contains("h-11")).toBe(true);
            expect(button.classList.contains("w-11")).toBe(true);
            expect(button.classList.contains("bg-surface-container")).toBe(true);
            expect(button.querySelector(".material-symbols-outlined")).toBeNull();
        }
        expect(plus.classList.contains("bg-primary")).toBe(false);
        const input = queryInput(el, "input");
        expect(input.classList.contains("w-16")).toBe(true);
        expect(input.classList.contains("bg-surface-container-low")).toBe(true);
        expect(query(el, "span.text-label-sm").textContent.trim()).toBe("Ayuda.");
        plus.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.model().day).toBe(20);
    });
});

@Component({
    imports: [NumericStepperComponent],
    template: `<zx-numeric-stepper
        label="Cantidad"
        look="fluid"
        [minValue]="1"
        [maxValue]="9999"
        [value]="1"
        decrementLabel="Disminuir cantidad"
        incrementLabel="Aumentar cantidad"
    />`,
})
class FluidHostComponent {}

describe("NumericStepperComponent: trazo «fluid» del formulario de productos", () => {
    it("el campo ocupa el espacio libre entre dos botones planos de 44 px y la etiqueta usa label-md", () => {
        const fixture = TestBed.createComponent(FluidHostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const minus = queryButton(el, "button:first-of-type");
        const plus = queryButton(el, "button:last-of-type");
        expect(minus.getAttribute("aria-label")).toBe("Disminuir cantidad");
        expect(plus.getAttribute("aria-label")).toBe("Aumentar cantidad");
        for (const button of [minus, plus]) {
            expect(button.classList.contains("h-11")).toBe(true);
            expect(button.classList.contains("w-11")).toBe(true);
            expect(button.classList.contains("bg-surface-container")).toBe(true);
        }
        const input = queryInput(el, "input");
        expect(input.classList.contains("flex-1")).toBe(true);
        expect(input.classList.contains("w-full")).toBe(true);
        expect(input.classList.contains("w-16")).toBe(false);
        expect(input.classList.contains("font-mono")).toBe(true);
        expect(query(el, "label").classList.contains("text-label-md")).toBe(true);
        plus.click();
        fixture.detectChanges();
        expect(input.value).toBe("2");
    });
});
