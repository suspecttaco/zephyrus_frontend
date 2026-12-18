import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { query, spacedText } from "@app/testing/dom";
import { DashboardAccountsComponent } from "./dashboard-accounts.component";
import { EFECTIVO, emptySummary, fullSummary, NOMINA, VISA } from "./dashboard-fixtures";
import type { DashboardAccounts } from "./dashboard-model";

function setup(accounts: DashboardAccounts, canWrite = true) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(DashboardAccountsComponent);
    fixture.componentRef.setInput("accounts", accounts);
    fixture.componentRef.setInput("canWrite", canWrite);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        text: () => spacedText(el),
        update(next: DashboardAccounts) {
            fixture.componentRef.setInput("accounts", next);
            fixture.detectChanges();
        },
    };
}

describe("DashboardAccountsComponent", () => {
    it("muestra el saldo total disponible con zxMoney y su encabezado", () => {
        const v = setup(fullSummary().accounts);
        expect(query(v.el, "h2").textContent.trim()).toBe("Saldo total disponible");
        expect(query(v.el, "[data-testid='assets']").textContent.trim()).toBe("$20,000.00");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-accounts-title");
    });

    it("los chips por tipo rotulan Débito, Efectivo y «Crédito usado»", () => {
        const v = setup(fullSummary().accounts);
        const chips = [...v.el.querySelectorAll("[data-testid='type-chips'] zx-badge")].map((chip) => spacedText(chip));
        expect(chips).toEqual([
            expect.stringContaining("Débito $18,450.00"),
            expect.stringContaining("Efectivo $1,550.00"),
            expect.stringContaining("Crédito usado $2,500.00"),
        ]);
    });

    it("muestra crédito disponible, deuda a plazos, patrimonio neto y el enlace «Administrar cuentas»", () => {
        const v = setup(fullSummary().accounts);
        const metrics = [...v.el.querySelectorAll("dl > div")].map((item) => spacedText(item));
        expect(metrics).toEqual([
            "Crédito disponible $7,500.00",
            "Deuda a plazos $1,200.00",
            "Patrimonio neto $16,300.00",
        ]);
        const link = [...v.el.querySelectorAll("a")].find((a) => a.textContent.includes("Administrar cuentas"));
        expect(link?.getAttribute("href")).toBe("/cuentas");
    });

    it("lista «Mis cuentas» con enlace a cada detalle, tipo y saldo", () => {
        const v = setup(fullSummary().accounts);
        const rows = [...v.el.querySelectorAll("ul[role='list'] > li a")];
        expect(rows.map((row) => row.getAttribute("href"))).toEqual([
            `/cuentas/${NOMINA}`,
            "/cuentas/1c7a7e63-8eae-4b56-9c8c-3e2e6c4f9d22",
            `/cuentas/${VISA}`,
        ]);
        expect(spacedText(rows[0])).toContain("Nómina BBVA");
        expect(rows[0].textContent).toContain("Débito");
        expect(rows[0].textContent).toContain("$18,450.00");
    });

    it("la tarjeta muestra crédito usado, disponible y una barra con nombre y valor", () => {
        const v = setup(fullSummary().accounts);
        const credit = [...v.el.querySelectorAll("ul[role='list'] > li")].at(2);
        expect(spacedText(credit as HTMLElement)).toContain("$2,500.00");
        expect(spacedText(credit as HTMLElement)).toContain("Crédito usado · Disponible $7,500.00");
        const bar = query(credit as HTMLElement, "[role='progressbar']");
        expect(bar.getAttribute("aria-label")).toBe("Uso del límite de Visa Clásica");
        expect(bar.getAttribute("aria-valuenow")).toBe("25");
    });

    it("una tarjeta sin límite no pinta barra", () => {
        const base = fullSummary().accounts;
        const v = setup({
            ...base,
            items: [{ ...base.items[2], creditLimitInCents: null, availableCreditInCents: null }],
        });
        expect(v.el.querySelector("[role='progressbar']")).toBeNull();
    });

    it("un saldo negativo lleva signo y no solo color", () => {
        const base = fullSummary().accounts;
        const v = setup({
            ...base,
            assetsInCents: -12_345,
            items: [{ ...base.items[0], balanceInCents: -12_345 }],
        });
        expect(query(v.el, "[data-testid='assets']").textContent.trim()).toBe("-$123.45");
        expect(query(v.el, "ul[role='list'] > li a").textContent).toContain("-$123.45");
        expect(query(v.el, "[data-testid='assets']").classList.contains("text-error")).toBe(true);
    });

    it("sin cuentas: estado vacío con «Crear cuenta» solo para quien escribe", () => {
        const writer = setup(emptySummary().accounts, true);
        expect(query(writer.el, "zx-empty-state h2").textContent.trim()).toBe("Aún no tienes cuentas");
        const create = [...writer.el.querySelectorAll("zx-empty-state a")].find(
            (a) => a.textContent.trim() === "Crear cuenta",
        );
        expect(create?.getAttribute("href")).toBe("/cuentas/nueva");
        TestBed.resetTestingModule();
        const reader = setup(emptySummary().accounts, false);
        expect(reader.el.querySelector("zx-empty-state a")).toBeNull();
        expect(reader.text()).toContain("Aún no tienes cuentas");
    });

    it("la cifra principal resalta solo cuando cambia después de la primera carga", () => {
        const base = fullSummary().accounts;
        const v = setup(base);
        const assets = query(v.el, "[data-testid='assets']");
        expect(assets.classList.contains("zx-value-flash")).toBe(false);
        v.update({ ...base });
        expect(assets.classList.contains("zx-value-flash")).toBe(false);
        v.update({ ...base, assetsInCents: base.assetsInCents + 500 });
        expect(assets.classList.contains("zx-value-flash")).toBe(true);
    });

    it("las filas entran escalonadas con --zx-index", () => {
        const v = setup(fullSummary().accounts);
        const rows = [...v.el.querySelectorAll<HTMLElement>("ul[role='list'] > li")];
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1", "2"]);
        expect(rows.every((row) => row.classList.contains("zx-item-in"))).toBe(true);
    });
});

describe("DashboardAccountsComponent: lo que te deben y tu parte", () => {
    function withItems(patches: Record<string, Record<string, unknown>>): DashboardAccounts {
        const base = fullSummary().accounts;
        return { ...base, items: base.items.map((item) => ({ ...item, ...(patches[item.id] ?? {}) })) };
    }
    const rowOf = (el: HTMLElement, href: string) => query(el, `ul[role='list'] > li a[href='${href}']`);

    it("crédito con por cobrar: barra segmentada y «Te deben $X · Tu parte $Y»", () => {
        const v = setup(withItems({ [VISA]: { owedToMeInCents: 100_000, ownShareInCents: 270_000 } }));
        const row = rowOf(v.el, `/cuentas/${VISA}`);
        expect(spacedText(query(row, "[data-testid='account-owed']"))).toBe("Te deben $1,000.00 · Tu parte $2,700.00");
        const bar = query(row, "zx-split-bar");
        expect(bar.getAttribute("aria-label")).toBe("Uso del límite: tu parte $2,700.00, te deben $1,000.00");
        expect(row.querySelector("zx-progress-bar")).toBeNull();
        const own = Number.parseFloat(row.querySelector<HTMLElement>("[data-segment='own']")?.style.width ?? "0");
        const owed = Number.parseFloat(row.querySelector<HTMLElement>("[data-segment='owed']")?.style.width ?? "0");
        expect(own + owed).toBeCloseTo(25, 1);
    });

    it("crédito sin por cobrar conserva su barra sencilla y no agrega líneas", () => {
        const v = setup(fullSummary().accounts);
        const row = rowOf(v.el, `/cuentas/${VISA}`);
        expect(row.querySelector("zx-progress-bar")).not.toBeNull();
        expect(row.querySelector("zx-split-bar")).toBeNull();
        expect(row.querySelector("[data-testid='account-owed']")).toBeNull();
    });

    it.each([
        ["débito", NOMINA],
        ["efectivo", EFECTIVO],
    ])("%s con por cobrar: solo «Te deben $X» sin tu parte", (_name, id) => {
        const v = setup(withItems({ [id]: { owedToMeInCents: 30_000 } }));
        const row = rowOf(v.el, `/cuentas/${id}`);
        expect(spacedText(query(row, "[data-testid='account-owed']"))).toBe("Te deben $300.00");
        expect(row.textContent).not.toContain("Tu parte");
        expect(row.querySelector("zx-split-bar")).toBeNull();
    });

    it("sin por cobrar en débito y efectivo no hay línea nueva", () => {
        const v = setup(fullSummary().accounts);
        expect(v.el.querySelectorAll("[data-testid='account-owed']")).toHaveLength(0);
    });

    it("las filas conservan el orden y la entrada escalonada", () => {
        const v = setup(withItems({ [VISA]: { owedToMeInCents: 100_000, ownShareInCents: 270_000 } }));
        const rows = [...v.el.querySelectorAll<HTMLElement>("ul[role='list'] > li")];
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1", "2"]);
    });
});
