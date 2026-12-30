import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormField, form } from "@angular/forms/signals";
import { query } from "@app/testing/dom";
import { creditAccount } from "../account-fixtures";
import { InstallmentCardChoiceComponent } from "./installment-card-choice.component";

const ORO = creditAccount({ id: "a3", name: "Oro", availableCreditInCents: 250_000 });
const AZUL = creditAccount({ id: "a5", name: "Azul", availableCreditInCents: 900_000 });

@Component({
    selector: "zx-choice-host",
    imports: [FormField, InstallmentCardChoiceComponent],
    template: `<zx-installment-card-choice
        label="Tarjeta"
        [cards]="cards"
        [locked]="locked()"
        [formField]="choice.accountId"
    />`,
})
class HostComponent {
    cards = [AZUL, ORO];
    locked = signal(false);
    model = signal({ accountId: "" });
    choice = form(this.model);
}

function mount() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        host: fixture.componentInstance,
        radios: () => [...el.querySelectorAll<HTMLButtonElement>("[role='radio']")],
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("InstallmentCardChoiceComponent", () => {
    it("dibuja una opción por tarjeta con nombre, «Crédito · Disponible» y el importe, dentro de un grupo con nombre", () => {
        const { el, radios } = mount();
        const group = query(el, "[role='radiogroup']");
        expect(document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Tarjeta");
        expect(group.className).toContain("sm:grid-cols-3");
        expect(radios()).toHaveLength(2);
        expect(radios()[1]?.querySelector(".truncate")?.textContent).toBe("Oro");
        expect(radios()[1]?.textContent).toContain("Crédito · Disponible");
        expect(radios()[1]?.textContent).toContain("$2,500.00");
    });

    it("elegir una opción escribe el id en el formulario y marca solo esa con el borde primario", () => {
        const { fixture, host, radios } = mount();
        radios()[1]?.click();
        fixture.detectChanges();
        expect(host.model().accountId).toBe("a3");
        expect(radios().map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "true"]);
        expect(radios()[1]?.className).toContain("border-primary");
        expect(radios()[0]?.className).toContain("border-outline-variant");
    });

    it("solo la opción elegida (o la primera sin elección) está en el orden de tabulación y las flechas la mueven", () => {
        const { fixture, host, radios } = mount();
        expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1]);
        radios()[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        fixture.detectChanges();
        expect(host.model().accountId).toBe("a3");
        expect(document.activeElement).toBe(radios()[1]);
        expect(radios().map((radio) => radio.tabIndex)).toEqual([-1, 0]);
        radios()[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        fixture.detectChanges();
        expect(host.model().accountId).toBe("a5");
    });
});

describe("InstallmentCardChoiceComponent: bloqueada", () => {
    it("muestra solo la tarjeta elegida como grupo de lectura, sin radios ni botones", () => {
        const { fixture, host, el, radios } = mount();
        host.model.set({ accountId: "a3" });
        host.locked.set(true);
        fixture.detectChanges();
        const locked = query(el, "[data-testid='locked-card']");
        expect(locked.getAttribute("role")).toBe("group");
        expect(locked.children).toHaveLength(1);
        expect(locked.textContent).toContain("Oro");
        expect(locked.textContent).toContain("$2,500.00");
        expect(radios()).toHaveLength(0);
        expect(el.querySelector("button")).toBeNull();
    });
});

describe("InstallmentCardChoiceComponent: crédito negativo", () => {
    it("muestra el disponible con su signo", () => {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.componentInstance.cards = [creditAccount({ id: "a3", name: "Oro", availableCreditInCents: -24_500 })];
        fixture.detectChanges();
        expect((fixture.nativeElement as HTMLElement).textContent).toContain("-$245.00");
    });
});
