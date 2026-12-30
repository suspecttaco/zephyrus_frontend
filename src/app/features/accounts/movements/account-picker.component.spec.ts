import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField, required } from "@angular/forms/signals";
import { query } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import { AccountPickerComponent } from "./account-picker.component";

const DEBIT = account({ id: "a1", name: "Nómina", balanceInCents: 1_845_000 });
const CREDIT = creditAccount({ id: "a2", name: "Oro", availableCreditInCents: 2_770_000 });
const CASH = account({ id: "a3", name: "Cartera", type: "CASH", balanceInCents: 20_000 });

@Component({
    imports: [AccountPickerComponent],
    template: `<zx-account-picker
        label="Cuenta de origen"
        [accounts]="accounts()"
        [touched]="touched()"
        [invalid]="invalid()"
        [errors]="errors()"
        [(value)]="value"
    />`,
})
class HostComponent {
    readonly accounts = signal([DEBIT, CREDIT, CASH]);
    readonly value = signal("");
    readonly touched = signal(false);
    readonly invalid = signal(false);
    readonly errors = signal<{ kind: string; message?: string }[]>([]);
}

@Component({
    imports: [AccountPickerComponent, FormField],
    template: `<zx-account-picker label="Cuenta de origen" [accounts]="accounts" [formField]="f.origin" />`,
})
class FormHostComponent {
    readonly accounts = [DEBIT, CREDIT];
    readonly model = signal({ origin: "" });
    readonly f = form(this.model, (path) => {
        required(path.origin, { message: "Elige la cuenta de origen." });
    });
}

function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const radios = () => [...el.querySelectorAll<HTMLButtonElement>("[role='radio']")];
    return {
        fixture,
        host: fixture.componentInstance,
        el,
        radios,
        checked: () => radios().map((radio) => radio.getAttribute("aria-checked")),
        key: (key: string, target: HTMLElement) => {
            const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
            target.dispatchEvent(event);
            fixture.detectChanges();
        },
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("AccountPickerComponent", () => {
    it("es un radiogroup con nombre y una tarjeta por cuenta con icono, nombre e importe según el tipo", () => {
        const { el, radios } = setup();
        const group = query(el, "[role='radiogroup']");
        expect(el.querySelector(`#${group.getAttribute("aria-labelledby") ?? "-"}`)?.textContent).toBe(
            "Cuenta de origen",
        );
        const texts = radios().map((radio) => radio.textContent.replace(/\s+/g, " ").trim());
        expect(texts[0]).toContain("Nómina");
        expect(texts[0]).toContain("Saldo");
        expect(texts[0]).toContain("$18,450.00");
        expect(texts[0]).toContain("account_balance");
        expect(texts[1]).toContain("Disponible");
        expect(texts[1]).toContain("$27,700.00");
        expect(texts[1]).toContain("credit_card");
        expect(texts[2]).toContain("payments");
    });

    it("la columna es una en móvil y hasta tres en escritorio", () => {
        const { el } = setup();
        const group = query(el, "[role='radiogroup']").className;
        expect(group).toContain("grid-cols-1");
        expect(group).toContain("lg:grid-cols-3");
    });

    it("elegir una tarjeta marca aria-checked y escribe el id", () => {
        const { fixture, host, radios, checked } = setup();
        radios()[1]?.click();
        fixture.detectChanges();
        expect(host.value()).toBe("a2");
        expect(checked()).toEqual(["false", "true", "false"]);
    });

    it("un solo tabindex 0: la elegida o, sin elección, la primera", () => {
        const { fixture, host, radios } = setup();
        expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
        host.value.set("a3");
        fixture.detectChanges();
        expect(radios().map((radio) => radio.tabIndex)).toEqual([-1, -1, 0]);
    });

    it("las flechas eligen y mueven el foco, con vuelta al extremo", () => {
        const { host, radios, key } = setup();
        const [first, , third] = radios() as unknown as [HTMLElement, HTMLElement, HTMLElement];
        first.focus();
        key("ArrowRight", first);
        expect(host.value()).toBe("a2");
        expect(document.activeElement).toBe(radios()[1]);
        key("ArrowLeft", radios()[1]);
        key("ArrowLeft", first);
        expect(host.value()).toBe("a3");
        expect(document.activeElement).toBe(third);
    });

    it("las tarjetas transicionan borde y fondo con el token de cambio de estado", () => {
        const { radios } = setup();
        expect(radios()[0]?.className).toContain("transition-colors");
        expect(radios()[0]?.className).toContain("duration-state-change");
        expect(radios()[0]?.className).toContain("active:scale-[0.98]");
    });

    it("la tarjeta elegida cambia de borde y fondo", () => {
        const { fixture, host, radios } = setup();
        host.value.set("a1");
        fixture.detectChanges();
        expect(radios()[0]?.className).toContain("border-primary");
        expect(radios()[1]?.className).toContain("border-outline-variant");
    });

    it("muestra el error enlazado al grupo solo con touched e invalid", () => {
        const { fixture, host, el } = setup();
        host.invalid.set(true);
        host.errors.set([{ kind: "server", message: "Elige la cuenta de origen." }]);
        fixture.detectChanges();
        expect(el.querySelector("ul")).toBeNull();
        host.touched.set(true);
        fixture.detectChanges();
        const group = query(el, "[role='radiogroup']");
        const list = el.querySelector("ul") as HTMLElement;
        expect(list.textContent.replace("error", "").trim()).toBe("Elige la cuenta de origen.");
        expect(group.getAttribute("aria-describedby")).toBe(list.id);
        expect(group.getAttribute("aria-invalid")).toBe("true");
        expect(list.classList.contains("zx-error-msg")).toBe(true);
        expect(group.classList.contains("zx-field-shake")).toBe(true);
        group.dispatchEvent(new Event("animationend"));
        fixture.detectChanges();
        expect(group.classList.contains("zx-field-shake")).toBe(false);
    });

    it("resalta la cifra cuando el importe cambia y no en la primera pintura", () => {
        const { fixture, host, el } = setup();
        const figure = () =>
            [...el.querySelectorAll("span.font-mono")].map((n) => n.classList.contains("zx-value-flash"));
        expect(figure()).toEqual([false, false, false]);
        host.accounts.set([account({ id: "a1", name: "Nómina", balanceInCents: 1_000_000 }), CREDIT, CASH]);
        fixture.detectChanges();
        expect(figure()).toEqual([true, false, false]);
    });

    it("con Signal Forms escribe en el modelo y se enfoca con focusBoundControl", () => {
        const fixture = TestBed.createComponent(FormHostComponent);
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        const radios = [
            ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>("[role='radio']"),
        ];
        radios[1]?.click();
        expect(fixture.componentInstance.model().origin).toBe("a2");
        fixture.componentInstance.f.origin().focusBoundControl();
        expect(document.activeElement).toBe(radios[1]);
    });
});

describe("AccountPickerComponent: crédito negativo", () => {
    it("muestra el disponible de la tarjeta con su signo", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.componentInstance.accounts.set([DEBIT, { ...CREDIT, availableCreditInCents: -24_500 }]);
        fixture.detectChanges();
        expect((fixture.nativeElement as HTMLElement).textContent).toContain("-$245.00");
    });
});
