import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { summary } from "./account-fixtures";
import type { AccountSummary } from "./account-model";
import { PlainAccountSummaryComponent } from "./plain-account-summary.component";

@Component({
    imports: [PlainAccountSummaryComponent],
    template: `<zx-plain-account-summary [data]="data()" [canWrite]="canWrite()" (remove)="removed = removed + 1" />`,
})
class HostComponent {
    readonly data = signal<AccountSummary>(summary({ name: "Nómina Ana", balanceInCents: 2_055_000 }));
    readonly canWrite = signal(true);
    removed = 0;
}

function setup(data: AccountSummary = summary({ name: "Nómina Ana", balanceInCents: 2_055_000 }), canWrite = true) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.data.set(data);
    fixture.componentInstance.canWrite.set(canWrite);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, el, text: () => spacedText(el) };
}

describe("PlainAccountSummaryComponent", () => {
    it("un solo h1 con el nombre, visible desde 768 px y solo para lectores en móvil (el nombre va en la cabecera)", () => {
        const { el } = setup();
        const headings = el.querySelectorAll("h1");
        expect(headings).toHaveLength(1);
        expect(headings[0].textContent.trim()).toBe("Nómina Ana");
        for (const name of ["font-headline", "text-headline-lg", "text-balance", "max-md:sr-only"]) {
            expect(headings[0].classList.contains(name)).toBe(true);
        }
    });

    it.each([
        ["DEBIT", "Débito", "account_balance"],
        ["CASH", "Efectivo", "payments"],
    ] as const)("%s: insignia «%s» con su icono de 14 px en primary-container", (type, label, icon) => {
        const { el } = setup(summary({ type }));
        const badge = query(el, "[data-testid='type-badge']");
        expect(spacedText(badge)).toBe(label);
        expect(query(badge, ".material-symbols-outlined").textContent).toBe(icon);
        for (const name of [
            "rounded-full",
            "bg-primary-container",
            "text-on-primary-container",
            "px-gutter-sm",
            "py-gutter-xs",
        ]) {
            expect(badge.classList.contains(name)).toBe(true);
        }
        expect(query(badge, ".material-symbols-outlined").classList.contains("text-[14px]")).toBe(true);
    });

    it("«Saldo disponible» con el importe en font-mono display-lg (28 px en móvil) sobre primary-container", () => {
        const { el, text } = setup();
        const card = query(el, "[data-testid='balance-card']");
        for (const name of ["bg-primary-container", "rounded-md", "p-gutter-md", "gap-gutter-xs"]) {
            expect(card.classList.contains(name)).toBe(true);
        }
        expect(text()).toContain("Saldo disponible");
        const value = query(card, "span.font-mono");
        expect(value.textContent.trim()).toBe("$20,550.00");
        for (const name of [
            "text-display-lg-mobile",
            "md:text-display-lg",
            "tabular-nums",
            "text-on-primary-container",
        ]) {
            expect(value.classList.contains(name)).toBe(true);
        }
    });

    it("sin deudas ligadas no hay bloque «Te deben» y el saldo ocupa todo el ancho", () => {
        const { el } = setup(summary({ owedToMeInCents: 0 }));
        expect(el.querySelector("[data-testid='owed-card']")).toBeNull();
        expect(query(el, "[data-testid='balance-card']").parentElement?.classList.contains("md:grid-cols-1")).toBe(
            true,
        );
    });

    it("lo que te deben desconocido (backend anterior) tampoco pinta el bloque", () => {
        const { el } = setup(summary({ owedToMeInCents: undefined }));
        expect(el.querySelector("[data-testid='owed-card']")).toBeNull();
    });

    it("con deudas ligadas muestra «Te deben de esta cuenta», el importe, la nota con punto y el enlace a las deudas de la cuenta", () => {
        const { el, text } = setup(summary({ accountId: "acc-1", name: "Nómina Ana", owedToMeInCents: 85_000 }));
        const block = query(el, "[data-testid='owed-card']");
        expect(block.parentElement?.classList.contains("md:grid-cols-2")).toBe(true);
        for (const name of ["bg-surface-container-low", "border", "border-outline-variant", "rounded-md"]) {
            expect(block.classList.contains(name)).toBe(true);
        }
        expect(spacedText(block)).toContain("Te deben de esta cuenta");
        expect(spacedText(block)).toContain("$850.00");
        expect(text()).toContain("Préstamos y deudas activas ligadas a esta cuenta.");
        const link = query(el, "[data-testid='owed-debts-link']");
        expect(link.getAttribute("href")).toBe("/contactos/deudas?cuenta=acc-1");
        expect(spacedText(link)).toBe("Ver las deudas de esta cuenta (Nómina Ana)");
        expect(link.classList.contains("min-h-11")).toBe(true);
        expect(link.classList.contains("underline")).toBe(true);
        expect(link.classList.contains("md:min-h-0")).toBe(true);
    });

    it("el importe de «Te deben» es headline-md mono y no se parte en móvil", () => {
        const { el } = setup(summary({ owedToMeInCents: 85_000 }));
        const value = query(el, "[data-testid='owed-card'] span.font-mono");
        for (const name of ["text-headline-md", "tabular-nums", "whitespace-nowrap"]) {
            expect(value.classList.contains(name)).toBe(true);
        }
    });

    it("quien escribe ve «Registrar movimiento» como modal con la cuenta, «Editar {nombre}» como modal y «Eliminar {nombre}»", () => {
        const { el, host } = setup(summary({ accountId: "acc-1", name: "Nómina Ana" }));
        const register = query(el, "[data-testid='register-movement']");
        expect(spacedText(register)).toBe("Registrar movimiento");
        expect(query(register, ".material-symbols-outlined").textContent).toBe("add");
        expect(register.getAttribute("href")).toContain("(modal:movimiento/nuevo;cuenta=acc-1;fija=1)");
        expect(register.classList.contains("hidden")).toBe(true);
        expect(register.classList.contains("md:inline-flex")).toBe(true);
        const edit = query(el, "a[aria-label='Editar Nómina Ana']");
        expect(edit.getAttribute("href")).toContain("modal:cuenta/acc-1/editar");
        for (const name of ["h-11", "w-11", "rounded-full", "border", "text-on-surface-variant"]) {
            expect(edit.classList.contains(name)).toBe(true);
        }
        const remove = query(el, "button[aria-label='Eliminar Nómina Ana']");
        for (const name of ["h-11", "w-11", "rounded-full", "border", "text-error"]) {
            expect(remove.classList.contains(name)).toBe(true);
        }
        remove.click();
        expect(host.removed).toBe(1);
    });

    it("un lector no ve acciones pero sí el saldo", () => {
        const { el, text } = setup(summary(), false);
        expect(el.querySelector("[data-testid='register-movement']")).toBeNull();
        expect(el.querySelector("a[aria-label^='Editar']")).toBeNull();
        expect(el.querySelector("button[aria-label^='Eliminar']")).toBeNull();
        expect(text()).toContain("Saldo disponible");
    });

    it("la tarjeta de resumen es una sección redondeada con borde, relleno 16 en móvil y 32 desde 768 px", () => {
        const { el } = setup();
        const section = query(el, "section");
        for (const name of [
            "rounded-lg",
            "border",
            "border-outline-variant",
            "bg-surface",
            "p-gutter-md",
            "md:p-gutter-xl",
            "gap-gutter-md",
            "md:gap-gutter-lg",
        ]) {
            expect(section.classList.contains(name)).toBe(true);
        }
        expect(section.getAttribute("aria-labelledby")).toBe("account-title");
    });
});
