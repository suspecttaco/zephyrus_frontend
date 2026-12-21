import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { query } from "@app/testing/dom";
import type { AccountType, SectionFigure } from "./account-model";
import { AccountSectionHeaderComponent } from "./account-section-header.component";

@Component({
    imports: [AccountSectionHeaderComponent],
    template: `<zx-account-section-header
        [type]="type()"
        [count]="count()"
        [figure]="figure()"
        headingId="accounts-type-x"
    />`,
})
class HostComponent {
    readonly type = signal<AccountType>("CREDIT");
    readonly count = signal(3);
    readonly figure = signal<SectionFigure>({ kind: "limit", cents: 7_000_000 });
}

function setup(type: AccountType, count: number, figure: SectionFigure) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.type.set(type);
    fixture.componentInstance.count.set(count);
    fixture.componentInstance.figure.set(figure);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, text: (selector: string) => query(el, selector).textContent.replace(/\s+/g, " ").trim() };
}

describe("AccountSectionHeaderComponent", () => {
    it("crédito: icono, nombre, subtítulo, recuento y «Límite total»", () => {
        const { el, text } = setup("CREDIT", 3, { kind: "limit", cents: 7_000_000 });
        expect(text("span.rounded-full")).toContain("Crédito");
        expect(query(el, "span.rounded-full .material-symbols-outlined").textContent.trim()).toBe("credit_card");
        const heading = query(el, "h2");
        expect(heading.id).toBe("accounts-type-x");
        expect(text("h2 .md\\:hidden")).toBe("Tarjetas");
        expect(text("[data-testid='section-title-long']")).toBe("Tarjetas de crédito");
        expect(text("[data-testid='section-count']")).toBe("3 cuentas ·");
        expect(text("[data-testid='section-figure']")).toBe("Límite total $70,000.00");
        expect(text("[data-testid='section-figure-short']")).toBe("Límite $70,000.00");
    });

    it("débito: el subtotal del saldo en verde y sin recuento, como el diseño", () => {
        const { el, text } = setup("DEBIT", 1, { kind: "balance", cents: 3_255_000 });
        expect(query(el, "h2").textContent.trim()).toBe("Cuentas de débito");
        expect(el.querySelector("[data-testid='section-count']")).toBeNull();
        expect(text("[data-testid='section-figure']")).toBe("$32,550.00");
        expect(query(el, "[data-testid='section-figure']").className).toContain("text-success");
    });

    it("efectivo con saldo negativo usa el color de error", () => {
        const { el, text } = setup("CASH", 2, { kind: "balance", cents: -5_000 });
        expect(query(el, "h2").textContent.trim()).toBe("Efectivo en mano");
        expect(text("[data-testid='section-figure']")).toBe("-$50.00");
        expect(query(el, "[data-testid='section-figure']").className).toContain("text-error");
    });

    it("cada tipo usa su píldora con tokens del tema", () => {
        const classes = (["CREDIT", "DEBIT", "CASH"] as const).map((type) => {
            TestBed.resetTestingModule();
            const { el } = setup(type, 1, { kind: "balance", cents: 0 });
            return query(el, "span.rounded-full").className;
        });
        expect(classes[0]).toContain("bg-secondary-container");
        expect(classes[1]).toContain("bg-primary-container");
        expect(classes[2]).toContain("bg-surface-container");
    });
});
