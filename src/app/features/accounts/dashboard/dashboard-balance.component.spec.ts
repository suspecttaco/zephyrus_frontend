import { TestBed } from "@angular/core/testing";
import { query, spacedText } from "@app/testing/dom";
import { DashboardBalanceComponent } from "./dashboard-balance.component";
import { emptySummary, fullSummary } from "./dashboard-fixtures";
import type { DashboardAccounts } from "./dashboard-model";

function setup(
    accounts: DashboardAccounts = fullSummary().accounts,
    month = fullSummary().monthMovements,
    extra: { due?: number; updated?: string | null; userName?: string } = {},
) {
    const fixture = TestBed.createComponent(DashboardBalanceComponent);
    fixture.componentRef.setInput("accounts", accounts);
    fixture.componentRef.setInput("month", month);
    fixture.componentRef.setInput("dueInCents", extra.due ?? 300_000);
    fixture.componentRef.setInput("date", "sábado 19 de diciembre");
    fixture.componentRef.setInput("updated", extra.updated === undefined ? "13:36" : extra.updated);
    fixture.componentRef.setInput("userName", extra.userName ?? "Ana Gómez");
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const text = (testId: string) => spacedText(query(el, `[data-testid='${testId}']`));
    return { el, text };
}

describe("DashboardBalanceComponent: apertura", () => {
    it("el único h1 dice «Tu liquidez disponible hoy es» con el saldo de débito y efectivo", () => {
        const v = setup();
        const headings = v.el.querySelectorAll("h1");
        expect(headings).toHaveLength(1);
        expect(spacedText(headings[0])).toBe("Tu liquidez disponible hoy es $20,000.00");
        expect(v.text("assets")).toBe("$20,000.00");
        expect(v.el.querySelector("[data-testid='hero-total-label']")).toBeNull();
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe(headings[0].id);
    });

    it("la línea superior lleva la fecha, «Actualizado a las» con aria-live y el nombre", () => {
        const v = setup();
        expect(spacedText(query(v.el, "[data-testid='hero-kicker']"))).toBe(
            "sábado 19 de diciembre · Actualizado a las 13:36 · Ana Gómez",
        );
        const updated = query(v.el, "[data-testid='updated']");
        expect(updated.getAttribute("aria-live")).toBe("polite");
        expect(updated.textContent.trim()).toBe("Actualizado a las 13:36");
    });

    it("sin hora ni nombre la línea superior solo trae la fecha", () => {
        const v = setup(undefined, undefined, { updated: null, userName: "" });
        expect(spacedText(query(v.el, "[data-testid='hero-kicker']"))).toBe("sábado 19 de diciembre");
        expect(v.el.querySelector("[data-testid='updated']")).toBeNull();
    });

    it("la frase reparte el saldo en débito y efectivo y dice cuánto queda tras pagar el mes", () => {
        const v = setup();
        expect(v.text("type-box-DEBIT")).toBe("$18,450.00");
        expect(v.text("type-box-CASH")).toBe("$1,550.00");
        expect(v.text("after-month")).toBe("$17,000.00");
        const sentence = spacedText(query(v.el, "[data-testid='after-month']").closest("p, div") ?? v.el);
        expect(sentence).toBe(
            "Repartida en $18,450.00 de débito y $1,550.00 en efectivo. Tras pagar este mes (orientativo): $17,000.00 .",
        );
    });

    it("sin cuentas el reparto y el saldo son cero ", () => {
        const v = setup(emptySummary().accounts, emptySummary().monthMovements, { due: 0 });
        expect(v.text("assets")).toBe("$0.00");
        expect(v.text("type-box-DEBIT")).toBe("$0.00");
        expect(v.text("type-box-CASH")).toBe("$0.00");
    });

    it("el saldo a favor y los ingresos van en color de éxito, no en el de la marca", () => {
        const v = setup();
        for (const id of ["assets", "total-income"]) {
            const figure = query(v.el, `[data-testid='${id}']`);
            expect(figure.className, id).toContain("text-success");
            expect(figure.className, id).not.toContain("text-primary");
        }
    });

    it("un saldo y un patrimonio negativos llevan signo y color de error", () => {
        const base = fullSummary().accounts;
        const v = setup({ ...base, assetsInCents: -12_300, netWorthInCents: -50_000 }, undefined, { due: 0 });
        expect(v.text("assets")).toBe("-$123.00");
        expect(query(v.el, "[data-testid='assets']").className).toContain("text-error");
        expect(v.text("net-worth")).toBe("-$500.00");
        expect(query(v.el, "[data-testid='net-worth']").className).toContain("text-error");
        expect(query(v.el, "[data-testid='after-month']").className).toContain("text-error");
    });
});

describe("DashboardBalanceComponent: recuadros, barra y cifras", () => {
    it("«Flujo neto del mes» lleva signo y «Crédito disponible» solo el importe, sin línea de apoyo", () => {
        const v = setup();
        expect(v.text("total-net")).toBe("+$3,750.00");
        expect(spacedText(query(v.el, "[data-testid='type-box-CREDIT']"))).toBe("Crédito disponible $7,500.00");
        expect(v.el.querySelector("[data-testid='credit-support']")).toBeNull();
    });

    it("un flujo neto positivo va en el recuadro de éxito, no en el de la marca", () => {
        const v = setup();
        const box = query(v.el, "[data-testid='total-net']").closest("div") ?? v.el;
        expect(box.className).toContain("bg-success-container");
        expect(box.className).not.toContain("bg-primary-container");
    });

    it("un flujo neto negativo cambia el recuadro a tono de error", () => {
        const month = { ...fullSummary().monthMovements, netInCents: -80_000 };
        const v = setup(undefined, month);
        const box = query(v.el, "[data-testid='total-net']").closest("div") ?? v.el;
        expect(box.className).toContain("bg-error-container");
        expect(v.text("total-net")).toBe("-$800.00");
    });

    it("la barra de egresos sobre ingresos dice el porcentaje y mide lo gastado", () => {
        const v = setup();
        expect(v.text("flow-percent")).toBe("25% gastado");
        expect(v.text("total-transfer")).toBe("Transferencias (1): $10.00");
        const bar = query(v.el, "[data-testid='spent-bar']");
        expect(bar.getAttribute("role")).toBe("img");
        expect(bar.getAttribute("aria-label")).toContain("gastaste 25% de tus ingresos");
        const [kept, spent] = [...bar.children] as HTMLElement[];
        expect(spent.style.width).toBe("25%");
        expect(kept.style.width).toBe("75%");
    });

    it("sin ingresos no hay porcentaje: dice «—» y con egresos la barra queda toda de gasto", () => {
        const month = { ...fullSummary().monthMovements, incomeInCents: 0, incomeCount: 0 };
        const v = setup(undefined, month);
        expect(v.text("flow-percent")).toBe("— gastado");
        expect(
            [...query(v.el, "[data-testid='spent-bar']").children].map((el) => (el as HTMLElement).style.width),
        ).toEqual(["0%", "100%"]);
    });

    it("las cuatro cifras del mes llevan su recuento y su signo", () => {
        const v = setup();
        expect(v.text("total-income")).toBe("+$5,000.00");
        expect(v.text("total-expense")).toBe("-$1,250.00");
        expect(v.text("net-worth")).toBe("$16,300.00");
        expect(v.text("installment-debt")).toBe("$1,200.00");
        const labels = [...v.el.querySelectorAll("dl dt")].map((dt) => spacedText(dt));
        expect(labels).toEqual(["Ingresos del mes (1)", "Egresos del mes (2)", "Patrimonio neto", "Deuda a plazos"]);
        expect(query(v.el, "[data-testid='total-expense']").className).toContain("text-error");
    });

    it("sin egresos la cifra de egresos queda en cero sin signo", () => {
        const month = { ...fullSummary().monthMovements, expenseInCents: 0, expenseCount: 0 };
        expect(setup(undefined, month).text("total-expense")).toBe("$0.00");
    });
});

describe("DashboardBalanceComponent: anillos del móvil", () => {
    it("son dos, se ocultan desde 768 px y llevan la deuda de crédito (usado más a plazos), no lo que vence en el mes", () => {
        const v = setup(undefined, undefined, { due: 999_900 });
        const rings = query(v.el, "[data-testid='balance-rings']");
        expect(rings.classList.contains("md:hidden")).toBe(true);
        expect(rings.querySelectorAll("zx-ring-gauge")).toHaveLength(2);
        expect(v.text("credit-ring-amount")).toBe("$3,700.00");
        expect(v.text("flow-ring-amount")).toBe("$1,250.00");
        expect(rings.className).toContain("grid-cols-2");
        expect(rings.className).not.toContain("min-[400px]");
        expect(spacedText(query(v.el, "[data-testid='credit-ring']"))).toContain("Uso crédito");
        expect(spacedText(query(v.el, "[data-testid='flow-ring']"))).toContain("Flujo gasto");
        expect(spacedText(query(v.el, "[data-testid='credit-ring']"))).toContain("25%");
        expect(spacedText(query(v.el, "[data-testid='flow-ring']"))).toContain("25%");
    });

    it("cada anillo tiene su aria-label con las cifras", () => {
        const v = setup();
        const labels = [...v.el.querySelectorAll("zx-ring-gauge")].map((ring) => ring.getAttribute("aria-label"));
        expect(labels[0]).toBe("Uso del crédito: 25 % usado. Usado $3,700.00, disponible $7,500.00, límite $10,000.00");
        expect(labels[1]).toBe(
            "Flujo del mes: gastaste 25% de tus ingresos. Ingresos $5,000.00, gastos $1,250.00, neto $3,750.00",
        );
    });

    it("sin porcentaje de uso el anillo de crédito dice «—»", () => {
        const v = setup({ ...fullSummary().accounts, creditUtilizationPercent: null });
        expect(spacedText(query(v.el, "[data-testid='credit-ring'] zx-ring-gauge"))).toBe("—");
        expect(v.el.querySelector("[data-testid='credit-percent']")).toBeNull();
    });
});
