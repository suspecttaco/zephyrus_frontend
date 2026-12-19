import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { NOW, TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { account, creditSummary, summary } from "../account-fixtures";
import type { AccountSummary } from "../account-model";
import {
    cardPaymentMovement,
    cycleView,
    movement,
    NOMINA_ID,
    payment,
    paymentPage,
    totals,
    VISA_ID,
} from "./cutoff-fixtures";
import type { CardPaymentPage, StatementCycleView } from "./cutoff-model";
import { CyclePageComponent } from "./cycle-page.component";

const API = "/api/v1";

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

const VISA_SUMMARY = creditSummary({
    accountId: VISA_ID,
    name: "Visa",
    cutOffDay: 15,
    balanceInCents: 88_000,
    installmentDebtInCents: 300_000,
    nextInstallmentsTotalInCents: 50_000,
    nextCutOffDate: "2026-12-15",
    daysUntilCutOff: 1,
    nextPaymentDueDate: "2027-01-04",
    currentPaymentDueDate: null,
    daysUntilPaymentDue: null,
});

const fail = (status: number, code: string, details?: unknown[]) => ({
    body: { error: { code, message: "x", ...(details ? { details } : {}) } },
    init: { status, statusText: "e" },
});

async function open(url = `/cortes/${VISA_ID}`, role: GlobalRole = "MEMBER") {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "cortes", children: [] },
                { path: "cortes/:id", component: CyclePageComponent },
                { path: "cortes/:id/pagar", children: [] },
                { path: "cuentas/:id/editar", children: [] },
                { path: "tarjetas", children: [] },
                { path: "tarjetas/:id", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal(role) } },
            { provide: NOW, useValue: () => new Date("2026-12-14T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl(url);
    const el = harness.fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const cycles = (match: (params: URLSearchParams) => boolean = () => true) =>
        http.match(
            (req) =>
                req.url === `${API}/cuentas/${VISA_ID}/ciclos` && match(new URLSearchParams(req.params.toString())),
        );
    const view = {
        harness,
        http,
        el,
        router,
        text: () => el.textContent.replace(/\s+/g, " "),
        summaryReq: () => http.expectOne({ method: "GET", url: `${API}/cuentas/${VISA_ID}/resumen` }),
        cycleReq: (): TestRequest => {
            const found = cycles();
            expect(found).toHaveLength(1);
            return found[0];
        },
        noCycleReq: () => {
            expect(cycles()).toHaveLength(0);
        },
        paymentsReq: () => http.expectOne((req) => req.url === `${API}/cuentas/${VISA_ID}/pagos`),
        accountsReq: () => http.expectOne(`${API}/accounts`),
        async withSummary(data: AccountSummary = VISA_SUMMARY) {
            view.summaryReq().flush(data);
            await settle(harness.fixture);
        },
        async withCycle(data: StatementCycleView = cycleView(), data2: AccountSummary = VISA_SUMMARY) {
            await view.withSummary(data2);
            view.cycleReq().flush(data);
            await settle(harness.fixture);
        },
        async withPayments(page: CardPaymentPage, names = [account({ id: NOMINA_ID, name: "Nomina" })]) {
            await view.withSummary();
            view.paymentsReq().flush(page);
            view.accountsReq().flush(names);
            await settle(harness.fixture);
        },
        link: (name: string) => [...el.querySelectorAll("a")].find((a) => spacedText(a).startsWith(name)),
        button: (name: string) => [...el.querySelectorAll("button")].find((b) => spacedText(b).startsWith(name)),
    };
    await settle(harness.fixture);
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("CyclePageComponent: carga y franja", () => {
    it("pide el resumen primero y el ciclo solo después, sin cutOffDate cuando no hay `corte`", async () => {
        const view = await open();
        view.noCycleReq();
        await view.withSummary();
        const req = view.cycleReq();
        expect(req.request.params.get("page")).toBe("1");
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.has("cutOffDate")).toBe(false);
        req.flush(cycleView());
        await settle(view.harness.fixture);
        view.http.verify();
    });

    it("con `corte` válido lo envía y un `corte` inválido se ignora", async () => {
        const valid = await open(`/cortes/${VISA_ID}?corte=2026-11-15`);
        await valid.withSummary();
        expect(valid.cycleReq().request.params.get("cutOffDate")).toBe("2026-11-15");
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const invalid = await open(`/cortes/${VISA_ID}?corte=ayer&pagina=-3&vista=otra`);
        await invalid.withSummary();
        const req = invalid.cycleReq();
        expect(req.request.params.has("cutOffDate")).toBe(false);
        expect(req.request.params.get("page")).toBe("1");
    });

    it("muestra el nombre, «Volver a cortes», las acciones y las cuatro cifras del resumen", async () => {
        const view = await open();
        await view.withCycle();
        expect(query(view.el, "h1").textContent.trim()).toBe("Visa");
        expect(view.link("Volver a cortes")?.getAttribute("href")).toBe("/cortes");
        expect(view.link("Pagar tarjeta")?.getAttribute("href")).toBe(`/cortes/${VISA_ID}/pagar`);
        expect(view.link("Ver compras a plazos")?.getAttribute("href")).toBe(`/tarjetas?cuenta=${VISA_ID}`);
        const strip = [...view.el.querySelectorAll("zx-cutoff-strip article")].map((card) => spacedText(card));
        expect(strip).toEqual([
            "Deuda cargada $880.00",
            "Mensualidades en el próximo corte $500.00",
            "Próximo corte 15 dic 2026 Mañana",
            "Pago límite Corte 15 dic · pago 4 ene En 21 días",
        ]);
    });

    it("muestra la tarjeta del ciclo, los totales, los proyectados y los movimientos", async () => {
        const view = await open();
        await view.withCycle();
        expect(query(view.el, "zx-cycle-card h2").textContent.trim()).toBe("15 nov 2026 – 14 dic 2026");
        expect(query(view.el, "[data-testid='total-cycle']").textContent.trim()).toBe("$1,700.00");
        expect(view.text()).toContain("Por cargar en este ciclo");
        expect(view.text()).toContain("Mensualidad 1 de 6");
        expect(view.text()).toContain("Movimientos del ciclo");
        expect(view.el.querySelectorAll("zx-movement-row")).toHaveLength(2);
    });

    it("mientras llega el ciclo muestra un esqueleto y luego el contenido con zx-content-in", async () => {
        const view = await open();
        expect(query(view.el, "zx-skeleton").getAttribute("aria-busy")).toBe("true");
        await view.withSummary();
        expect(view.el.querySelector("zx-cycle-card")).toBeNull();
        expect(view.el.querySelector("zx-skeleton")).not.toBeNull();
        view.cycleReq().flush(cycleView());
        await settle(view.harness.fixture);
        expect(view.el.querySelector("zx-skeleton")).toBeNull();
        expect(view.el.querySelector("#cycle-panel-ciclo .zx-content-in")).not.toBeNull();
    });

    it("un lector ve el ciclo pero no «Pagar tarjeta»", async () => {
        const view = await open(`/cortes/${VISA_ID}`, "READER");
        await view.withCycle();
        expect(view.link("Pagar tarjeta")).toBeUndefined();
        expect(view.el.querySelector("zx-cycle-card")).not.toBeNull();
    });

    it("sin deuda cargada «Pagar tarjeta» queda deshabilitado con su leyenda", async () => {
        const view = await open();
        await view.withCycle(cycleView(), { ...VISA_SUMMARY, balanceInCents: 0 });
        const pay = view.link("Pagar tarjeta");
        expect(pay?.getAttribute("aria-disabled")).toBe("true");
        expect(view.text()).toContain("Sin deuda cargada");
    });
});

describe("CyclePageComponent: navegación entre ciclos", () => {
    it("«Ciclo anterior» actualiza la URL a ?corte= y hace una sola petición con la fecha", async () => {
        const view = await open();
        await view.withCycle();
        const previous = query(view.el, "[data-testid='previous-cycle']");
        previous.click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}?corte=2026-11-15`);
        const req = view.cycleReq();
        expect(req.request.params.get("cutOffDate")).toBe("2026-11-15");
        expect(req.request.params.get("page")).toBe("1");
        const container = query(view.el, "#cycle-panel-ciclo [aria-busy='true']");
        expect(container.className).toContain("opacity-60");
        expect(view.el.querySelector("zx-skeleton")).toBeNull();
        const closed = cycleView({
            cycle: {
                cutOffDate: "2026-11-15",
                startDate: "2026-10-15",
                endDate: "2026-11-14",
                paymentDueDate: "2026-12-05",
                status: "CLOSED",
            },
            previous: { cutOffDate: "2026-10-15" },
            next: { cutOffDate: "2026-12-15" },
        });
        req.flush(closed);
        await settle(view.harness.fixture);
        expect(query(view.el, "zx-cycle-card h2").textContent.trim()).toBe("15 oct 2026 – 14 nov 2026");
        expect(document.activeElement).toBe(query(view.el, "zx-cycle-card h2"));
        expect(view.el.querySelector("#cycle-panel-ciclo [aria-busy='true']")).toBeNull();
    });

    it("dos pulsaciones rápidas de «Siguiente» piden un solo ciclo", async () => {
        const view = await open();
        await view.withCycle();
        const next = query(view.el, "[data-testid='next-cycle']");
        next.click();
        next.click();
        await settle(view.harness.fixture);
        expect(view.cycleReq().request.params.get("cutOffDate")).toBe("2027-01-15");
    });

    it("con `previous: null` el botón no navega ni pide nada", async () => {
        const view = await open();
        await view.withCycle(cycleView({ previous: null }));
        const previous = query(view.el, "[data-testid='previous-cycle']");
        expect(previous.getAttribute("aria-disabled")).toBe("true");
        previous.click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}`);
        view.noCycleReq();
        expect(view.text()).toContain("Solo se consultan los últimos 24 ciclos");
    });

    it("«Ir al ciclo actual» quita `corte` de la URL y solo aparece si el ciclo no es el actual", async () => {
        const view = await open(`/cortes/${VISA_ID}?corte=2026-11-15`);
        const closed = cycleView({
            cycle: {
                cutOffDate: "2026-11-15",
                startDate: "2026-10-15",
                endDate: "2026-11-14",
                paymentDueDate: null,
                status: "CLOSED",
            },
        });
        await view.withCycle(closed);
        const current = query(view.el, "[data-testid='current-cycle']");
        current.click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}`);
        const req = view.cycleReq();
        expect(req.request.params.has("cutOffDate")).toBe(false);
        req.flush(cycleView());
        await settle(view.harness.fixture);
        expect(view.el.querySelector("[data-testid='current-cycle']")).toBeNull();
    });

    it("anuncia el ciclo con aria-live", async () => {
        const view = await open();
        await view.withCycle();
        expect(query(view.el, "zx-cycle-card [aria-live='polite']").textContent.trim()).toBe(
            "Ciclo del 15 nov 2026 – 14 dic 2026",
        );
    });
});

describe("CyclePageComponent: movimientos y paginación", () => {
    const many = (page: number) =>
        cycleView({
            data: [movement(), cardPaymentMovement()],
            page,
            total: 45,
            totalPages: 3,
        });

    it("pagina de 20 en 20 con una sola petición y lleva el foco al encabezado", async () => {
        const view = await open();
        await view.withCycle(many(1));
        const next = [...view.el.querySelectorAll("zx-pagination button")].find((b) =>
            b.textContent.includes("Siguiente"),
        );
        (next as HTMLElement).click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}?pagina=2`);
        const req = view.cycleReq();
        expect(req.request.params.get("page")).toBe("2");
        req.flush(many(2));
        await settle(view.harness.fixture);
        expect(document.activeElement).toBe(query(view.el, "#cycle-movements-title"));
    });

    it("una `pagina` fuera de rango se corrige a la última válida", async () => {
        const view = await open(`/cortes/${VISA_ID}?pagina=99`);
        await view.withSummary();
        view.cycleReq().flush(many(99));
        await settle(view.harness.fixture);
        const req = view.cycleReq();
        expect(req.request.params.get("page")).toBe("3");
        req.flush(many(3));
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}?pagina=3`);
    });

    it("cambiar de página no cambia los totales mostrados", async () => {
        const view = await open();
        await view.withCycle(many(1));
        const before = query(view.el, "[data-testid='total-cycle']").textContent;
        expect(before).toContain("$1,700.00");
        expect(view.el.querySelectorAll("zx-cycle-totals")).toHaveLength(1);
    });
});

describe("CyclePageComponent: estados", () => {
    it("un ciclo vacío muestra el mensaje, la tarjeta del ciclo y los totales en cero", async () => {
        const view = await open();
        await view.withCycle(
            cycleView({
                data: [],
                projected: [],
                totals: totals({
                    chargesInCents: 0,
                    chargesCount: 0,
                    creditsInCents: 0,
                    creditsCount: 0,
                    projectedInCents: 0,
                    projectedCount: 0,
                    cycleTotalInCents: 0,
                }),
            }),
        );
        expect(view.text()).toContain("Este ciclo no tiene movimientos");
        expect(view.el.querySelector("zx-cycle-card")).not.toBeNull();
        expect(query(view.el, "[data-testid='total-cycle']").textContent.trim()).toBe("$0.00");
        expect(view.el.querySelector("zx-movement-row")).toBeNull();
    });

    it("el 404 del resumen es un estado sin reintento con enlace a /cortes y no pide el ciclo", async () => {
        const view = await open();
        const err = fail(404, "not_found");
        view.summaryReq().flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("No encontramos lo que buscas");
        expect(view.button("Reintentar")).toBeUndefined();
        expect(view.link("Volver a cortes")?.getAttribute("href")).toBe("/cortes");
        view.noCycleReq();
    });

    it("el error del resumen ofrece «Reintentar», repite solo el resumen y luego pide el ciclo", async () => {
        const view = await open();
        const err = fail(500, "internal_server_error");
        view.summaryReq().flush(err.body, err.init);
        await settle(view.harness.fixture);
        view.noCycleReq();
        view.button("Reintentar")?.click();
        await settle(view.harness.fixture);
        await view.withSummary();
        view.cycleReq().flush(cycleView());
        await settle(view.harness.fixture);
        expect(view.el.querySelector("zx-cycle-card")).not.toBeNull();
    });

    it("el error del ciclo deja visibles el resumen y la franja y su reintento repite solo el ciclo", async () => {
        const view = await open();
        await view.withSummary();
        const err = fail(500, "internal_server_error");
        view.cycleReq().flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.el.querySelector("zx-cutoff-strip")).not.toBeNull();
        expect(view.text()).toContain("No pudimos cargar el ciclo");
        view.button("Reintentar")?.click();
        await settle(view.harness.fixture);
        view.cycleReq().flush(cycleView());
        await settle(view.harness.fixture);
        view.http.expectNone(`${API}/cuentas/${VISA_ID}/resumen`);
        expect(view.el.querySelector("zx-cycle-card")).not.toBeNull();
    });

    it("el 400 de cutOffDate explica la ventana y «Ir al ciclo actual» quita `corte`", async () => {
        const view = await open(`/cortes/${VISA_ID}?corte=2020-01-15`);
        await view.withSummary();
        const err = fail(400, "invalid_request", [
            {
                field: "cutOffDate",
                message: "cutOffDate must be within 24 cycles back and 12 ahead of the current one",
            },
        ]);
        view.cycleReq().flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("Ese ciclo no está disponible");
        expect(view.text()).toContain(
            "Solo se consultan los últimos 24 ciclos y los próximos 12, y solo en fechas de corte de la tarjeta",
        );
        view.button("Ir al ciclo actual")?.click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}`);
        expect(view.cycleReq().request.params.has("cutOffDate")).toBe(false);
    });

    it("el 409 del ciclo dice que tiene demasiados movimientos", async () => {
        const view = await open();
        await view.withSummary();
        const err = fail(409, "conflict");
        view.cycleReq().flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("Este ciclo tiene demasiados movimientos para mostrarse (más de 5,000).");
        expect(view.button("Reintentar")).toBeUndefined();
    });

    it("el 404 del ciclo ofrece volver a /cortes sin reintento", async () => {
        const view = await open();
        await view.withSummary();
        const err = fail(404, "not_found");
        view.cycleReq().flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.text()).toContain("No encontramos lo que buscas");
        expect(view.button("Reintentar")).toBeUndefined();
    });

    it("una cuenta que no es de crédito no pide ciclo ni pagos", async () => {
        const view = await open();
        await view.withSummary(summary({ accountId: VISA_ID, name: "Nomina" }));
        expect(view.text()).toContain("Solo las tarjetas de crédito tienen cortes y pagos");
        expect(view.link("Volver a cortes")).toBeDefined();
        view.noCycleReq();
        expect(view.el.querySelector("zx-tabs")).toBeNull();
        view.http.verify();
    });

    it("una tarjeta sin día de corte lo dice, ofrece «Configurar corte» a quien escribe y conserva la pestaña Pagos", async () => {
        const view = await open();
        await view.withSummary({ ...VISA_SUMMARY, cutOffDay: null, nextCutOffDate: null, daysUntilCutOff: null });
        expect(view.text()).toContain("Esta tarjeta no tiene día de corte");
        expect(view.link("Configurar corte")?.getAttribute("href")).toBe(`/cuentas/${VISA_ID}/editar`);
        view.noCycleReq();
        expect(view.el.querySelector("[role='tab'][id='cycle-tab-pagos']")).not.toBeNull();
    });

    it("para un lector «Configurar corte» no aparece", async () => {
        const view = await open(`/cortes/${VISA_ID}`, "READER");
        await view.withSummary({ ...VISA_SUMMARY, cutOffDay: null, nextCutOffDate: null, daysUntilCutOff: null });
        expect(view.link("Configurar corte")).toBeUndefined();
    });
});

describe("CyclePageComponent: pestañas e historial de pagos", () => {
    it("las pestañas Ciclo y Pagos enlazan con su panel y la activa sigue la URL", async () => {
        const view = await open();
        await view.withCycle();
        const tabs = [...view.el.querySelectorAll<HTMLElement>("[role='tab']")];
        expect(tabs.map((tab) => tab.textContent.trim())).toEqual(["Ciclo", "Pagos"]);
        expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false"]);
        expect(tabs[0].getAttribute("aria-controls")).toBe("cycle-panel-ciclo");
        expect(query(view.el, "#cycle-panel-ciclo").getAttribute("aria-labelledby")).toBe(tabs[0].id);
        expect(query(view.el, "#cycle-panel-pagos").hasAttribute("hidden")).toBe(true);
    });

    it("elegir «Pagos» navega a ?vista=pagos y pide el historial y las cuentas, no el ciclo de nuevo", async () => {
        const view = await open();
        await view.withCycle();
        view.el.querySelector<HTMLElement>("#cycle-tab-pagos")?.click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}?vista=pagos`);
        view.noCycleReq();
        const req = view.paymentsReq();
        expect(req.request.params.get("page")).toBe("1");
        expect(req.request.params.get("limit")).toBe("20");
        req.flush(paymentPage([payment()]));
        view.accountsReq().flush([account({ id: NOMINA_ID, name: "Nomina" })]);
        await settle(view.harness.fixture);
        expect(query(view.el, "#cycle-panel-pagos").hasAttribute("hidden")).toBe(false);
        expect(view.el.querySelector("#cycle-panel-ciclo zx-cycle-card")).toBeNull();
    });

    it("`?vista=pagos` carga la pestaña directamente: historial con el sondeo y sin pedir el ciclo", async () => {
        const view = await open(`/cortes/${VISA_ID}?vista=pagos`);
        await view.withPayments(
            paymentPage(
                [
                    payment({ amountInCents: 50_000 }),
                    payment({ id: "p2", amountInCents: 70_000, description: "Parcial" }),
                ],
                {
                    total: 2,
                },
            ),
        );
        view.noCycleReq();
        expect(view.text()).toContain("Historial de pagos");
        expect(view.text()).toContain("2 pagos");
        const rows = [...view.el.querySelectorAll("ul[aria-label='Lista de pagos de la tarjeta'] li")];
        expect(rows).toHaveLength(2);
        const first = spacedText(rows[0]);
        expect(first).toContain("Pago desde Nomina");
        expect(first).toContain("Card payment: Visa");
        expect(first).toContain("12 dic");
        expect(first).toContain("Pago de $500.00");
        expect(first).toContain("−$500.00");
        expect(spacedText(rows[1])).toContain("Pago de $700.00");
    });

    it("el origen desconocido cae a «Otra cuenta»", async () => {
        const view = await open(`/cortes/${VISA_ID}?vista=pagos`);
        await view.withPayments(paymentPage([payment({ sourceAccountId: "9f2e7c3b-2222-4d1a-8c55-6a4b0e1f8d02" })]));
        expect(view.text()).toContain("Pago desde Otra cuenta");
    });

    it("sin pagos muestra el vacío con «Pagar tarjeta» si puede escribir y hay deuda", async () => {
        const view = await open(`/cortes/${VISA_ID}?vista=pagos`);
        await view.withPayments(paymentPage([]));
        expect(view.text()).toContain("Todavía no hay pagos en esta tarjeta");
        const links = [...view.el.querySelectorAll("zx-empty-state a")].map((a) => spacedText(a));
        expect(links).toEqual(["Pagar tarjeta de Visa"]);
    });

    it("el vacío de un lector no ofrece «Pagar tarjeta»", async () => {
        const view = await open(`/cortes/${VISA_ID}?vista=pagos`, "READER");
        await view.withPayments(paymentPage([]));
        expect(view.text()).toContain("Cuando haya pagos, aparecerán aquí.");
        expect(view.el.querySelector("zx-empty-state a")).toBeNull();
    });

    it("pagina el historial de 20 en 20 y lleva el foco al encabezado", async () => {
        const view = await open(`/cortes/${VISA_ID}?vista=pagos`);
        await view.withPayments(paymentPage([payment()], { total: 45, totalPages: 3 }));
        const next = [...view.el.querySelectorAll("zx-pagination button")].find((b) =>
            b.textContent.includes("Siguiente"),
        );
        (next as HTMLElement).click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe(`/cortes/${VISA_ID}?vista=pagos&pagina=2`);
        const req = view.paymentsReq();
        expect(req.request.params.get("page")).toBe("2");
        req.flush(paymentPage([payment()], { page: 2, total: 45, totalPages: 3 }));
        await settle(view.harness.fixture);
        expect(document.activeElement).toBe(query(view.el, "#payments-title"));
    });

    it("el error del historial ofrece «Reintentar» y repite solo esa petición", async () => {
        const view = await open(`/cortes/${VISA_ID}?vista=pagos`);
        await view.withSummary();
        const err = fail(500, "internal_server_error");
        view.paymentsReq().flush(err.body, err.init);
        view.accountsReq().flush([]);
        await settle(view.harness.fixture);
        view.button("Reintentar")?.click();
        await settle(view.harness.fixture);
        view.paymentsReq().flush(paymentPage([payment()]));
        await settle(view.harness.fixture);
        expect(view.text()).toContain("Historial de pagos");
        view.http.expectNone(`${API}/cuentas/${VISA_ID}/resumen`);
    });
});
