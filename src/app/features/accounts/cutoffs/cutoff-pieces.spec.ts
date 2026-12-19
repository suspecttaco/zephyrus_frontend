import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { creditSummary } from "../account-fixtures";
import {
    cardPaymentMovement,
    cycleView,
    installmentItem,
    movement,
    NOMINA_ID,
    PURCHASE_ID,
    RECURRING_ID,
    recurringItem,
    totals,
    VISA_ID,
} from "./cutoff-fixtures";
import { CutoffStripComponent } from "./cutoff-strip.component";
import type { StatementCycleView } from "./cutoff-model";
import { CycleCardComponent } from "./cycle-card.component";
import { CycleMovementsComponent } from "./cycle-movements.component";
import { CycleProjectedComponent } from "./cycle-projected.component";
import { CycleTotalsComponent } from "./cycle-totals.component";

const provide = () =>
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: NOW, useValue: () => new Date("2026-12-14T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });

describe("CutoffStripComponent", () => {
    function render(patch = {}) {
        provide();
        const fixture = TestBed.createComponent(CutoffStripComponent);
        fixture.componentRef.setInput(
            "summary",
            creditSummary({
                accountId: VISA_ID,
                balanceInCents: 88_000,
                nextInstallmentsTotalInCents: 50_000,
                nextCutOffDate: "2026-12-15",
                daysUntilCutOff: 1,
                nextPaymentDueDate: "2027-01-04",
                currentPaymentDueDate: null,
                daysUntilPaymentDue: null,
                ...patch,
            }),
        );
        fixture.detectChanges();
        return { fixture, el: fixture.nativeElement as HTMLElement };
    }

    it("muestra las cuatro cifras del resumen con los montos del sondeo", () => {
        const { el } = render();
        const cards = [...el.querySelectorAll("article")].map((card) => spacedText(card));
        expect(cards).toEqual([
            "Deuda cargada $880.00",
            "Mensualidades en el próximo corte $500.00",
            "Próximo corte 15 dic 2026 Mañana",
            "Pago límite Corte 15 dic · pago 4 ene En 21 días",
        ]);
    });

    it("sin corte ni fecha límite lo dice y deja la deuda en tono neutro si es cero", () => {
        const { el } = render({
            balanceInCents: 0,
            nextCutOffDate: null,
            daysUntilCutOff: null,
            nextPaymentDueDate: null,
        });
        expect(el.textContent).toContain("Sin día de corte");
        expect(el.textContent).toContain("Sin fecha límite de pago");
        expect(query(el, "article p").className).toContain("text-on-surface");
    });

    it("la fecha límite usa currentPaymentDueDate con sus días y las tarjetas entran escalonadas", () => {
        const { el } = render({ currentPaymentDueDate: "2026-12-30", daysUntilPaymentDue: 16 });
        expect(spacedText(el.querySelectorAll("article")[3])).toBe(
            "Pago límite Estado cerrado el 10 dic · pago 30 dic En 16 días Corte 15 dic · pago 4 ene En 21 días",
        );
        expect([...el.querySelectorAll("article")].every((card) => card.classList.contains("zx-item-in"))).toBe(true);
    });

    it("zxValueFlash solo marca la cifra cuando cambia, no en la primera pintura", () => {
        const { fixture, el } = render();
        const debt = query(el, "article p");
        expect(debt.classList.contains("zx-value-flash")).toBe(false);
        fixture.componentRef.setInput("summary", creditSummary({ accountId: VISA_ID, balanceInCents: 40_000 }));
        fixture.detectChanges();
        expect(query(el, "article p").classList.contains("zx-value-flash")).toBe(true);
    });
});

describe("CycleCardComponent", () => {
    @Component({
        imports: [CycleCardComponent],
        template: `<zx-cycle-card [view]="view()" (navigate)="events.push($event)" />`,
    })
    class HostComponent {
        readonly view = signal<StatementCycleView>(cycleView());
        readonly events: (string | null)[] = [];
    }

    function render(view = cycleView()) {
        provide();
        const fixture = TestBed.createComponent(HostComponent);
        fixture.componentInstance.view.set(view);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        return {
            fixture,
            host: fixture.componentInstance,
            el,
            text: () => spacedText(el),
            previous: () => query(el, "[data-testid='previous-cycle']"),
            next: () => query(el, "[data-testid='next-cycle']"),
        };
    }

    it("muestra el rango, el corte, el pago límite y la insignia «En curso»", () => {
        const { el, text } = render();
        expect(query(el, "h2").textContent.trim()).toBe("15 nov 2026 – 14 dic 2026");
        expect(text()).toContain("Corte: 15 dic 2026");
        expect(text()).toContain("Pago límite: 4 ene 2027");
        const badge = query(el, "zx-badge");
        expect(spacedText(badge)).toBe("En curso");
        expect(badge.querySelector(".material-symbols-outlined")?.textContent).toBe("schedule");
    });

    it.each([
        ["CLOSED", "Cerrado", "lock"],
        ["FUTURE", "Proyectado", "upcoming"],
    ] as const)("el estado %s se muestra como «%s» con icono", (status, label, icon) => {
        const view = cycleView();
        const { el } = render({ ...view, cycle: { ...view.cycle, status } });
        expect(spacedText(query(el, "zx-badge"))).toBe(label);
        expect(query(el, "zx-badge .material-symbols-outlined").textContent).toBe(icon);
    });

    it("sin fecha límite de pago lo dice", () => {
        const view = cycleView();
        const { text } = render({ ...view, cycle: { ...view.cycle, paymentDueDate: null } });
        expect(text()).toContain("Sin fecha límite de pago");
    });

    it("los botones traen la fecha vecina en el nombre accesible y emiten la fecha de corte", () => {
        const { previous, next, host, fixture } = render();
        expect(previous().getAttribute("aria-label")).toBe("Ciclo anterior, corte 15 nov 2026");
        expect(next().getAttribute("aria-label")).toBe("Ciclo siguiente, corte 15 ene 2027");
        expect(previous().className).toContain("min-h-11");
        previous().click();
        next().click();
        fixture.detectChanges();
        expect(host.events).toEqual(["2026-11-15", "2027-01-15"]);
    });

    it("en los extremos el botón queda con aria-disabled, leyenda y sin emitir", () => {
        const { previous, next, text, host } = render(cycleView({ previous: null, next: null }));
        expect(previous().getAttribute("aria-disabled")).toBe("true");
        expect(next().getAttribute("aria-disabled")).toBe("true");
        expect(text()).toContain("Solo se consultan los últimos 24 ciclos");
        expect(text()).toContain("Solo se consultan los próximos 12 ciclos");
        previous().click();
        next().click();
        expect(host.events).toEqual([]);
    });

    it("«Ir al ciclo actual» aparece solo si el estado no es CURRENT y emite null", () => {
        const current = render();
        expect(current.el.querySelector("[data-testid='current-cycle']")).toBeNull();
        TestBed.resetTestingModule();
        const view = cycleView();
        const closed = render({ ...view, cycle: { ...view.cycle, status: "CLOSED" } });
        query(closed.el, "[data-testid='current-cycle']").click();
        expect(closed.host.events).toEqual([null]);
    });

    it("anuncia el ciclo en una región aria-live", () => {
        const { el } = render();
        const live = query(el, "[aria-live='polite']");
        expect(live.className).toContain("sr-only");
        expect(live.textContent.trim()).toBe("Ciclo del 15 nov 2026 – 14 dic 2026");
    });
});

describe("CycleTotalsComponent", () => {
    function render(value = totals()) {
        provide();
        const fixture = TestBed.createComponent(CycleTotalsComponent);
        fixture.componentRef.setInput("totals", value);
        fixture.componentRef.setInput("accountId", VISA_ID);
        fixture.detectChanges();
        return { fixture, el: fixture.nativeElement as HTMLElement };
    }

    it("muestra los cuatro totales del sondeo con los abonos aparte y su nota", () => {
        const { el } = render();
        expect(query(el, "[data-testid='total-charges']").textContent.trim()).toBe("$1,200.00");
        expect(query(el, "[data-testid='total-projected']").textContent.trim()).toBe("$500.00");
        expect(query(el, "[data-testid='total-cycle']").textContent.trim()).toBe("$1,700.00");
        expect(query(el, "[data-testid='total-credits']").textContent.trim()).toBe("$500.00");
        expect(spacedText(el)).toContain("Se informan aparte: no se restan del total del ciclo");
        expect(spacedText(el)).toContain("Cargos más lo que falta por cargar");
    });

    it("los plurales y los ceros salen bien", () => {
        const { el } = render(
            totals({
                chargesInCents: 0,
                chargesCount: 0,
                creditsInCents: 10_000,
                creditsCount: 2,
                projectedInCents: 0,
                projectedCount: 1,
                cycleTotalInCents: 0,
            }),
        );
        const text = spacedText(el);
        expect(text).toContain("Cargos del ciclo $0.00 0 movimientos");
        expect(text).toContain("Mensualidades y pagos por cargar $0.00 1 elemento");
        expect(text).toContain("Abonos y reembolsos $100.00 2 movimientos");
        expect(query(el, "[data-testid='total-cycle']").textContent.trim()).toBe("$0.00");
    });

    it("no suma ni resta: el total del ciclo es el que entrega la API", () => {
        const { el } = render(totals({ cycleTotalInCents: 999_999 }));
        expect(query(el, "[data-testid='total-cycle']").textContent.trim()).toBe("$9,999.99");
    });

    it("zxValueFlash solo al cambiar la cifra", () => {
        const { fixture, el } = render();
        expect(query(el, "[data-testid='total-charges']").classList.contains("zx-value-flash")).toBe(false);
        fixture.componentRef.setInput("totals", totals({ chargesInCents: 5_000 }));
        fixture.detectChanges();
        expect(query(el, "[data-testid='total-charges']").classList.contains("zx-value-flash")).toBe(true);
        expect(query(el, "[data-testid='total-credits']").classList.contains("zx-value-flash")).toBe(false);
    });
});

describe("CycleProjectedComponent", () => {
    function render(items = [installmentItem(), recurringItem()]) {
        provide();
        const fixture = TestBed.createComponent(CycleProjectedComponent);
        fixture.componentRef.setInput("items", items);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        return { el, rows: () => [...el.querySelectorAll("li")] };
    }

    it("lista la mensualidad y el recurrente, cada uno con su enlace, en el orden de la API", () => {
        const { el, rows } = render();
        expect(query(el, "h2").textContent.trim()).toBe("Por cargar en este ciclo");
        expect(spacedText(rows()[0])).toBe("Laptop Mensualidad 1 de 6 · 15 dic 2026 Ver compra Laptop $500.00");
        expect(rows()[0].querySelector("a")?.getAttribute("href")).toBe(`/tarjetas/${PURCHASE_ID}`);
        expect(spacedText(rows()[1])).toBe(
            "Netflix Pago recurrente · 20 dic 2026 Por confirmar Ver pago Netflix $220.00",
        );
        const link = rows()[1].querySelector("a");
        expect(link?.getAttribute("href")).toBe(`/pagos-recurrentes/${RECURRING_ID}`);
        expect(link?.textContent.replace(/\s+/g, " ").trim()).toBe("Ver pago Netflix");
    });

    it("una mensualidad con fecha fuera del rango se muestra tal cual y la nota lo explica", () => {
        const { el } = render([installmentItem({ date: "2026-12-15" })]);
        expect(el.textContent).toContain("15 dic 2026");
        expect(el.textContent).toContain(
            "Las mensualidades se cargan el día del corte y cuentan en el ciclo que cierra.",
        );
    });

    it("un recurrente vencido lleva la insignia «Vencido» de error", () => {
        const { rows } = render([recurringItem({ occurrenceStatus: "OVERDUE" })]);
        const badge = query(rows()[0], "zx-badge");
        expect(badge.textContent.trim()).toBe("Vencido");
        expect(badge.className).toContain("bg-error-container");
    });

    it("usa iconos por tipo y entrada escalonada", () => {
        const { rows } = render();
        expect(rows().map((row) => row.querySelector(".material-symbols-outlined")?.textContent)).toEqual([
            "event_repeat",
            "autorenew",
        ]);
        expect(rows().every((row) => row.classList.contains("zx-item-in"))).toBe(true);
    });

    it("sin elementos la sección no se muestra", () => {
        const { el } = render([]);
        expect(el.querySelector("section")).toBeNull();
    });
});

describe("CycleMovementsComponent", () => {
    @Component({
        imports: [CycleMovementsComponent],
        template: `<zx-cycle-movements
            [data]="data()"
            [accountId]="accountId"
            [page]="page()"
            [totalPages]="totalPages()"
            [total]="total()"
            [busy]="busy()"
            contentKey="a"
            (pageChange)="pages.push($event)"
        />`,
    })
    class HostComponent {
        readonly data = signal([movement(), cardPaymentMovement()]);
        readonly accountId = VISA_ID;
        readonly page = signal(1);
        readonly totalPages = signal(3);
        readonly total = signal(45);
        readonly busy = signal(false);
        readonly pages: number[] = [];
    }

    function render() {
        provide();
        const fixture = TestBed.createComponent(HostComponent);
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        return {
            fixture,
            host: fixture.componentInstance,
            el,
            rows: () => [...el.querySelectorAll("zx-movement-row")],
        };
    }

    afterEach(() => {
        document.body.replaceChildren();
    });

    it("muestra el cargo con «−» y el pago entrante con «+» neutro con el origen", () => {
        const { rows } = render();
        const [expense, payment] = rows();
        expect(query(expense, ".sr-only").textContent).toContain("Egreso de $1,200.00");
        expect(expense.textContent).toContain("−$1,200.00");
        expect(query(expense, "span.font-mono").className).toContain("text-error");
        expect(payment.textContent).toContain("+$500.00");
        expect(query(payment, "span.font-mono").className).toContain("text-on-surface");
        expect(payment.textContent).toContain("Card payment: Visa");
        expect(payment.textContent).toContain("Transferencia de Nomina");
    });

    it("añade las insignias de asiento por cada combinación", () => {
        const { fixture, host, rows } = render();
        const base = movement().posting;
        host.data.set([
            movement({ posting: { ...base, status: "IN_PROCESS", postedDate: "2026-12-16" } }),
            movement({ posting: { ...base, postedDate: "2026-12-12" } }),
            movement({
                posting: {
                    ...base,
                    postedDate: "2026-12-16",
                    statement: {
                        paymentDueDate: null,
                        paidDateCutOffDate: "2026-12-15",
                        cutOffDate: "2027-01-15",
                        shiftedToNextCycle: true,
                    },
                },
            }),
        ]);
        fixture.detectChanges();
        const badges = rows().map((row) => [...row.querySelectorAll("zx-badge")].map((b) => spacedText(b)));
        expect(badges).toEqual([
            ["En proceso"],
            ["Asentado el 12 dic"],
            ["Asentado el 16 dic", "Cuenta al ciclo del 15 ene 2027"],
        ]);
    });

    it("el encabezado dice «Movimientos del ciclo» con el total y la lista es una ul con aria-busy al cargar", () => {
        const { fixture, host, el } = render();
        expect(query(el, "h2").textContent.trim()).toBe("Movimientos del ciclo");
        expect(el.textContent).toContain("45 movimientos");
        const list = query(el, "ul");
        expect(list.getAttribute("aria-busy")).toBeNull();
        host.busy.set(true);
        fixture.detectChanges();
        expect(list.getAttribute("aria-busy")).toBe("true");
        expect(list.className).toContain("opacity-60");
    });

    it("pagina de 20 en 20 con eventos y enfoca el encabezado", () => {
        const { fixture, host, el } = render();
        expect(query(el, "nav").getAttribute("aria-label")).toBe("Paginación de movimientos del ciclo");
        [...el.querySelectorAll("nav button")]
            .find((b) => b.textContent.includes("Siguiente"))
            ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        fixture.detectChanges();
        expect(host.pages).toEqual([2]);
        const component = fixture.debugElement.query((d) => d.name === "zx-cycle-movements")
            .componentInstance as CycleMovementsComponent;
        component.focusHeading();
        expect(document.activeElement).toBe(query(el, "h2"));
    });

    it("con una sola página no hay paginación y sin datos la sección no existe", () => {
        const { fixture, host, el } = render();
        host.totalPages.set(1);
        fixture.detectChanges();
        expect(el.querySelector("zx-pagination")).toBeNull();
        host.data.set([]);
        fixture.detectChanges();
        expect(el.querySelector("section")).toBeNull();
    });

    it("las transferencias entre cuentas distinguen origen y destino por el nombre del movimiento", () => {
        const { fixture, host, rows } = render();
        host.data.set([
            movement({
                type: "TRANSFER",
                accountId: VISA_ID,
                destinationAccountId: NOMINA_ID,
                destinationAccountName: "Nomina",
                description: "",
            }),
        ]);
        fixture.detectChanges();
        expect(rows()[0].textContent).toContain("−$1,200.00");
        expect(rows()[0].textContent).toContain("Transferencia a Nomina");
    });
});

describe("CycleTotalsComponent: lo que te deben y tu parte", () => {
    function render(value = totals(), status: "CURRENT" | "FUTURE" | "CLOSED" = "CURRENT") {
        provide();
        const fixture = TestBed.createComponent(CycleTotalsComponent);
        fixture.componentRef.setInput("totals", value);
        fixture.componentRef.setInput("accountId", VISA_ID);
        fixture.componentRef.setInput("status", status);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        return { fixture, el, owed: () => el.querySelector("[data-testid='cycle-owed']") };
    }

    const OWED = totals({
        cycleTotalInCents: 170_000,
        owedFromChargesInCents: 30_000,
        owedFromProjectedInCents: 20_000,
        owedToMeInCents: 50_000,
        ownShareInCents: 120_000,
    });

    it.each(["CURRENT", "FUTURE"] as const)("%s: bloque con total, desglose y tu parte del ciclo", (status) => {
        const { el, owed } = render(OWED, status);
        expect(query(el, "h3#cycle-owed-title").textContent.trim()).toBe("Te deben de este ciclo");
        expect(query(el, "[data-testid='total-owed']").textContent.trim()).toBe("$500.00");
        expect(query(el, "[data-testid='owed-charges']").textContent.trim()).toBe("$300.00");
        expect(query(el, "[data-testid='owed-projected']").textContent.trim()).toBe("$200.00");
        expect(spacedText(el)).toContain("De cargos");
        expect(spacedText(el)).toContain("De mensualidades y pagos por cargar");
        expect(spacedText(query(el, "[data-testid='own-share-cycle']"))).toBe(
            "$1,200.00 Total del ciclo menos lo que te deben",
        );
        expect(spacedText(el)).toContain("Tu parte del ciclo");
        expect(owed()?.classList.contains("zx-content-in")).toBe(true);
    });

    it("CLOSED: rótulo «Aún te deben de este ciclo» y sin tu parte aunque llegue un valor", () => {
        const { el } = render(OWED, "CLOSED");
        expect(query(el, "h3#cycle-owed-title").textContent.trim()).toBe("Aún te deben de este ciclo");
        expect(query(el, "[data-testid='total-owed']").textContent.trim()).toBe("$500.00");
        expect(el.querySelector("[data-testid='own-share-cycle']")).toBeNull();
        expect(spacedText(el)).not.toContain("Tu parte del ciclo");
    });

    it("CLOSED con ownShare null no calcula nada", () => {
        const { el } = render(totals({ ...OWED, ownShareInCents: null }), "CLOSED");
        expect(el.querySelector("[data-testid='own-share-cycle']")).toBeNull();
    });

    it("por cobrar en cero, en cualquier estado, no pinta el bloque", () => {
        for (const status of ["CURRENT", "FUTURE", "CLOSED"] as const) {
            const { owed } = render(totals(), status);
            expect(owed()).toBeNull();
            TestBed.resetTestingModule();
        }
    });

    it("campos ausentes (backend anterior) no rompen ni muestran nada", () => {
        const old = { ...totals() } as Partial<ReturnType<typeof totals>>;
        delete old.owedToMeInCents;
        delete old.ownShareInCents;
        const { owed } = render(old as ReturnType<typeof totals>);
        expect(owed()).toBeNull();
    });

    it("al cambiar de ciclo cambian las cifras", () => {
        const { fixture, el } = render(OWED);
        fixture.componentRef.setInput("totals", totals({ ...OWED, owedToMeInCents: 70_000, ownShareInCents: 100_000 }));
        fixture.detectChanges();
        expect(query(el, "[data-testid='total-owed']").textContent.trim()).toBe("$700.00");
        expect(spacedText(query(el, "[data-testid='own-share-cycle']"))).toContain("$1,000.00");
    });
});

describe("CycleProjectedComponent: te deben en la fila", () => {
    function render(items = [installmentItem({ owedToMeInCents: 12_500 }), recurringItem()]) {
        provide();
        const fixture = TestBed.createComponent(CycleProjectedComponent);
        fixture.componentRef.setInput("items", items);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        return { rows: () => [...el.querySelectorAll("li")] };
    }

    it("la mensualidad con por cobrar lo muestra con texto e icono; el pago recurrente con 0 no", () => {
        const { rows } = render();
        const badge = rows()[0].querySelector("[data-testid='row-owed']");
        expect(spacedText(badge ?? document.createElement("div"))).toContain("Te deben $125.00");
        expect(badge?.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("group");
        expect(rows()[1].querySelector("[data-testid='row-owed']")).toBeNull();
    });
});
