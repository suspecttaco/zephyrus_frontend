import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { card, emptySummary, upcoming } from "./dashboard-fixtures";
import type { DashboardSummary, DashboardUpcomingItem, WindowDays } from "./dashboard-model";
import { DashboardUpcomingComponent } from "./dashboard-upcoming.component";

@Component({
    imports: [DashboardUpcomingComponent],
    template: `<zx-dashboard-upcoming
        [summary]="summary()"
        [days]="days()"
        [canWrite]="canWrite()"
        [coveredActions]="covered()"
        (daysChanged)="changes.push($event)"
    />`,
})
class HostComponent {
    readonly summary = signal<DashboardSummary>(emptySummary());
    readonly days = signal<WindowDays>(30);
    readonly canWrite = signal(true);
    readonly covered = signal<ReadonlySet<string>>(new Set());
    readonly changes: WindowDays[] = [];
}

function setup(
    items: DashboardUpcomingItem[],
    patch: {
        truncated?: boolean;
        days?: WindowDays;
        canWrite?: boolean;
        cards?: DashboardSummary["owes"]["cards"];
        covered?: ReadonlySet<string>;
    } = {},
) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-12T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.componentInstance;
    host.days.set(patch.days ?? 30);
    host.canWrite.set(patch.canWrite ?? true);
    host.covered.set(patch.covered ?? new Set());
    const base = emptySummary();
    host.summary.set(
        emptySummary({
            owes: { ...base.owes, cards: patch.cards ?? [] },
            upcoming: { windowDays: patch.days ?? 30, items, truncated: patch.truncated ?? false },
        }),
    );
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = () => [...el.querySelectorAll<HTMLElement>("ul[role='list'] > li")];
    return { fixture, host, el, rows, text: (index: number) => spacedText(rows()[index]) };
}

const debt = (sourceId: string, name: string, amount: number): DashboardUpcomingItem =>
    upcoming({
        kind: "DEBT",
        sourceId,
        accountId: null,
        accountName: null,
        description: name,
        dueDate: null,
        daysUntilDue: null,
        amountInCents: amount,
    });

describe("DashboardUpcomingComponent", () => {
    it("muestra una fila por clase con su icono, cuenta, importe, fecha e insignia", () => {
        const v = setup([
            upcoming({ daysUntilDue: 8 }),
            upcoming({
                kind: "INSTALLMENT",
                description: "Televisión",
                dueDate: "2026-12-15",
                daysUntilDue: 3,
                amountInCents: 10_000,
                installmentNumber: 3,
                totalInstallments: 12,
            }),
            upcoming({
                kind: "RECURRING_PAYMENT",
                description: "Internet",
                accountName: "Nómina BBVA",
                dueDate: "2026-12-20",
                daysUntilDue: 8,
                amountInCents: 59_900,
            }),
            debt("g1", "Casa Roma", 60_000),
        ]);
        expect(v.rows().map((row) => row.querySelector(".material-symbols-outlined")?.textContent)).toEqual([
            "credit_card",
            "event_repeat",
            "autorenew",
            "handshake",
        ]);
        expect(v.text(0)).toContain("Visa Clásica");
        expect(v.text(0)).toContain("20 dic");
        expect(v.text(0)).toContain("En 8 días");
        expect(v.text(0)).toContain("$2,500.00");
        expect(v.text(2)).toContain("Internet");
        expect(v.text(2)).toContain("Nómina BBVA");
        expect(v.text(2)).toContain("$599.00");
    });

    it("la mensualidad dice «Mensualidad 3 de 12»", () => {
        const v = setup([
            upcoming({ kind: "INSTALLMENT", installmentNumber: 3, totalInstallments: 12, description: "Televisión" }),
        ]);
        expect(v.text(0)).toContain("Mensualidad 3 de 12");
        expect(v.text(0)).toContain("Televisión");
    });

    it("un pago vencido lleva la insignia «Venció hace N días» de error", () => {
        const v = setup([upcoming({ overdue: true, daysUntilDue: -4, dueDate: "2026-12-08" })]);
        const badge = query(v.rows()[0], "zx-badge");
        expect(badge.textContent.trim()).toBe("Venció hace 4 días");
        expect(badge.classList.contains("bg-error-container")).toBe(true);
    });

    it("un pago de hoy y uno de mañana llevan «Hoy» y «Mañana»", () => {
        const v = setup([
            upcoming({ daysUntilDue: 0, dueDate: "2026-12-12" }),
            upcoming({ daysUntilDue: 1, dueDate: "2026-12-13" }),
        ]);
        expect(query(v.rows()[0], "zx-badge").textContent.trim()).toBe("Hoy");
        expect(query(v.rows()[1], "zx-badge").textContent.trim()).toBe("Mañana");
    });

    it("las deudas se agrupan por hogar al final con «Sin fecha límite» y el número de pagos", () => {
        const v = setup([
            debt("a", "Casa", 10_000),
            debt("a", "Casa", 20_000),
            debt("a", "Casa", 30_000),
            upcoming({ description: "Visa" }),
            debt("b", "Depa", 5_000),
            debt("b", "Depa", 7_000),
        ]);
        expect(v.rows()).toHaveLength(3);
        expect(v.text(0)).toContain("Visa");
        expect(v.text(1)).toContain("Pagos pendientes en Casa");
        expect(v.text(1)).toContain("3 pagos");
        expect(v.text(1)).toContain("Sin fecha límite");
        expect(v.text(1)).toContain("$600.00");
        expect(v.text(2)).toContain("Pagos pendientes en Depa");
        expect(v.text(2)).toContain("2 pagos");
        expect(v.text(2)).toContain("$120.00");
    });

    it("una deuda sola dice «1 pago»", () => {
        const v = setup([debt("a", "Casa", 60_000)]);
        expect(v.text(0)).toContain("1 pago");
        expect(v.text(0)).not.toContain("1 pagos");
    });

    it("truncado: avisa que se muestran los primeros 50", () => {
        const v = setup([upcoming()], { truncated: true });
        expect(v.el.textContent).toContain("Se muestran los primeros 50 pagos; acota la ventana.");
        TestBed.resetTestingModule();
        const normal = setup([upcoming()]);
        expect(normal.el.textContent).not.toContain("Se muestran los primeros 50");
    });

    it("la fecha límite del pago de tarjeta dice a qué estado pertenece", () => {
        const dates = {
            cutOffDay: 18,
            paymentDueDays: 10,
            currentPaymentDueDate: "2026-12-28",
            daysUntilPaymentDue: 16,
            nextCutOffDate: "2027-01-18",
            nextPaymentDueDate: "2027-01-28",
        };
        const closed = setup([upcoming({ dueDate: "2026-12-28", daysUntilDue: 16 })], { cards: [card(dates)] });
        expect(closed.text(0)).toContain("Estado cerrado el 18 dic");
        TestBed.resetTestingModule();
        const open = setup([upcoming({ dueDate: "2027-01-28", daysUntilDue: 47 })], { cards: [card(dates)] });
        expect(open.text(0)).toContain("Ciclo que cierra el 18 ene");
        TestBed.resetTestingModule();
        const unknown = setup([upcoming({ dueDate: "2026-12-28" })], { cards: [] });
        expect(unknown.text(0)).not.toContain("Estado cerrado");
    });

    it("muestra las primeras 6 filas y deja el resto en «Ver N más» sin perder ninguna", () => {
        const items = Array.from({ length: 8 }, (_, index) =>
            upcoming({
                sourceId: `c${String(index)}`,
                description: `Pago ${String(index)}`,
                dueDate: `2026-12-${String(13 + index)}`,
                daysUntilDue: index + 1,
            }),
        );
        const v = setup(items);
        const visible = [...v.el.querySelectorAll("[data-testid='upcoming-list'] > li")];
        const rest = [...v.el.querySelectorAll("[data-testid='upcoming-rest'] > li")];
        expect(visible).toHaveLength(6);
        expect(rest).toHaveLength(2);
        expect(spacedText(query(v.el, "zx-disclosure summary"))).toBe("Ver 2 más");
        expect((query(v.el, "zx-disclosure details") as HTMLDetailsElement).open).toBe(false);
        expect(spacedText(rest[1])).toContain("Pago 7");
    });

    it("con 6 filas o menos no hay «Ver N más»", () => {
        const v = setup([upcoming(), upcoming({ sourceId: "b" })]);
        expect(v.el.querySelector("zx-disclosure")).toBeNull();
    });

    it("el aviso de truncado desaparece si la ventana elegida ya quedó cubierta", () => {
        const far = setup([upcoming({ dueDate: "2026-12-25", daysUntilDue: 13 })], { truncated: true, days: 7 });
        expect(far.el.querySelector("[data-testid='upcoming-truncated']")).toBeNull();
    });

    it("vacío: «Sin pagos en los próximos {n} días»", () => {
        const v = setup([], { days: 7 });
        expect(v.el.textContent).toContain("Sin pagos en los próximos 7 días");
        expect(v.el.querySelector("ul")).toBeNull();
    });

    it("el control ofrece 7, 30 y 90 días con el activo marcado", () => {
        const v = setup([]);
        const chips = [...v.el.querySelectorAll<HTMLButtonElement>("zx-chip-group button")];
        expect(chips.map((chip) => chip.textContent.trim())).toEqual(["7 días", "30 días", "90 días"]);
        expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
        expect(query(v.el, "zx-chip-group [role='group']").getAttribute("aria-label")).toBe(
            "Ventana de próximos pagos",
        );
    });

    it("pulsar 7 días emite daysChanged(7) y marca el chip activo", () => {
        const v = setup([]);
        const chips = [...v.el.querySelectorAll<HTMLButtonElement>("zx-chip-group button")];
        chips[0].click();
        v.fixture.detectChanges();
        expect(v.host.changes).toEqual([7]);
        expect(chips[0].getAttribute("aria-pressed")).toBe("true");
    });

    it("cambiar la ventana vuelve a animar el contenido con zx-content-in", () => {
        const v = setup([upcoming()]);
        const before = query(v.el, ".zx-content-in");
        v.host.days.set(90);
        v.fixture.detectChanges();
        expect(query(v.el, ".zx-content-in")).not.toBe(before);
    });

    it("las filas entran escalonadas y solo los pagos de tarjeta enlazan a su corte", () => {
        const v = setup([upcoming({ sourceId: "c1", description: "Visa" }), upcoming({ kind: "INSTALLMENT" })]);
        expect(v.rows().map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
        expect(v.rows().every((row) => row.classList.contains("zx-item-in"))).toBe(true);
        const link = v.rows()[0].querySelector("a");
        expect(link?.getAttribute("href")).toBe("/cortes/c1");
        expect(link?.textContent.trim()).toBe("Visa");
        expect(v.rows()[1].querySelector("a")).toBeNull();
    });

    it("el título de la clase queda como texto accesible", () => {
        const v = setup([upcoming(), debt("a", "Casa", 1)]);
        expect(v.rows()[0].querySelector(".sr-only")?.textContent.trim()).toBe("Pago de tarjeta:");
        expect(v.rows()[1].querySelector(".sr-only")?.textContent.trim()).toBe("Deuda:");
    });

    describe("pagos recurrentes", () => {
        const RID = "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01";
        const items = [
            upcoming({
                kind: "RECURRING_PAYMENT",
                sourceId: RID,
                description: "Luz",
                dueDate: "2026-12-20",
                daysUntilDue: 8,
            }),
            upcoming({
                kind: "RECURRING_PAYMENT",
                sourceId: RID,
                description: "Luz",
                dueDate: "2027-01-20",
                daysUntilDue: 39,
            }),
            upcoming({
                kind: "RECURRING_PAYMENT",
                sourceId: "7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c02",
                description: "Renta",
                dueDate: "2026-12-25",
                daysUntilDue: 13,
            }),
        ];

        it("el nombre enlaza al detalle del pago", () => {
            const v = setup(items);
            const link = [...v.rows()[0].querySelectorAll("a")].find(
                (a) => a.getAttribute("href") === `/pagos-recurrentes/${RID}`,
            );
            expect(link?.textContent).toContain("Luz");
        });

        it("solo la ocurrencia más antigua de cada pago lleva «Confirmar», con su fecha y origen=inicio", () => {
            const v = setup(items);
            const confirms = v
                .rows()
                .map((row) => [...row.querySelectorAll("a")].find((a) => a.textContent.includes("Confirmar")));
            expect(confirms[0]?.getAttribute("href")).toBe(
                `/pagos-recurrentes/${RID}/confirmar?ocurrencia=2026-12-20&origen=inicio`,
            );
            expect(confirms[1]).toBeUndefined();
            expect(confirms[2]?.getAttribute("href")).toContain("ocurrencia=2026-12-25");
        });

        it("no repite «Confirmar» cuando una alerta visible ya lleva esa acción", () => {
            const v = setup(items, { covered: new Set([`${RID}|2026-12-20`]) });
            expect(v.rows()[0].textContent).not.toContain("Confirmar");
            expect(v.rows()[2].textContent).toContain("Confirmar");
        });

        it("un lector no ve «Confirmar»", () => {
            const v = setup(items, { canWrite: false });
            expect(v.el.textContent).not.toContain("Confirmar");
        });
    });
});
