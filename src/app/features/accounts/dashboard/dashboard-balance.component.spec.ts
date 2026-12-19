import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { DashboardBalanceComponent } from "./dashboard-balance.component";
import { emptySummary, fullSummary } from "./dashboard-fixtures";
import type { DashboardAccounts } from "./dashboard-model";

function setup(accounts: DashboardAccounts) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(DashboardBalanceComponent);
    fixture.componentRef.setInput("accounts", accounts);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, boxes: () => [...el.querySelectorAll("[data-testid='type-boxes'] > li")].map((li) => spacedText(li)) };
}

describe("DashboardBalanceComponent", () => {
    it("muestra el saldo total con su encabezado y el enlace «Administrar cuentas»", () => {
        const v = setup(fullSummary().accounts);
        expect(query(v.el, "h2").textContent.trim()).toBe("Saldo total disponible");
        expect(query(v.el, "[data-testid='assets']").textContent.trim()).toBe("$20,000.00");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-balance-title");
        const link = [...v.el.querySelectorAll("a")].find((a) => a.textContent.includes("Administrar cuentas"));
        expect(link?.getAttribute("href")).toBe("/cuentas");
    });

    it("un recuadro por tipo presente, en la secuencia de las secciones, con el crédito disponible y su apoyo", () => {
        const v = setup(fullSummary().accounts);
        expect(v.boxes()).toEqual([
            "Crédito disponible $7,500.00 Usado $2,500.00 de $10,000.00",
            "Débito $18,450.00",
            "Efectivo $1,550.00",
        ]);
    });

    it("sin tarjetas no hay recuadro de crédito y una sola cuenta deja un solo recuadro", () => {
        const base = fullSummary().accounts;
        const noCredit = setup({ ...base, byType: base.byType.filter((group) => group.type !== "CREDIT") });
        expect(noCredit.boxes()).toEqual(["Débito $18,450.00", "Efectivo $1,550.00"]);
        TestBed.resetTestingModule();
        const single = setup({ ...base, byType: [{ type: "DEBIT", count: 1, balanceInCents: 500 }] });
        expect(single.boxes()).toEqual(["Débito $5.00"]);
    });

    it("sin cuentas no pinta recuadros y los chips por tipo ya no existen", () => {
        const v = setup(emptySummary().accounts);
        expect(v.el.querySelector("[data-testid='type-boxes']")).toBeNull();
        expect(v.el.querySelector("[data-testid='type-chips']")).toBeNull();
    });

    it("el patrimonio neto y la deuda a plazos son líneas de definición, no recuadros", () => {
        const v = setup(fullSummary().accounts);
        const lines = [...v.el.querySelectorAll("dl > div")].map((item) => spacedText(item));
        expect(lines).toEqual(["Patrimonio neto $16,300.00", "Deuda a plazos $1,200.00"]);
        expect(v.el.querySelectorAll("dl > div.bg-surface-container-low")).toHaveLength(0);
    });

    it("un saldo y un patrimonio negativos llevan signo y tono de error, no solo color", () => {
        const base = fullSummary().accounts;
        const v = setup({
            ...base,
            assetsInCents: -12_300,
            netWorthInCents: -50_000,
            byType: [{ type: "DEBIT", count: 1, balanceInCents: -12_300 }],
        });
        const assets = query(v.el, "[data-testid='assets']");
        expect(assets.textContent.trim()).toContain("-");
        expect(assets.className).toContain("text-error");
        expect(query(v.el, "[data-testid='net-worth']").className).toContain("text-error");
        expect(v.boxes()[0]).toContain("-$123.00");
    });

    it("los recuadros entran con la animación escalonada del sistema", () => {
        const v = setup(fullSummary().accounts);
        const items = [...v.el.querySelectorAll("[data-testid='type-boxes'] > li")];
        expect(items.every((li) => li.classList.contains("zx-item-in"))).toBe(true);
    });
});
