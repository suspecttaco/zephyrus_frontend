import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import type { CutoffAmount } from "./agenda-model";
import { DashboardAgendaComponent } from "./dashboard-agenda.component";
import {
    card,
    emptySummary,
    ORO,
    overdueCard,
    payableCard,
    PLAZO,
    settledCard,
    upcoming,
    VISA,
} from "./dashboard-fixtures";
import type { DashboardCard, DashboardSummary, DashboardUpcomingItem, WindowDays } from "./dashboard-model";

function build(items: DashboardUpcomingItem[], cards: DashboardCard[] = [], patch: Partial<DashboardSummary> = {}) {
    return emptySummary({
        upcoming: { windowDays: 30, truncated: false, items },
        owes: { ...emptySummary().owes, cards },
        ...patch,
    });
}

function setup(
    summary: DashboardSummary,
    options: { canWrite?: boolean; days?: WindowDays; amounts?: ReadonlyMap<string, CutoffAmount> } = {},
) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(DashboardAgendaComponent);
    fixture.componentRef.setInput("summary", summary);
    fixture.componentRef.setInput("days", options.days ?? 30);
    fixture.componentRef.setInput("canWrite", options.canWrite ?? true);
    fixture.componentRef.setInput("amounts", options.amounts ?? new Map());
    const changes: WindowDays[] = [];
    fixture.componentInstance.daysChanged.subscribe((days) => changes.push(days));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        changes,
        rows: () => [...el.querySelectorAll("li[data-kind]")],
        text: () => spacedText(el),
    };
}

const recurring = (id: string, date: string, days: number, patch: Partial<DashboardUpcomingItem> = {}) =>
    upcoming({
        kind: "RECURRING_PAYMENT",
        sourceId: id,
        accountName: "Visa",
        description: `Pago ${id}`,
        dueDate: date,
        daysUntilDue: days,
        amountInCents: 59_900,
        ...patch,
    });

describe("DashboardAgendaComponent: encabezado y horizonte", () => {
    it("tiene su título, su región etiquetada y el selector de 7, 30 y 90 días con el activo marcado", () => {
        const v = setup(build([recurring("a", "2026-12-14", 2)]));
        expect(query(v.el, "h2").textContent.trim()).toBe("Agenda de pagos y cortes");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("dash-agenda-title");
        const group = query(v.el, "zx-dashboard-segmented [role='group']");
        expect(group.getAttribute("aria-label")).toBe("Horizonte de agenda");
        const buttons = [...group.querySelectorAll("button")];
        expect(buttons.map((b) => b.textContent.trim())).toEqual(["7 días", "30 días", "90 días"]);
        expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
        expect(buttons.every((b) => b.classList.contains("min-h-11"))).toBe(true);
    });

    it("elegir otro horizonte emite el cambio sin pedir nada", () => {
        const v = setup(build([]));
        const seven = [...v.el.querySelectorAll("zx-dashboard-segmented button")].find(
            (b) => b.textContent.trim() === "7 días",
        );
        (seven as HTMLElement).click();
        expect(v.changes).toEqual([7]);
    });

    it("la insignia dice cuántos avisos hay y se oculta sin ninguno", () => {
        const withNotices = setup(build([recurring("a", "2026-12-12", 0), recurring("b", "2026-12-13", 1)]));
        expect(query(withNotices.el, "[data-testid='agenda-notices']").textContent.trim()).toBe("2 avisos");
        TestBed.resetTestingModule();
        const one = setup(build([recurring("a", "2026-12-12", 0)]));
        expect(query(one.el, "[data-testid='agenda-notices']").textContent.trim()).toBe("1 aviso");
        TestBed.resetTestingModule();
        const none = setup(build([recurring("a", "2026-12-25", 13)]));
        expect(none.el.querySelector("[data-testid='agenda-notices']")).toBeNull();
    });

    it("el contenido se vuelve a montar con zx-content-in al cambiar la ventana", () => {
        const v = setup(build([recurring("a", "2026-12-25", 13)]));
        const before = query(v.el, ".zx-content-in");
        v.fixture.componentRef.setInput("days", 7);
        v.fixture.detectChanges();
        expect(query(v.el, ".zx-content-in")).not.toBe(before);
    });
});

describe("DashboardAgendaComponent: filas", () => {
    it("muestra «Hoy», «Mañana» y la fecha con el título, el apoyo y el importe, en orden cronológico", () => {
        const v = setup(
            build([
                recurring("c", "2026-12-20", 8, { amountInCents: 850_000 }),
                recurring("a", "2026-12-12", 0),
                recurring("b", "2026-12-13", 1),
            ]),
        );
        const whens = v.rows().map((row) => spacedText(query(row, "[data-testid='agenda-when']")));
        expect(whens).toEqual(["Hoy", "Mañana", "20 dic"]);
        const first = spacedText(v.rows()[0]);
        expect(first).toContain("Pago a");
        expect(first).toContain("Visa");
        expect(first).toContain("$599.00");
        expect(spacedText(v.rows()[2])).toContain("$8,500.00");
        expect(spacedText(v.rows()[2])).toContain("En 8 días");
    });

    it("el pago de hoy lleva «Vence hoy» en el apoyo y el de otro día no", () => {
        const v = setup(build([recurring("a", "2026-12-12", 0), recurring("b", "2026-12-20", 8)]));
        expect(spacedText(v.rows()[0])).toContain("Visa · Vence hoy");
        expect(spacedText(v.rows()[1])).not.toContain("Vence hoy");
    });

    it("las filas urgentes llevan insignia con tono de advertencia o error y no solo color", () => {
        const v = setup(
            build([recurring("late", "2026-12-10", -2, { overdue: true }), recurring("soon", "2026-12-15", 3)]),
        );
        const badges = v.rows().map((row) => query(row, "zx-badge"));
        expect(badges[0].className).toContain("bg-error-container");
        expect(spacedText(badges[0])).toBe("Venció hace 2 días");
        expect(badges[1].className).toContain("bg-warning-container");
        expect(spacedText(badges[1])).toBe("En 3 días");
    });

    it("el título enlaza al pago recurrente, a los cortes de la tarjeta o es texto sin destino", () => {
        const v = setup(
            build([
                recurring("rec-1", "2026-12-14", 2),
                upcoming({ kind: "CARD_PAYMENT", dueDate: "2026-12-30", daysUntilDue: 18 }),
                upcoming({ kind: "INSTALLMENT", sourceId: "p1", description: "Laptop", dueDate: "2026-12-31" }),
            ]),
        );
        expect(query(v.rows()[0], "[data-testid='agenda-action']").getAttribute("href")).toBe(
            "/pagos-recurrentes/rec-1/confirmar?ocurrencia=2026-12-14&origen=inicio",
        );
        expect(query(v.rows()[0], "span.font-title a").getAttribute("href")).toBe("/pagos-recurrentes/rec-1");
        expect(query(v.rows()[1], "span.font-title a").getAttribute("href")).toBe(`/cuentas/${VISA}`);
        expect(v.rows()[2].querySelector("span.font-title a")).toBeNull();
    });

    it("la deuda de hogar agrupada va al final, sin fecha, con «Sin fecha límite» y su número de pagos", () => {
        const v = setup(
            build([
                upcoming({
                    kind: "DEBT",
                    sourceId: "h1",
                    description: "Casa Roma",
                    dueDate: null,
                    daysUntilDue: null,
                    amountInCents: 30_000,
                }),
                upcoming({
                    kind: "DEBT",
                    sourceId: "h1",
                    description: "Casa Roma",
                    dueDate: null,
                    daysUntilDue: null,
                    amountInCents: 30_000,
                }),
                recurring("a", "2026-12-14", 2),
            ]),
        );
        const last = spacedText(v.rows()[1]);
        expect(last).toContain("Pagos pendientes en Casa Roma");
        expect(last).toContain("2 pagos");
        expect(last).toContain("Sin fecha límite");
        expect(last).toContain("$600.00");
    });

    it("las filas entran escalonadas con --zx-index y tienen su tipo accesible", () => {
        const v = setup(build([recurring("a", "2026-12-14", 2), recurring("b", "2026-12-15", 3)]));
        const rows = v.rows() as HTMLElement[];
        expect(rows.every((row) => row.classList.contains("zx-item-in"))).toBe(true);
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
        expect(rows[0].querySelector(".sr-only")?.textContent).toContain("Pago recurrente");
    });
});

describe("DashboardAgendaComponent: pago de tarjeta con el estado cerrado", () => {
    const payment = (patch: Partial<DashboardUpcomingItem> = {}) =>
        upcoming({ kind: "CARD_PAYMENT", dueDate: "2026-12-18", daysUntilDue: 6, amountInCents: 250_000, ...patch });

    it("la fila muestra el payable del ítem y «Estado cerrado el …» sin el apoyo del ciclo abierto", () => {
        const v = setup(build([payment()], [payableCard({ daysUntilCutOff: 20 })]));
        const row = v.rows().find((candidate) => candidate.getAttribute("data-kind") === "CARD_PAYMENT");
        if (row === undefined) {
            throw new Error("Sin la fila del pago de tarjeta");
        }
        expect(spacedText(query(row, "[data-testid='agenda-amount']"))).toBe("$2,500.00");
        expect(spacedText(row)).toContain("Estado cerrado el 10 dic");
        expect(spacedText(row)).not.toContain("Ciclo que cierra");
    });

    it("un estado vencido sale con «Venció hace 4 días» en tono de error y cuenta como aviso", () => {
        const item = payment({
            sourceId: PLAZO,
            accountId: PLAZO,
            accountName: "Liverpool",
            description: "Liverpool",
            dueDate: "2026-12-08",
            daysUntilDue: -4,
            overdue: true,
            amountInCents: 90_000,
        });
        const v = setup(build([item], [overdueCard({ daysUntilCutOff: 20 })]));
        const row = v.rows()[0];
        expect(spacedText(query(row, "zx-badge"))).toBe("Venció hace 4 días");
        expect(query(row, "zx-badge").className).toContain("bg-error-container");
        expect(spacedText(row)).toContain("$900.00");
        expect(spacedText(row)).toContain("Estado cerrado el 10 nov");
        expect(query(v.el, "[data-testid='agenda-notice-overdue']").textContent).toContain("Tienes 1 pago vencido");
    });

    it("el caso del humano: estado en cero con cargos posteriores no trae pago de tarjeta ni avisos", () => {
        const v = setup(build([], [settledCard({ daysUntilCutOff: 20, nextCutOffDate: "2027-01-06" })]));
        expect(v.rows().filter((row) => row.getAttribute("data-kind") === "CARD_PAYMENT")).toHaveLength(0);
        expect(v.rows().every((row) => row.getAttribute("data-kind") === "CUTOFF")).toBe(true);
        expect(v.el.querySelector("[data-testid='agenda-notices']")).toBeNull();
    });
});

describe("DashboardAgendaComponent: acciones y roles", () => {
    const items = () => [
        recurring("rec-1", "2026-12-13", 1),
        recurring("rec-1", "2026-12-20", 8),
        upcoming({ kind: "CARD_PAYMENT", dueDate: "2026-12-30", daysUntilDue: 18 }),
    ];

    it("quien escribe ve «Confirmar» solo en la ocurrencia más antigua con énfasis por urgencia y el pago de tarjeta no lleva botón", () => {
        const v = setup(build(items()));
        const actions = v.rows().map((row) => row.querySelector("[data-testid='agenda-action']"));
        expect(actions[0]?.textContent).toContain("Confirmar");
        expect(actions[0]?.className).toContain("bg-primary");
        expect(actions[1]).toBeNull();
        expect(actions[2]).toBeNull();
        expect(actions.every((action) => action === null || action.className.includes("min-h-11"))).toBe(true);
    });

    it("un lector no ve botones en los pagos, ni «Confirmar» ni «Pagar»", () => {
        const v = setup(build(items()), { canWrite: false });
        expect(v.el.querySelectorAll("[data-testid='agenda-action']")).toHaveLength(0);
        expect(v.text()).not.toContain("Confirmar");
        expect(v.text()).not.toContain("Pagar");
    });

    it("el nombre accesible de cada acción incluye a qué pago se refiere", () => {
        const v = setup(build(items()));
        expect(query(v.rows()[0], "[data-testid='agenda-action'] .sr-only").textContent).toContain("Pago rec-1");
    });
});

describe("DashboardAgendaComponent: cortes", () => {
    const cards = () => [card({ accountId: VISA, name: "Visa", nextCutOffDate: "2026-12-15", daysUntilCutOff: 3 })];

    it("la fila de corte lleva fecha, uso del límite y «Ver ciclo», sin importe si aún no llega", () => {
        const v = setup(build([], cards()));
        const row = spacedText(v.rows()[0]);
        expect(row).toContain("Corte de tarjeta Visa");
        expect(row).toContain("15 dic · 37 % de uso");
        const link = query(v.rows()[0], "[data-testid='agenda-action']");
        expect(link.getAttribute("href")).toBe(`/cuentas/${VISA}`);
        expect(link.textContent).toContain("Ver ciclo");
        expect(v.rows()[0].querySelector("[data-testid='agenda-amount']")).toBeNull();
    });

    it("con el importe del ciclo lo muestra y rotula «estimado» si el ciclo no cerró", () => {
        const amounts = new Map<string, CutoffAmount>([[VISA, { amountInCents: 150_000, estimated: true }]]);
        const v = setup(build([], cards()), { amounts });
        expect(query(v.rows()[0], "[data-testid='agenda-amount']").textContent.trim()).toBe("$1,500.00");
        expect(query(v.rows()[0], "[data-testid='agenda-estimated']").textContent.trim()).toBe("estimado");
        TestBed.resetTestingModule();
        const closed = setup(build([], cards()), {
            amounts: new Map([[VISA, { amountInCents: 150_000, estimated: false }]]),
        });
        expect(closed.el.querySelector("[data-testid='agenda-estimated']")).toBeNull();
    });

    it("un corte fuera de la ventana no aparece", () => {
        const far = [card({ accountId: ORO, nextCutOffDate: "2027-01-20", daysUntilCutOff: 39 })];
        expect(setup(build([], far), { days: 30 }).rows()).toHaveLength(0);
    });
});

describe("DashboardAgendaComponent: avisos, tope y vacío", () => {
    it("los pagos vencidos y los saldos sin cuadrar salen como avisos dentro del bloque", () => {
        const v = setup(build([recurring("late", "2026-12-10", -2, { overdue: true })], [], { reconciled: false }));
        expect(query(v.el, "[data-testid='agenda-notice-overdue']").textContent).toContain("Tienes 1 pago vencido");
        expect(query(v.el, "[data-testid='agenda-notice-stale']").textContent).toContain("podrían no estar al día");
        expect(v.el.querySelector("[data-testid='agenda-notice-overdue']")?.getAttribute("role")).toBe("alert");
    });

    it("muestra las primeras seis filas y el resto tras «Ver N más» sin perder ninguna", () => {
        const many = Array.from({ length: 9 }, (_, i) => recurring(`r${String(i)}`, "2026-12-20", 8));
        const v = setup(build(many));
        expect(v.el.querySelectorAll("[data-testid='upcoming-list'] > li")).toHaveLength(6);
        expect(v.el.querySelectorAll("[data-testid='upcoming-rest'] > li")).toHaveLength(3);
        expect(spacedText(query(v.el, "zx-disclosure summary"))).toBe("Ver 3 más");
        expect((query(v.el, "zx-disclosure details") as HTMLDetailsElement).open).toBe(false);
    });

    it("sin filas dice «Sin pagos en los próximos N días»", () => {
        const v = setup(build([]), { days: 7 });
        expect(query(v.el, "[data-testid='agenda-empty']").textContent.trim()).toBe("Sin pagos en los próximos 7 días");
        expect(v.el.querySelector("ul")).toBeNull();
    });

    it("con el corte del backend en 50 pagos avisa que la lista es parcial", () => {
        const items = Array.from({ length: 50 }, (_, i) => recurring(`r${String(i)}`, "2026-12-30", 18));
        const v = setup(emptySummary({ upcoming: { windowDays: 30, truncated: true, items } }));
        expect(query(v.el, "[data-testid='upcoming-truncated']").textContent.trim()).toBe(
            "Se muestran los primeros 50 pagos; acota la ventana.",
        );
    });
});
