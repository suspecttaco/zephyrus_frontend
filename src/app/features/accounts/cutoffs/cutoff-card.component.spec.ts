import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { cutoff, cutoffOverdue, cutoffSettled, cutoffWithStatement, VISA_ID } from "./cutoff-fixtures";
import { CutoffCardComponent } from "./cutoff-card.component";
import { buildCutoffRows, type CardCutoff } from "./cutoff-model";

function setup(card: CardCutoff, canWrite = true) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-14T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(CutoffCardComponent);
    const [row] = buildCutoffRows([card], null, "2026-12-14").timeline;
    fixture.componentRef.setInput("row", row);
    fixture.componentRef.setInput("canWrite", canWrite);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, text: () => spacedText(el) };
}

describe("CutoffCardComponent", () => {
    it("usa las clases de la tarjeta del mockup: p-lg sm:p-xl, borde, rounded-lg y h-2 en la barra", () => {
        const { el } = setup(cutoff());
        const article = query(el, "article");
        for (const name of ["rounded-lg", "border", "bg-surface", "p-gutter-lg", "sm:p-gutter-xl", "gap-gutter-md"]) {
            expect(article.classList.contains(name), name).toBe(true);
        }
        const bar = query(el, "[role='progressbar']");
        expect(bar.classList.contains("h-2")).toBe(true);
        expect(bar.getAttribute("aria-valuenow")).toBe("22");
        expect(bar.getAttribute("aria-label")).toBe("Uso del límite (22 %)");
        expect(query(bar, "div").style.width).toBe("22%");
    });

    it("título en title-lg, línea de corte y pago con los días y los textos de deuda y mensualidades", () => {
        const { el, text } = setup(cutoff());
        expect(query(el, "h3").textContent.trim()).toBe("Visa");
        expect(query(el, "h3").classList.contains("text-title-lg")).toBe(true);
        expect(query(el, "[data-testid='cutoff-pair-open']").textContent.replace(/\s+/g, " ").trim()).toBe(
            "Corte 15 dic · pago 4 ene · En 21 días",
        );
        expect(query(el, "span.font-mono").className).toContain("text-headline-lg");
        expect(text()).toContain("$880.00 Deuda cargada Mensualidades en el corte: $500.00");
    });

    it("la insignia de aviso lleva notifications_active a 14 px y la neutra calendar_today", () => {
        const soon = setup(cutoff({ daysUntilCutOff: 1 }));
        const badge = query(soon.el, "[data-testid='cutoff-badge']");
        expect(badge.textContent).toContain("Mañana");
        expect(badge.className).toContain("bg-warning-container");
        expect(query(badge, ".material-symbols-outlined").textContent).toBe("notifications_active");
        expect(query(badge, ".material-symbols-outlined").className).toContain("text-[14px]");
        TestBed.resetTestingModule();
        const far = setup(cutoff({ daysUntilCutOff: 10 }));
        const neutral = query(far.el, "[data-testid='cutoff-badge']");
        expect(neutral.textContent).toContain("Faltan 10 días");
        expect(neutral.className).toContain("bg-surface-container");
        expect(query(neutral, ".material-symbols-outlined").textContent).toBe("calendar_today");
    });

    it("con estado cerrado pinta primero «Estado cerrado el …» y después «Corte …», cada línea con sus días", () => {
        const { el } = setup(cutoffWithStatement());
        const lines = [...el.querySelectorAll("[data-testid^='cutoff-pair-']")].map((line) =>
            line.textContent.replace(/\s+/g, " ").trim(),
        );
        expect(lines).toEqual([
            "Estado cerrado el 10 dic · pago 18 dic · En 6 días",
            "Corte 15 dic · pago 4 ene · En 21 días",
        ]);
    });

    it("con el estado vencido la línea cerrada dice «hace N días» en color de error", () => {
        const { el } = setup(cutoffOverdue());
        const closed = query(el, "[data-testid='cutoff-pair-closed']");
        expect(closed.textContent).toContain("hace 4 días");
        expect(closed.classList.contains("text-error")).toBe(true);
    });

    it("sin estado cerrado en cero no hay línea cerrada aunque haya deuda cargada", () => {
        const { el, text } = setup(cutoffSettled());
        expect(el.querySelector("[data-testid='cutoff-pair-closed']")).toBeNull();
        expect(text()).toContain("$1,824.83 Deuda cargada");
    });

    it("sin días de pago la línea dice «sin fecha límite de pago»", () => {
        const { el } = setup(cutoff({ paymentDueDays: null, nextPaymentDueDate: null, currentPaymentDueDate: null }));
        expect(query(el, "[data-testid='cutoff-pair-open']").textContent.trim()).toBe(
            "Corte 15 dic · sin fecha límite de pago",
        );
    });

    it("con saldo a favor el importe es cero y la leyenda sigue siendo «Deuda cargada»", () => {
        const { text } = setup(cutoff({ balanceInCents: -12_000 }));
        expect(text()).toContain("$0.00 Deuda cargada");
        expect(text()).not.toContain("Saldo a favor");
    });

    it("«Ver ciclo» es un botón secundario redondeado a la tarjeta y «Pagar» abre el modal de pago", () => {
        const { el } = setup(cutoff());
        const cycle = [...el.querySelectorAll("a")].find((a) => spacedText(a).startsWith("Ver ciclo"));
        expect(cycle?.getAttribute("href")).toBe(`/cuentas/${VISA_ID}`);
        for (const name of ["rounded-full", "border", "min-h-11", "px-gutter-md", "text-label-lg"]) {
            expect(cycle?.classList.contains(name), name).toBe(true);
        }
        const pay = [...el.querySelectorAll("a")].find((a) => spacedText(a).startsWith("Pagar"));
        expect(pay?.classList.contains("bg-primary")).toBe(true);
        expect(pay?.classList.contains("rounded-full")).toBe(true);
        expect(query(pay as Element, ".material-symbols-outlined").className).toContain("text-[18px]");
        expect(pay?.getAttribute("href")).toContain(`modal:tarjeta/${VISA_ID}/pagar`);
    });

    it("sin deuda cargada «Pagar» queda deshabilitado y «Sin deuda cargada» va bajo la fila de botones, a la derecha y en label-lg", () => {
        const { el } = setup(cutoff({ balanceInCents: 0 }));
        const pay = [...el.querySelectorAll("a")].find((a) => spacedText(a).startsWith("Pagar"));
        expect(pay?.getAttribute("aria-disabled")).toBe("true");
        expect(pay?.getAttribute("href")).toBeNull();
        expect(pay?.classList.contains("bg-surface-container")).toBe(true);
        expect(pay?.classList.contains("cursor-not-allowed")).toBe(true);
        const legend = query(el, `#cutoff-legend-${VISA_ID}`);
        expect(legend.textContent.trim()).toBe("Sin deuda cargada");
        expect(legend.classList.contains("text-label-lg")).toBe(true);
        expect(legend.classList.contains("self-end")).toBe(true);
        expect(legend.classList.contains("text-right")).toBe(true);
        expect(pay?.getAttribute("aria-describedby")).toBe(legend.id);
        expect(legend.querySelector("a")).toBeNull();
        expect(legend.previousElementSibling?.querySelector("a")).not.toBeNull();
    });

    it("un lector ve «Ver ciclo» pero ni «Pagar» ni la leyenda", () => {
        const { el } = setup(cutoff({ balanceInCents: 0 }), false);
        const links = [...el.querySelectorAll("a")].map((a) => spacedText(a));
        expect(links.some((link) => link.startsWith("Ver ciclo"))).toBe(true);
        expect(links.some((link) => link.startsWith("Pagar"))).toBe(false);
        expect(el.querySelector(`#cutoff-legend-${VISA_ID}`)).toBeNull();
    });
});
