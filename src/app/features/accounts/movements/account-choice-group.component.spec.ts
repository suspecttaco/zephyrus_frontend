import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField, required } from "@angular/forms/signals";
import { query, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { AccountChoiceGroupComponent } from "./account-choice-group.component";

const NOMINA = account({ id: "a1", name: "Nómina", balanceInCents: 150_000 });
const ORO = creditAccount({ id: "a2", name: "Oro", availableCreditInCents: 80_000 });
const CARTERA = account({ id: "a3", name: "Cartera", type: "CASH", balanceInCents: 20_000 });

@Component({
    imports: [AccountChoiceGroupComponent, FormField],
    template: `<zx-account-choice-group
        label="Cuenta de origen"
        [accounts]="accounts()"
        [compact]="compact()"
        [locked]="locked()"
        [formField]="choice.id"
    />`,
})
class HostComponent {
    readonly accounts = signal<readonly Account[]>([NOMINA, ORO, CARTERA]);
    readonly compact = signal(false);
    readonly locked = signal(false);
    readonly model = signal({ id: "" });
    readonly choice = form(this.model, (path) => {
        required(path.id, { message: "Elige la cuenta de origen." });
    });
}

function setup(compact = false) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.compact.set(compact);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const radios = () => [...el.querySelectorAll<HTMLButtonElement>("[role='radio']")];
    return { fixture, host: fixture.componentInstance, el, radios };
}

describe("AccountChoiceGroupComponent: escritorio", () => {
    it("pinta una opción por cuenta con icono de su tipo, nombre, tipo con su leyenda e importe", () => {
        const { el, radios } = setup();
        expect(spacedText(query(el, "span.font-label"))).toBe("Cuenta de origen");
        expect(radios().map((radio) => spacedText(radio))).toEqual([
            "Nómina Débito · Saldo $1,500.00",
            "Oro Crédito · Disponible $800.00",
            "Cartera Efectivo · Saldo $200.00",
        ]);
        expect(radios().map((radio) => query(radio, ".material-symbols-outlined").textContent)).toEqual([
            "account_balance",
            "credit_card",
            "payments",
        ]);
    });

    it("tres columnas desde 640 px, objetivo de 36 px para el icono y nombre truncado", () => {
        const { el, radios } = setup();
        expect(query(el, "[role='radiogroup']").className).toContain("sm:grid-cols-3");
        expect(query(radios()[0], "span[aria-hidden='true']").classList.contains("w-9")).toBe(true);
        expect(query(radios()[0], ".truncate").textContent.trim()).toBe("Nómina");
    });

    it("la opción elegida usa el borde y el fondo primarios y aria-checked", () => {
        const { fixture, radios } = setup();
        radios()[1].click();
        fixture.detectChanges();
        expect(radios().map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
        expect(radios()[1].className).toContain("border-primary");
        expect(radios()[0].className).toContain("border-outline-variant");
        expect(fixture.componentInstance.model().id).toBe("a2");
    });
});

describe("AccountChoiceGroupComponent: compacto (móvil)", () => {
    it("dos columnas con nombre e importe y sin leyenda ni icono", () => {
        const { el, radios } = setup(true);
        expect(query(el, "[role='radiogroup']").className).toContain("grid-cols-2");
        expect(query(el, "[role='radiogroup']").className).not.toContain("sm:grid-cols-3");
        expect(radios().map((radio) => spacedText(radio))).toEqual([
            "Nómina $1,500.00",
            "Oro $800.00",
            "Cartera $200.00",
        ]);
        expect(radios()[0].querySelector(".material-symbols-outlined")).toBeNull();
        expect(radios()[0].className).toContain("min-h-11");
    });

    it("el importe no se parte (whitespace-nowrap) y usa el mono de label-md", () => {
        const { radios } = setup(true);
        const amount = query(radios()[0], "span.font-mono");
        expect(amount.className).toContain("whitespace-nowrap");
        expect(amount.className).toContain("text-label-md");
    });
});

describe("AccountChoiceGroupComponent: teclado y errores", () => {
    it("un solo tabstop y las flechas mueven la selección con vuelta al principio", () => {
        const { fixture, radios } = setup();
        expect(radios().filter((radio) => radio.tabIndex === 0)).toHaveLength(1);
        radios()[2].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        fixture.detectChanges();
        expect(fixture.componentInstance.model().id).toBe("a1");
        radios()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        fixture.detectChanges();
        expect(fixture.componentInstance.model().id).toBe("a3");
    });

    it("sin elegir y tras tocar el grupo muestra el mensaje con aria-invalid y lo enlaza", () => {
        const { fixture, el, radios } = setup();
        radios()[0].dispatchEvent(new Event("blur"));
        fixture.detectChanges();
        const group = query(el, "[role='radiogroup']");
        expect(group.getAttribute("aria-invalid")).toBe("true");
        expect(spacedText(query(el, "ul.zx-error-msg"))).toBe("Elige la cuenta de origen.");
        expect(group.getAttribute("aria-describedby")).toBe(query(el, "ul.zx-error-msg").id);
    });
});

describe("AccountChoiceGroupComponent: bloqueado", () => {
    it("muestra solo la cuenta elegida como grupo de lectura, sin radios ni botones", () => {
        const { fixture, host, el, radios } = setup();
        host.model.set({ id: "a2" });
        host.locked.set(true);
        fixture.detectChanges();
        const locked = query(el, "[data-testid='locked-account']");
        expect(locked.getAttribute("role")).toBe("group");
        expect(locked.getAttribute("aria-labelledby")).not.toBeNull();
        expect(locked.children).toHaveLength(1);
        expect(spacedText(locked)).toBe("Oro Crédito · Disponible $800.00");
        expect(radios()).toHaveLength(0);
        expect(el.querySelector("button")).toBeNull();
        expect(locked.firstElementChild?.className).toContain("border-primary");
    });

    it("compacto muestra nombre e importe y sin elegir cuenta no dibuja nada", () => {
        const { fixture, host, el } = setup(true);
        host.model.set({ id: "a3" });
        host.locked.set(true);
        fixture.detectChanges();
        expect(spacedText(query(el, "[data-testid='locked-account']"))).toBe("Cartera $200.00");
        host.model.set({ id: "" });
        fixture.detectChanges();
        expect(query(el, "[data-testid='locked-account']").children).toHaveLength(0);
    });
});
