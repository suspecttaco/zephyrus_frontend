import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { BreakpointObserver } from "@angular/cdk/layout";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { of } from "rxjs";
import { ModalOutcome, NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { creditAccount } from "../account-fixtures";
import { confirmedOccurrence, occurrence, occurrencePage, payment, paymentPage, VISA_ID } from "./recurring-fixtures";
import type { StatusFilter } from "./recurring-model";
import { RecurringCalendarComponent } from "./recurring-calendar.component";
import { API, failure, MX, settle, TODAY_NOW } from "./recurring-testing";

@Component({
    imports: [RecurringCalendarComponent],
    template: `<zx-recurring-calendar
        [monthParam]="month()"
        [status]="status()"
        [page]="page()"
        [accounts]="accounts"
        [canWrite]="true"
        (monthChange)="months.push($event)"
        (statusChange)="statuses.push($event)"
        (pageChange)="pages.push($event)"
    />`,
})
class HostComponent {
    readonly month = signal("");
    readonly status = signal<StatusFilter>("todos");
    readonly page = signal(1);
    readonly accounts = new Map([[VISA_ID, creditAccount({ id: VISA_ID, name: "Visa" })]]);
    readonly months: string[] = [];
    readonly statuses: StatusFilter[] = [];
    readonly pages: number[] = [];
}

function setup(configure: (host: HostComponent) => void = () => undefined, phone = false) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            { provide: BreakpointObserver, useValue: { observe: () => of({ matches: phone, breakpoints: {} }) } },
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    configure(fixture.componentInstance);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        host: fixture.componentInstance,
        http,
        el,
        occurrencesReq: (from?: string) =>
            http.expectOne(
                (r) =>
                    r.url === `${API}/pagos-recurrentes/ocurrencias` &&
                    (from === undefined || r.params.get("from") === from),
            ),
        paymentsReq: () =>
            http.expectOne((r) => r.url === `${API}/pagos-recurrentes` && r.params.get("limit") === "100"),
        nav: (label: string) => query(el, `button[aria-label='${label}']`) as HTMLButtonElement,
        status: (name: string) =>
            [...el.querySelectorAll<HTMLButtonElement>("[data-testid^='status-']")].find(
                (b) => b.textContent.trim() === name,
            ),
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("RecurringCalendarComponent", () => {
    it("al montarse pide el mes actual con límite 20 y los pagos con límite 100", async () => {
        const v = setup();
        await settle(v.fixture);
        const req = v.occurrencesReq("2026-12-01");
        expect(req.request.params.get("to")).toBe("2027-01-01");
        expect(req.request.params.get("limit")).toBe("20");
        req.flush(occurrencePage([]));
        v.paymentsReq().flush(paymentPage([]));
    });

    it.each(["recurring-saved", "recurring-confirmed", "recurring-removed", "movement-removed"] as const)(
        "%s vuelve a pedir las ocurrencias del mes y los pagos",
        async (type) => {
            const v = setup();
            await settle(v.fixture);
            v.occurrencesReq().flush(occurrencePage([occurrence({ date: "2026-12-20" })]));
            v.paymentsReq().flush(paymentPage([payment()]));
            await settle(v.fixture);
            TestBed.inject(ModalOutcome).emit({ type, id: "p1" });
            await settle(v.fixture);
            v.occurrencesReq("2026-12-01").flush(
                occurrencePage([occurrence({ date: "2026-12-20" }), confirmedOccurrence({ date: "2026-12-12" })]),
            );
            v.paymentsReq().flush(paymentPage([payment()]));
            await settle(v.fixture);
            expect(v.el.querySelectorAll("[data-testid='occurrence-row']")).toHaveLength(2);
        },
    );

    it("muestra el esqueleto, luego el título del mes y el conteo", async () => {
        const v = setup();
        await settle(v.fixture);
        expect(v.el.querySelector("zx-recurring-skeleton")).not.toBeNull();
        v.occurrencesReq().flush(
            occurrencePage([occurrence({ date: "2026-12-20" }), confirmedOccurrence({ date: "2026-12-12" })]),
        );
        v.paymentsReq().flush(paymentPage([payment()]));
        await settle(v.fixture);
        expect(v.el.querySelector("zx-recurring-skeleton")).toBeNull();
        expect(query(v.el, "[data-testid='month-title']").textContent.trim()).toBe("diciembre de 2026");
        expect(query(v.el, "[data-testid='month-count']").textContent.trim()).toBe("2 pagos en el mes");
        expect(v.el.querySelectorAll("[data-testid='occurrence-row']")).toHaveLength(2);
    });

    it("el mes del parámetro viaja como [primer día, primer día del siguiente)", async () => {
        const v = setup((host) => {
            host.month.set("2027-02");
        });
        await settle(v.fixture);
        const req = v.occurrencesReq("2027-02-01");
        expect(req.request.params.get("to")).toBe("2027-03-01");
        req.flush(occurrencePage([]));
        v.paymentsReq().flush(paymentPage([]));
        await settle(v.fixture);
        expect(query(v.el, "[data-testid='month-title']").textContent.trim()).toBe("febrero de 2027");
    });

    it("las flechas y «Este mes» emiten el mes; el actual se emite vacío", async () => {
        const v = setup((host) => {
            host.month.set("2026-11");
        });
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([]));
        v.paymentsReq().flush(paymentPage([]));
        await settle(v.fixture);
        v.nav("Mes anterior").click();
        v.nav("Mes siguiente").click();
        [...v.el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Este mes")?.click();
        expect(v.host.months).toEqual(["2026-10", "", ""]);
    });

    it("en el límite de 12 meses la flecha queda con aria-disabled y no emite", async () => {
        const v = setup((host) => {
            host.month.set("2027-12");
        });
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([]));
        v.paymentsReq().flush(paymentPage([]));
        await settle(v.fixture);
        expect(v.nav("Mes siguiente").getAttribute("aria-disabled")).toBe("true");
        v.nav("Mes siguiente").click();
        expect(v.host.months).toEqual([]);
        expect(v.el.querySelector("[data-testid='month-limit']")).toBeNull();
    });

    it("sin ocurrencias muestra el vacío del mes", async () => {
        const v = setup();
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([]));
        v.paymentsReq().flush(paymentPage([]));
        await settle(v.fixture);
        expect(spacedText(query(v.el, "zx-empty-state"))).toContain("No hay pagos este mes");
    });

    it("el filtro de estado actúa sobre la página y el conteo sigue siendo el del mes", async () => {
        const v = setup((host) => {
            host.status.set("confirmados");
        });
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([occurrence({ date: "2026-12-20" }), confirmedOccurrence()]));
        v.paymentsReq().flush(paymentPage([payment()]));
        await settle(v.fixture);
        expect(v.el.querySelectorAll("[data-testid='occurrence-row']")).toHaveLength(1);
        expect(spacedText(v.el)).toContain("2 pagos en el mes");
        expect(v.status("Confirmados")?.getAttribute("aria-pressed")).toBe("true");
        v.status("Por confirmar")?.click();
        expect(v.host.statuses).toEqual(["pendientes"]);
    });

    it("la cabecera del mes calca el diseño: flechas de 44 px, título headline-md, «Este mes» y chips de 44 px", async () => {
        const v = setup();
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([occurrence({ date: "2026-12-20" })]));
        v.paymentsReq().flush(paymentPage([payment()]));
        await settle(v.fixture);
        for (const label of ["Mes anterior", "Mes siguiente"]) {
            for (const name of ["h-11", "w-11", "rounded-md", "border"]) {
                expect(v.nav(label).classList.contains(name), `${label} ${name}`).toBe(true);
            }
        }
        const title = query(v.el, "[data-testid='month-title']");
        expect(title.tagName).toBe("H2");
        expect(title.classList.contains("text-headline-md")).toBe(true);
        const names = [...v.el.querySelectorAll("[data-testid^='status-']")].map((b) => b.textContent.trim());
        expect(names).toEqual(["Todos", "Por confirmar", "Confirmados"]);
        expect(v.status("Todos")?.className).toContain("bg-primary");
        expect(v.status("Todos")?.classList.contains("min-h-11")).toBe(true);
    });

    it("agrupa por día con «Hoy · …» en el día actual y el nombre enlaza al detalle", async () => {
        const v = setup();
        await settle(v.fixture);
        v.occurrencesReq().flush(
            occurrencePage([occurrence({ date: "2026-12-14" }), occurrence({ date: "2026-12-20" })]),
        );
        v.paymentsReq().flush(paymentPage([payment({ nextDueDate: "2026-12-14" })]));
        await settle(v.fixture);
        const headings = [...v.el.querySelectorAll("[data-testid='day-heading']")].map((h) => spacedText(h));
        expect(headings).toEqual(["Hoy · Lunes, 14 de diciembre", "Domingo, 20 de diciembre"]);
        const row = query(v.el, "[data-testid='occurrence-row']");
        expect(query(row, "a").getAttribute("href")).toBe("/pagos-recurrentes/7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01");
        expect(spacedText(row)).toContain("Visa · Servicios");
        expect(spacedText(row)).toContain("Por confirmar");
        expect(spacedText(row)).toContain("Hoy");
    });

    it("si el filtro deja la página vacía lo dice sin vaciar la lista de otras páginas", async () => {
        const v = setup((host) => {
            host.status.set("confirmados");
        });
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([occurrence({ date: "2026-12-20" })], { totalPages: 2, total: 21 }));
        v.paymentsReq().flush(paymentPage([payment()]));
        await settle(v.fixture);
        expect(spacedText(v.el)).toContain("Ningún pago de esta página tiene ese estado.");
        expect(v.el.querySelector("zx-movements-pager")).not.toBeNull();
    });

    it("un error 500 muestra el estado de error y «Reintentar» vuelve a pedir", async () => {
        const v = setup();
        await settle(v.fixture);
        const err = failure(500, "unexpected_error");
        v.occurrencesReq().flush(err.body, err.init);
        v.paymentsReq().flush(paymentPage([]));
        await settle(v.fixture);
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
        [...v.el.querySelectorAll("zx-error-state button")]
            .find((b) => b.textContent.includes("Reintentar"))
            ?.dispatchEvent(new Event("click"));
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([occurrence({ date: "2026-12-20" })]));
        v.paymentsReq().flush(paymentPage([payment()]));
        await settle(v.fixture);
        expect(v.el.querySelectorAll("[data-testid='occurrence-row']")).toHaveLength(1);
    });

    it("una página mayor que totalPages pide corregirla", async () => {
        const v = setup((host) => {
            host.page.set(5);
        });
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([], { page: 5, totalPages: 2 }));
        v.paymentsReq().flush(paymentPage([]));
        await settle(v.fixture);
        expect(v.host.pages).toEqual([2]);
    });

    it("en móvil pide un solo bloque de hasta 100 ocurrencias y no pide los pagos", async () => {
        const v = setup(undefined, true);
        await settle(v.fixture);
        const req = v.occurrencesReq("2026-12-01");
        expect(req.request.params.get("limit")).toBe("100");
        req.flush(occurrencePage([]));
        v.http.expectNone((r) => r.url === `${API}/pagos-recurrentes`);
    });

    it("en móvil pinta «Diciembre 2026», el total y filas enlazadas sin navegación de mes ni chips", async () => {
        const v = setup((host) => {
            host.month.set("2027-02");
        }, true);
        await settle(v.fixture);
        v.occurrencesReq("2026-12-01").flush(
            occurrencePage([
                occurrence({ date: "2026-12-14", amountInCents: 59_900 }),
                occurrence({ date: "2026-12-20", amountInCents: 850_000, name: "Renta" }),
            ]),
        );
        await settle(v.fixture);
        const block = query(v.el, "[data-testid='month-block']");
        expect(block.querySelector("h2")?.textContent.trim()).toBe("Diciembre 2026");
        expect(query(block, "[data-testid='month-total']").textContent.trim()).toBe("Total: $9,099.00");
        const rows = [...block.querySelectorAll("[data-testid='occurrence-row'] a")];
        expect(rows.map((row) => spacedText(row))).toEqual([
            "14 dic · Hoy Internet · Visa $599.00",
            "20 dic · En 6 días Renta · Visa $8,500.00",
        ]);
        expect(rows[0].getAttribute("href")).toBe("/pagos-recurrentes/7b0f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01");
        expect(rows[0].className).toContain("bg-secondary-container/40");
        expect(rows[1].className).toContain("bg-surface-container-low");
        expect(v.el.querySelector("button[aria-label='Mes anterior']")).toBeNull();
        expect(v.el.querySelector("[data-testid^='status-']")).toBeNull();
    });
});
