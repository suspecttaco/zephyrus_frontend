import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormField, form } from "@angular/forms/signals";
import { query } from "@app/testing/dom";
import { account } from "../account-fixtures";
import { PaymentOriginChoiceComponent } from "./payment-origin-choice.component";

const NOMINA = account({ id: "a1", name: "Nómina Ana", balanceInCents: 2_055_000 });
const EFECTIVO = account({ id: "a2", name: "Efectivo", type: "CASH", balanceInCents: 80_000 });

@Component({
    selector: "zx-origin-host",
    imports: [FormField, PaymentOriginChoiceComponent],
    template: `<zx-payment-origin-choice
        label="Cuenta de origen"
        [accounts]="accounts"
        [needed]="needed()"
        [formField]="choice.originId"
    />`,
})
class HostComponent {
    accounts = [NOMINA, EFECTIVO];
    needed = signal<number | null>(null);
    model = signal({ originId: "" });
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

describe("PaymentOriginChoiceComponent", () => {
    it("marca «Saldo insuficiente» solo en las cuentas con menos saldo que el monto, sin deshabilitarlas", () => {
        const { fixture, host, radios } = mount();
        expect(radios().some((radio) => radio.textContent.includes("Saldo insuficiente"))).toBe(false);
        host.needed.set(100_000);
        fixture.detectChanges();
        expect(radios()[0]?.textContent).not.toContain("Saldo insuficiente");
        expect(radios()[1]?.textContent).toContain("Saldo insuficiente");
        expect(radios()[1]?.querySelector(".text-error")?.textContent.trim()).toBe("Saldo insuficiente");
        expect(radios()[1]?.disabled).toBe(false);
        host.needed.set(80_000);
        fixture.detectChanges();
        expect(radios()[1]?.textContent).not.toContain("Saldo insuficiente");
    });

    it("dibuja una opción por cuenta con nombre, «Débito · Saldo» o «Efectivo · Saldo», el importe y el icono del tipo", () => {
        const { el, radios } = mount();
        const group = query(el, "[role='radiogroup']");
        expect(document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent).toBe(
            "Cuenta de origen",
        );
        expect(group.className).toContain("sm:grid-cols-3");
        expect(radios()).toHaveLength(2);
        expect(radios()[0]?.querySelector(".truncate")?.textContent).toBe("Nómina Ana");
        expect(radios()[0]?.textContent).toContain("Débito · Saldo");
        expect(radios()[0]?.textContent).toContain("$20,550.00");
        expect(radios()[0]?.querySelector(".material-symbols-outlined")?.textContent).toBe("account_balance");
        expect(radios()[1]?.textContent).toContain("Efectivo · Saldo");
        expect(radios()[1]?.querySelector(".material-symbols-outlined")?.textContent).toBe("payments");
    });

    it("elegir una opción escribe el id en el formulario y marca solo esa con el borde primario", () => {
        const { fixture, host, radios } = mount();
        radios()[1]?.click();
        fixture.detectChanges();
        expect(host.model().originId).toBe("a2");
        expect(radios().map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "true"]);
        expect(radios()[1]?.className).toContain("border-primary");
        expect(radios()[0]?.className).toContain("border-outline-variant");
    });

    it("solo la opción elegida (o la primera sin elección) está en el orden de tabulación y las flechas la mueven", () => {
        const { fixture, host, radios } = mount();
        expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1]);
        radios()[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        fixture.detectChanges();
        expect(host.model().originId).toBe("a2");
        expect(document.activeElement).toBe(radios()[1]);
        radios()[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        fixture.detectChanges();
        expect(host.model().originId).toBe("a1");
    });
});
