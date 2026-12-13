import { TestBed } from "@angular/core/testing";
import { query, spacedText } from "@app/testing/dom";
import { DashboardMonthTotalComponent } from "./dashboard-month-total.component";
import { emptySummary, fullSummary, person } from "./dashboard-fixtures";
import type { DashboardSummary } from "./dashboard-model";

function setup(summary: DashboardSummary) {
    const fixture = TestBed.createComponent(DashboardMonthTotalComponent);
    fixture.componentRef.setInput("summary", summary);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        text: () => spacedText(el),
        update(next: DashboardSummary) {
            fixture.componentRef.setInput("summary", next);
            fixture.detectChanges();
        },
    };
}

const withMonth = (cardsInCents: number, householdsInCents: number, totalInCents: number, net = 0) => {
    const base = emptySummary();
    return emptySummary({
        netInCents: net,
        owes: { ...base.owes, month: { month: "2026-12", cardsInCents, householdsInCents, totalInCents } },
    });
};

describe("DashboardMonthTotalComponent", () => {
    it("muestra el total del mes, el desglose y el texto de apoyo literal", () => {
        const v = setup(fullSummary());
        expect(query(v.el, "h2").textContent.trim()).toBe("Debes este mes");
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$3,100.00");
        const items = [...v.el.querySelectorAll("dl > div")].map((item) => spacedText(item));
        expect(items).toEqual(["Tarjetas $2,500.00", "Hogares $600.00"]);
        expect(v.text()).toContain(
            "Lo que vence este mes: tarjetas con fecha límite en el mes o sin fecha, y lo que debes en hogares.",
        );
    });

    it.each([
        ["solo tarjetas", 250_000, 0, 250_000],
        ["solo hogares", 0, 60_000, 60_000],
        ["ambos", 250_000, 60_000, 310_000],
    ])("%s: el total y el desglose salen tal cual del tablero", (_name, cards, households, total) => {
        const v = setup(withMonth(cards, households, total));
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe(
            `$${(total / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        );
        expect(v.el.querySelector("[data-testid='month-total']")?.classList.contains("zx-value-flash")).toBe(false);
    });

    it("el total mostrado es el del tablero aunque difiera de la suma de las personas", () => {
        const base = withMonth(0, 60_000, 60_000);
        const summary = emptySummary({
            ...base,
            owes: {
                ...base.owes,
                persons: [person({ iOweInCents: 60_000 }), person({ id: "u2", name: "Carla", iOweInCents: 60_000 })],
            },
        });
        const v = setup(summary);
        expect(query(v.el, "[data-testid='month-total']").textContent.trim()).toBe("$600.00");
    });

    it("con total 0 muestra «No tienes pagos pendientes este mes» con el mes en texto largo", () => {
        const v = setup(withMonth(0, 0, 0));
        expect(v.text()).toContain("No tienes pagos pendientes este mes");
        expect(v.text()).toContain("diciembre de 2026");
    });

    it("con total mayor que 0 no muestra el aviso de vacío", () => {
        const v = setup(withMonth(100, 0, 100));
        expect(v.text()).not.toContain("No tienes pagos pendientes este mes");
    });

    it.each([
        [50_000, "+$500.00", "trending_up", "text-success"],
        [-22_000, "-$220.00", "trending_down", "text-error"],
        [0, "$0.00", "trending_flat", "text-on-surface"],
    ])("balance orientativo %i: texto con signo %s, icono %s", (net, text, icon, tone) => {
        const v = setup(withMonth(0, 0, 0, net));
        const balance = query(v.el, "[data-testid='net']");
        expect(spacedText(balance)).toBe(text);
        expect(query(balance, ".material-symbols-outlined").textContent.trim()).toBe(icon);
        expect(balance.classList.contains(tone)).toBe(true);
        expect(query(v.el, "h3").textContent.trim()).toBe("Balance orientativo");
        expect(v.text()).toContain("Lo que te deben hoy menos lo que vence este mes; es una cifra orientativa.");
    });

    it("resalta la cifra del total cuando cambia después de la primera carga", () => {
        const v = setup(withMonth(100, 0, 100));
        const total = query(v.el, "[data-testid='month-total']");
        v.update(withMonth(200, 0, 200));
        expect(total.classList.contains("zx-value-flash")).toBe(true);
    });
});
