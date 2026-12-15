import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { creditAccount } from "../account-fixtures";
import { confirmedOccurrence, occurrence, occurrencePage, payment, paymentPage, VISA_ID } from "./recurring-fixtures";
import type { StatusFilter } from "./recurring-model";
import { RecurringCalendarComponent } from "./recurring-calendar.component";
import { API, failure, MX, settle, TODAY_NOW } from "./recurring-testing";

@Component({
    imports: [RecurringCalendarComponent],
    template: `<zx-recurring-calendar
        [active]="active()"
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
    readonly active = signal(true);
    readonly month = signal("");
    readonly status = signal<StatusFilter>("todos");
    readonly page = signal(1);
    readonly accounts = new Map([[VISA_ID, creditAccount({ id: VISA_ID, name: "Visa" })]]);
    readonly months: string[] = [];
    readonly statuses: StatusFilter[] = [];
    readonly pages: number[] = [];
}

function setup(configure: (host: HostComponent) => void = () => undefined) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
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
    };
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("RecurringCalendarComponent", () => {
    it("inactivo no pide nada y al activarse pide el mes actual y los pagos con límite 100", async () => {
        const v = setup((host) => {
            host.active.set(false);
        });
        await settle(v.fixture);
        v.http.expectNone((r) => r.url.startsWith(`${API}/pagos-recurrentes`));
        v.host.active.set(true);
        await settle(v.fixture);
        const req = v.occurrencesReq("2026-12-01");
        expect(req.request.params.get("to")).toBe("2027-01-01");
        expect(req.request.params.get("limit")).toBe("20");
        req.flush(occurrencePage([]));
        v.paymentsReq().flush(paymentPage([]));
    });

    it("muestra el esqueleto, luego el título del mes y el conteo", async () => {
        const v = setup();
        await settle(v.fixture);
        expect(v.el.querySelector("zx-skeleton")).not.toBeNull();
        v.occurrencesReq().flush(
            occurrencePage([occurrence({ date: "2026-12-20" }), confirmedOccurrence({ date: "2026-12-12" })]),
        );
        v.paymentsReq().flush(paymentPage([payment()]));
        await settle(v.fixture);
        expect(v.el.querySelector("zx-skeleton")).toBeNull();
        expect(query(v.el, "[data-testid='month-title']").textContent.trim()).toBe("diciembre de 2026");
        expect(spacedText(v.el)).toContain("2 pagos en el mes");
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
        expect(query(v.el, "[data-testid='month-limit']").textContent.trim()).toBe(
            "Solo se puede consultar hasta 12 meses adelante.",
        );
    });

    it("sin ocurrencias muestra el vacío del mes", async () => {
        const v = setup();
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([]));
        v.paymentsReq().flush(paymentPage([]));
        await settle(v.fixture);
        expect(spacedText(query(v.el, "zx-empty-state"))).toContain("No hay pagos este mes");
    });

    it("el filtro de estado actúa sobre la página y dice «Mostrando X de Y»", async () => {
        const v = setup((host) => {
            host.status.set("confirmados");
        });
        await settle(v.fixture);
        v.occurrencesReq().flush(occurrencePage([occurrence({ date: "2026-12-20" }), confirmedOccurrence()]));
        v.paymentsReq().flush(paymentPage([payment()]));
        await settle(v.fixture);
        expect(v.el.querySelectorAll("[data-testid='occurrence-row']")).toHaveLength(1);
        expect(spacedText(v.el)).toContain("Mostrando 1 de 2");
        const chip = [...v.el.querySelectorAll<HTMLButtonElement>("zx-chip-group button")].find(
            (b) => b.textContent.trim() === "Por confirmar",
        );
        chip?.click();
        expect(v.host.statuses).toEqual(["pendientes"]);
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
        expect(v.el.querySelector("zx-pagination")).not.toBeNull();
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
});
