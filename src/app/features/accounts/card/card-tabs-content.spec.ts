import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { ConfirmDialogService, NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { creditAccount, creditSummary, ID } from "../account-fixtures";
import { cycleView, movement, NOMINA_ID, payment, paymentPage } from "../cutoffs/cutoff-fixtures";
import type { CycleParams } from "../cutoffs/cutoff-params";
import { advancedPurchase, page, purchase } from "../installments/installment-fixtures";
import { CardCycleTabComponent } from "./card-cycle-tab.component";
import { CardInstallmentsTabComponent } from "./card-installments-tab.component";
import { CardPaymentsTabComponent } from "./card-payments-tab.component";

const API = "/api/v1";
const PARAMS: CycleParams = { view: "ciclo", cutOff: "", page: 1, status: "activas" };

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

function providers() {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: ConfirmDialogService, useValue: { confirm: vi.fn().mockResolvedValue(true) } },
            { provide: NOW, useValue: () => new Date("2026-12-14T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    return TestBed.inject(HttpTestingController);
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("CardCycleTabComponent", () => {
    function mount(inputs: Record<string, unknown> = {}) {
        const http = providers();
        const fixture = TestBed.createComponent(CardCycleTabComponent);
        const emitted: CycleParams[] = [];
        fixture.componentInstance.paramsChange.subscribe((next) => emitted.push(next));
        fixture.componentRef.setInput("accountId", ID);
        fixture.componentRef.setInput("cutOffDay", 15);
        fixture.componentRef.setInput("canWrite", true);
        fixture.componentRef.setInput("params", PARAMS);
        for (const [key, value] of Object.entries(inputs)) {
            fixture.componentRef.setInput(key, value);
        }
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        return { fixture, http, emitted, el: fixture.nativeElement as HTMLElement };
    }

    it("pide el ciclo con 20 por página y muestra el esqueleto hasta que llega", () => {
        const { http, el } = mount();
        const req = http.expectOne((r) => r.url === `${API}/cuentas/${ID}/ciclos`);
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.get("page")).toBe("1");
        expect(el.querySelector("zx-card-cycle-skeleton")).not.toBeNull();
        expect(el.querySelector(".zx-skeleton-block")).not.toBeNull();
    });

    it("con el ciclo cargado muestra el resumen y las filas de movimientos", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/cuentas/${ID}/ciclos`).flush(
            cycleView({ data: [movement({ description: "Súper" })] }),
        );
        await settle(fixture);
        expect(el.querySelector("zx-card-cycle-skeleton")).toBeNull();
        expect(query(el, "[data-testid='total-cycle']").textContent).toContain("$1,700.00");
        expect(el.textContent).toContain("Movimientos del ciclo");
        expect(el.textContent).toContain("Súper");
    });

    it("la lista «Por cargar en este ciclo» sigue bajo el resumen y antes de los movimientos", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/cuentas/${ID}/ciclos`).flush(cycleView());
        await settle(fixture);
        const order = [
            ...el.querySelectorAll("zx-card-cycle-summary, zx-card-cycle-projected, zx-card-cycle-movements"),
        ].map((node) => node.tagName.toLowerCase());
        expect(order).toEqual(["zx-card-cycle-summary", "zx-card-cycle-projected", "zx-card-cycle-movements"]);
        expect(el.querySelector("zx-card-cycle-projected")?.textContent).toContain("Por cargar en este ciclo");
        expect(el.querySelector("zx-card-cycle-projected")?.textContent).toContain(
            "Las mensualidades se cargan al inicio de cada ciclo y cuentan en él.",
        );
    });

    it("la insignia del ciclo mide lo que su contenido y no se estira entre los botones", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/cuentas/${ID}/ciclos`).flush(cycleView());
        await settle(fixture);
        const badge = query(el, "[data-testid='cycle-status']");
        expect(badge.classList.contains("w-fit")).toBe(true);
        expect(badge.classList.contains("justify-self-start")).toBe(true);
    });

    it("el paginador de 20 en 20 aparece con varias páginas y emite la página elegida", async () => {
        const { http, fixture, el, emitted } = mount();
        http.expectOne((r) => r.url === `${API}/cuentas/${ID}/ciclos`).flush(
            cycleView({ page: 1, totalPages: 3, total: 50 }),
        );
        await settle(fixture);
        expect(query(el, "[data-testid='movements-footer']")).toBeTruthy();
        el.querySelector<HTMLElement>("zx-movements-pager [data-testid='pager-next']")?.click();
        expect(emitted).toEqual([{ ...PARAMS, page: 2 }]);
    });

    it("sin día de corte explica y ofrece «Configurar corte» a quien puede escribir", () => {
        const { http, el } = mount({ cutOffDay: null });
        http.expectNone((r) => r.url === `${API}/cuentas/${ID}/ciclos`);
        expect(el.textContent).toContain("Esta tarjeta no tiene día de corte");
        expect(spacedText(query(el, "a"))).toBe("Configurar corte");
    });

    it("un 400 sobre la fecha del corte ofrece volver al ciclo actual", async () => {
        const { http, fixture, el, emitted } = mount({ params: { ...PARAMS, cutOff: "2020-01-15" } });
        http.expectOne((r) => r.url === `${API}/cuentas/${ID}/ciclos`).flush(
            { error: { code: "invalid_request", message: "x", details: [{ field: "cutOffDate", message: "x" }] } },
            { status: 400, statusText: "Bad Request" },
        );
        await settle(fixture);
        const button = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Ir al ciclo actual"));
        expect(button).toBeDefined();
        button?.click();
        expect(emitted).toEqual([{ ...PARAMS, cutOff: "", page: 1 }]);
    });

    it("un 500 muestra el error con «Reintentar» que vuelve a pedir el ciclo", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/cuentas/${ID}/ciclos`).flush(
            { error: { code: "INTERNAL_ERROR", message: "x" } },
            { status: 500, statusText: "Error" },
        );
        await settle(fixture);
        const retry = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Reintentar"));
        expect(retry).toBeDefined();
        retry?.click();
        await settle(fixture);
        http.expectOne((r) => r.url === `${API}/cuentas/${ID}/ciclos`);
    });
});

describe("CardPaymentsTabComponent", () => {
    function mount(canWrite = true, hasDebt = true) {
        const http = providers();
        const fixture = TestBed.createComponent(CardPaymentsTabComponent);
        fixture.componentRef.setInput("accountId", ID);
        fixture.componentRef.setInput("canWrite", canWrite);
        fixture.componentRef.setInput("hasDebt", hasDebt);
        fixture.componentRef.setInput("params", { ...PARAMS, view: "pagos" });
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        return { fixture, http, el: fixture.nativeElement as HTMLElement };
    }

    async function load(env: ReturnType<typeof mount>, data: ReturnType<typeof paymentPage>) {
        env.http.expectOne((r) => r.url === `${API}/cuentas/${ID}/pagos`).flush(data);
        await settle(env.fixture);
        env.http
            .expectOne(`${API}/accounts`)
            .flush([creditAccount({ id: ID }), { ...creditAccount({ id: NOMINA_ID, name: "Nómina", type: "DEBIT" }) }]);
        await settle(env.fixture);
    }

    it("muestra el esqueleto mientras carga", () => {
        const env = mount();
        expect(env.el.querySelector("zx-card-list-skeleton")).not.toBeNull();
        env.http.expectOne((r) => r.url === `${API}/cuentas/${ID}/pagos`);
        env.http.expectOne(`${API}/accounts`);
    });

    it("lista los abonos con título, origen, importe positivo y el conteo", async () => {
        const env = mount();
        await load(env, paymentPage([payment({ description: "Pago de diciembre" })]));
        expect(env.el.textContent).toContain("Historial de pagos");
        expect(env.el.textContent).toContain("Pago de diciembre");
        expect(env.el.textContent).toContain("Transferencia desde Nómina");
        expect(env.el.textContent).toContain("+$500.00");
        expect(query(env.el, "[data-testid='payments-count']").textContent).toContain("1");
    });

    it("sin descripción el título usa «Pago desde {origen}»", async () => {
        const env = mount();
        await load(env, paymentPage([payment({ description: "" })]));
        expect(env.el.textContent).toContain("Pago desde Nómina");
    });

    it("sin pagos muestra el estado vacío", async () => {
        const env = mount();
        await load(env, paymentPage([]));
        expect(env.el.textContent).toContain("Todavía no hay pagos en esta tarjeta");
    });

    it("«Pagar tarjeta» solo con permiso y deuda cargada", async () => {
        const writer = mount();
        await load(writer, paymentPage([payment()]));
        expect(writer.el.querySelector("[data-testid='pay-card']")?.getAttribute("href")).toContain(
            `(modal:tarjeta/${ID}/pagar)`,
        );
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const reader = mount(false);
        await load(reader, paymentPage([payment()]));
        expect(reader.el.querySelector("[data-testid='pay-card']")).toBeNull();
    });
});

describe("CardInstallmentsTabComponent", () => {
    const SUMMARY = creditSummary({
        accountId: ID,
        name: "Tarjeta Oro",
        pendingInstallments: [],
        installmentDebtInCents: 300_000,
        nextInstallmentsTotalInCents: 50_000,
    });

    function mount(status: CycleParams["status"] = "activas", canWrite = true) {
        const http = providers();
        const fixture = TestBed.createComponent(CardInstallmentsTabComponent);
        const emitted: CycleParams[] = [];
        const changed: true[] = [];
        fixture.componentInstance.paramsChange.subscribe((next) => emitted.push(next));
        fixture.componentInstance.changed.subscribe(() => changed.push(true));
        fixture.componentRef.setInput("summary", SUMMARY);
        fixture.componentRef.setInput("canWrite", canWrite);
        fixture.componentRef.setInput("params", { ...PARAMS, view: "plazos", status });
        document.body.append(fixture.nativeElement as HTMLElement);
        fixture.detectChanges();
        return { fixture, http, emitted, changed, el: fixture.nativeElement as HTMLElement };
    }

    it("pide solo las compras de esta cuenta y activas, 20 por página", () => {
        const { http } = mount();
        const req = http.expectOne((r) => r.url === `${API}/compras-plazos`);
        expect(req.request.params.get("cuenta")).toBe(ID);
        expect(req.request.params.get("activa")).toBe("true");
        expect(req.request.params.get("limit")).toBe("20");
    });

    it("con «Todas» no filtra por activa", () => {
        const { http } = mount("todas");
        const req = http.expectOne((r) => r.url === `${API}/compras-plazos`);
        expect(req.request.params.has("activa")).toBe(false);
    });

    it("lista las compras con su detalle y encabezado con el nombre de la tarjeta", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(
            page([purchase({ description: "Refrigerador" }), advancedPurchase({ id: "p2", description: "Laptop" })]),
        );
        await settle(fixture);
        expect(el.querySelector("#installments-title")?.textContent).toContain("Compras a plazos de Tarjeta Oro");
        expect(el.textContent).toContain("Refrigerador");
        expect(el.textContent).toContain("Laptop");
        expect(el.querySelectorAll("zx-card-installment-item")).toHaveLength(2);
        expect(query(el, "[data-testid='purchase-detail']").getAttribute("href")).toBe(`/tarjetas/${purchase().id}`);
    });

    it("la variante móvil muestra «1 / 6», «Restan» y «/ mes»", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(page([purchase()]));
        await settle(fixture);
        expect(el.textContent).toContain("0 / 6");
        expect(el.textContent).toContain("Restan $3,000.00");
        expect(el.textContent).toContain("$500.00 / mes");
        expect(el.textContent).toContain("Ver detalle de compra");
    });

    it("cambiar el chip de estado emite el nuevo filtro desde la página 1", async () => {
        const { http, fixture, el, emitted } = mount();
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(page([purchase()]));
        await settle(fixture);
        query(el, "[data-testid='filter-terminadas']").click();
        expect(emitted).toEqual([{ ...PARAMS, view: "plazos", status: "terminadas", page: 1 }]);
    });

    it("sin compras activas muestra el vacío y «Nueva compra a plazos» a quien puede escribir", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(page([]));
        await settle(fixture);
        expect(el.querySelector("zx-empty-state")).not.toBeNull();
        expect(el.querySelector("zx-empty-state a")?.textContent).toContain("Nueva compra a plazos");
    });

    it("la variante móvil ofrece «Nueva compra a plazos» y las acciones de la compra", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(page([purchase()]));
        await settle(fixture);
        expect(query(el, "[data-testid='new-purchase-compact']").textContent).toContain("Nueva compra a plazos");
        const mobile = query(el, "section.md\\:hidden");
        expect(mobile.querySelector("zx-installment-actions")).not.toBeNull();
    });

    it("«Nueva compra a plazos» abre el modal de la tarjeta sobre la pestaña, con las dos variantes y el vacío", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(page([]));
        await settle(fixture);
        const expected = `/(modal:tarjeta/${ID}/nueva-compra)`;
        for (const selector of [
            "[data-testid='new-purchase']",
            "[data-testid='new-purchase-compact']",
            "zx-empty-state a",
        ]) {
            expect(query(el, selector).getAttribute("href")).toBe(expected);
        }
    });

    it("al cambiar el contador de recarga del detalle vuelve a pedir la lista", async () => {
        const { http, fixture, el } = mount();
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(page([]));
        await settle(fixture);
        fixture.componentRef.setInput("reloadToken", 1);
        await settle(fixture);
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(page([purchase({ id: "p-9" })]));
        await settle(fixture);
        expect(el.querySelectorAll("zx-card-installment-item")).toHaveLength(1);
    });

    it("un lector no ve «Nueva compra a plazos»", async () => {
        const { http, fixture, el } = mount("activas", false);
        http.expectOne((r) => r.url === `${API}/compras-plazos`).flush(page([]));
        await settle(fixture);
        expect(el.querySelector("[data-testid='new-purchase']")).toBeNull();
        expect(el.querySelector("[data-testid='new-purchase-compact']")).toBeNull();
    });
});
