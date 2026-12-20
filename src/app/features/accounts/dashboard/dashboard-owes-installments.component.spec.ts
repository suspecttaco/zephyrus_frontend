import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { DashboardOwesInstallmentsComponent } from "./dashboard-owes-installments.component";
import type { InstallmentsView } from "./owes-month";

const VIEW: InstallmentsView = {
    totalInCents: 45_000,
    count: 3,
    coverage: { complete: true, throughDate: null },
};

function setup(view: InstallmentsView = VIEW) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(DashboardOwesInstallmentsComponent);
    fixture.componentRef.setInput("view", view);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, text: () => spacedText(el) };
}

describe("DashboardOwesInstallmentsComponent", () => {
    it("es una sola fila con el total, el número de mensualidades y que no están incluidas en el total", () => {
        const v = setup();
        expect(query(v.el, "[data-testid='owes-installments']").getAttribute("aria-labelledby")).toBe(
            "dash-owes-installments-title",
        );
        expect(query(v.el, "#dash-owes-installments-title").textContent.trim()).toBe("Cuotas a plazos por cargar");
        expect(query(v.el, "[data-testid='installments-total']").textContent.trim()).toBe("$450.00");
        expect(query(v.el, "[data-testid='installments-summary']").textContent.trim()).toBe(
            "3 mensualidades · no incluidas en el total",
        );
        expect(v.el.querySelector("[data-testid='installments-coverage']")).toBeNull();
    });

    it("no trae detalle plegable ni líneas por mensualidad", () => {
        const v = setup();
        expect(v.el.querySelector("details")).toBeNull();
        expect(v.el.querySelector("[data-testid='installment-line']")).toBeNull();
        expect(v.el.querySelector("[data-testid='installments-card']")).toBeNull();
    });

    it("con cobertura parcial dice «Al menos» y declara hasta qué fecha se cuentan las cuotas", () => {
        const v = setup({ ...VIEW, coverage: { complete: false, throughDate: "2026-12-19" } });
        expect(query(v.el, "[data-testid='installments-total']").textContent.trim()).toBe("Al menos $450.00");
        expect(query(v.el, "[data-testid='installments-coverage']").textContent.trim()).toBe(
            "Hay más de 50 pagos próximos: se cuentan las cuotas hasta el 19 dic",
        );
    });

    it("un solo pago dice «1 mensualidad» y el total resalta solo cuando cambia", () => {
        const v = setup({ ...VIEW, count: 1 });
        expect(query(v.el, "[data-testid='installments-summary']").textContent).toContain("1 mensualidad ·");
        const total = query(v.el, "[data-testid='installments-total']");
        expect(total.classList.contains("zx-value-flash")).toBe(false);
        v.fixture.componentRef.setInput("view", { ...VIEW, totalInCents: 50_000 });
        v.fixture.detectChanges();
        expect(total.classList.contains("zx-value-flash")).toBe(true);
    });
});
