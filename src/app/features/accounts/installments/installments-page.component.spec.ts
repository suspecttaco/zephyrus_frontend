import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { RealtimeClient } from "@app/core/realtime";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, ModalOutcome, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { account, creditAccount, creditSummary } from "../account-fixtures";
import type { Account, AccountSummary } from "../account-model";
import {
    advancedPurchase,
    cancelledPurchase,
    page,
    paymentResult,
    purchase,
    PURCHASE_ID,
    settledPurchase,
} from "./installment-fixtures";
import type { InstallmentPurchase } from "./installment-model";
import { InstallmentsPageComponent } from "./installments-page.component";

const ORO = creditAccount({ id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c01", name: "Oro" });
const AZUL = creditAccount({ id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c02", name: "Azul" });
const NOMINA = account({ id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c03", name: "Nómina" });

const API = "/api/v1";

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

const summaryOf = (id: string, patch: Partial<AccountSummary> = {}) =>
    creditSummary({
        accountId: id,
        name: id === AZUL.id ? "Azul" : "Oro",
        totalDebtInCents: 300_000,
        nextCutOffDate: "2026-12-15",
        daysUntilCutOff: 9,
        ...patch,
    });

interface Options {
    accounts?: Account[];
    role?: GlobalRole;
    confirm?: boolean;
    now?: string;
    timeZone?: string;
}

async function open(url: string, options: Options = {}) {
    const confirm = vi.fn().mockResolvedValue(options.confirm ?? true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "tarjetas", component: InstallmentsPageComponent },
                { path: "tarjetas/nueva", children: [] },
                { path: "tarjetas/:id", children: [] },
                { path: "cuentas", children: [] },
                { path: "cuentas/nueva", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), role: signal(options.role ?? "MEMBER") },
            },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date(options.now ?? "2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: options.timeZone ?? "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    http.expectOne(`${API}/accounts`).flush(options.accounts ?? [ORO]);
    await settle(harness.fixture);
    const el = harness.fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const view = {
        harness,
        fixture: harness.fixture,
        http,
        confirm,
        router,
        el,
        text: () => el.textContent.replace(/\s+/g, " "),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        summaryReq: (id: string) => http.expectOne({ method: "GET", url: `${API}/cuentas/${id}/resumen` }),
        listReq: (match: (params: URLSearchParams) => boolean = () => true) =>
            http.expectOne((req) => {
                return req.url === `${API}/compras-plazos` && match(new URLSearchParams(req.params.toString()));
            }),
        async flushBoth(id: string, items: InstallmentPurchase[], summary = summaryOf(id), extra = {}) {
            view.summaryReq(id).flush(summary);
            view.listReq().flush(page(items, extra));
            await settle(harness.fixture);
        },
        cards: () => [...el.querySelectorAll("zx-installment-card")] as HTMLElement[],
        chip: (name: string) =>
            [...el.querySelectorAll<HTMLButtonElement>("zx-chip-group button")].find(
                (button) => button.textContent.trim() === name,
            ),
    };
    return view;
}

describe("InstallmentsPageComponent: tarjeta y resumen", () => {
    it("con una sola tarjeta no hay selector y su nombre va en el subtítulo", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [purchase()]);
        expect(view.el.querySelector("zx-select-field")).toBeNull();
        expect(view.text()).toContain("Compras a meses sin intereses de «Oro».");
        expect(query(view.el, "h1").textContent.trim()).toBe("Tarjetas y compras a plazos");
    });

    it("con dos tarjetas muestra el selector con nombres ordenados y elige la primera por nombre", async () => {
        const view = await open("/tarjetas", { accounts: [ORO, NOMINA, AZUL] });
        await view.flushBoth(AZUL.id, [purchase()]);
        const options = [...view.el.querySelectorAll("zx-select-field option")].map((o) => o.textContent.trim());
        expect(options).toEqual(["Azul", "Oro"]);
        expect(query(view.el, "zx-select-field select").getAttribute("id")).not.toBeNull();
        expect((query(view.el, "zx-select-field select") as HTMLSelectElement).value).toBe(AZUL.id);
    });

    it("una `cuenta` válida se elige; una inválida, desconocida o de débito se ignora", async () => {
        const valid = await open(`/tarjetas?cuenta=${ORO.id}`, { accounts: [ORO, AZUL] });
        await valid.flushBoth(ORO.id, []);
        expect((query(valid.el, "select") as HTMLSelectElement).value).toBe(ORO.id);
        TestBed.resetTestingModule();
        const debit = await open(`/tarjetas?cuenta=${NOMINA.id}`, { accounts: [ORO, AZUL, NOMINA] });
        await debit.flushBoth(AZUL.id, []);
        TestBed.resetTestingModule();
        const unknown = await open("/tarjetas?cuenta=xyz", { accounts: [ORO, AZUL] });
        await unknown.flushBoth(AZUL.id, []);
    });

    it("muestra las cifras del resumen con montos conocidos", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(
            ORO.id,
            [],
            summaryOf(ORO.id, { balanceInCents: 210_000, installmentDebtInCents: 90_000 }),
        );
        expect(view.text()).toContain("$3,000.00");
        expect(view.text()).toContain("Cargada $2,100.00 + a meses $900.00");
        expect(view.text()).toContain("Faltan 9 días");
    });

    it("cambiar de tarjeta pide un resumen y una lista de la página 1", async () => {
        const view = await open("/tarjetas?pagina=1", { accounts: [ORO, AZUL] });
        await view.flushBoth(AZUL.id, [purchase()]);
        const select = query(view.el, "select") as HTMLSelectElement;
        select.value = ORO.id;
        select.dispatchEvent(new Event("change"));
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        const list = view.listReq((params) => params.get("cuenta") === ORO.id && params.get("page") === "1");
        list.flush(page([]));
        await settle(view.fixture);
        expect(view.router.url).toBe(`/tarjetas?cuenta=${ORO.id}`);
    });

    it("sin tarjetas de crédito: estado vacío con enlace a /cuentas/nueva, y sin acción para un lector", async () => {
        const view = await open("/tarjetas", { accounts: [NOMINA] });
        expect(view.text()).toContain("Primero crea una tarjeta de crédito");
        expect(query(view.el, "zx-empty-state a").getAttribute("href")).toBe("/cuentas/nueva");
        TestBed.resetTestingModule();
        const reader = await open("/tarjetas", { accounts: [NOMINA], role: "READER" });
        expect(reader.text()).toContain("Primero crea una tarjeta de crédito");
        expect(reader.el.querySelector("zx-empty-state a")).toBeNull();
    });
});

describe("InstallmentsPageComponent: lista", () => {
    it("pide activa=true por defecto, activa=false en «Terminadas» y sin activa en «Todas»", async () => {
        const view = await open("/tarjetas");
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        view.listReq((p) => p.get("activa") === "true" && p.get("limit") === "20" && p.get("page") === "1").flush(
            page([]),
        );
        await settle(view.fixture);
        view.chip("Terminadas")?.click();
        await settle(view.fixture);
        view.listReq((p) => p.get("activa") === "false").flush(page([]));
        await settle(view.fixture);
        expect(view.router.url).toBe(`/tarjetas?estado=terminadas`);
        view.chip("Todas")?.click();
        await settle(view.fixture);
        view.listReq((p) => !p.has("activa")).flush(page([]));
        await settle(view.fixture);
        expect(view.router.url).toBe("/tarjetas?estado=todas");
    });

    it("una tarjeta por compra, en el orden de la API, con contador y enlaces a su detalle", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [
            purchase({ id: "p-1", description: "Refri" }),
            settledPurchase({ id: "p-2", description: "Sala" }),
        ]);
        expect(view.cards()).toHaveLength(2);
        expect(view.cards().map((card) => query(card, "h3").textContent.trim())).toEqual(["Refri", "Sala"]);
        expect(query(view.el, "[aria-live='polite']").textContent.trim()).toBe("2 compras");
        expect(query(view.cards()[0], "a[href]").getAttribute("href")).toBe("/tarjetas/p-1");
        expect(view.el.querySelector("ul[aria-label='Lista de compras a plazos']")).not.toBeNull();
    });

    it("la entrada es escalonada con tope de 6", async () => {
        const items = Array.from({ length: 8 }, (_, i) => purchase({ id: `p-${String(i)}` }));
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, items);
        const rows = [...view.el.querySelectorAll<HTMLElement>("ul > li.zx-item-in")];
        expect(rows).toHaveLength(8);
        expect(rows[2]?.style.getPropertyValue("--zx-index")).toBe("2");
        expect(rows[7]?.style.getPropertyValue("--zx-index")).toBe("6");
    });

    it("una página fuera de rango se corrige a la última válida", async () => {
        const view = await open("/tarjetas?pagina=99");
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        view.listReq((p) => p.get("page") === "99").flush(page([], { page: 99, totalPages: 2, total: 25 }));
        await settle(view.fixture);
        view.listReq((p) => p.get("page") === "2").flush(page([purchase()], { page: 2, totalPages: 2, total: 25 }));
        await settle(view.fixture);
        expect(view.router.url).toBe("/tarjetas?pagina=2");
    });

    it("dos pulsaciones de «Siguiente» piden una sola página, con aria-busy y lista atenuada, y el foco va al encabezado", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [purchase()], summaryOf(ORO.id), { totalPages: 3, total: 50 });
        const next = [...view.el.querySelectorAll<HTMLButtonElement>("zx-pagination button")].find((b) =>
            b.textContent.includes("Siguiente"),
        );
        if (!next) {
            throw new Error("Sin botón Siguiente");
        }
        next.click();
        next.click();
        await settle(view.fixture);
        const second = view.listReq((p) => p.get("page") === "2");
        expect(query(view.el, "[role='region']").getAttribute("aria-busy")).toBe("true");
        expect(query(view.el, "ul[role='list']").classList.contains("opacity-60")).toBe(true);
        second.flush(page([purchase({ id: "p-9" })], { page: 2, totalPages: 3, total: 50 }));
        await settle(view.fixture);
        expect(document.activeElement).toBe(query(view.el, "#installments-title"));
        expect(query(view.el, "[role='region']").getAttribute("aria-busy")).toBeNull();
    });

    it("mientras carga por primera vez muestra el esqueleto", async () => {
        const view = await open("/tarjetas");
        expect(view.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(view.el.querySelectorAll(".zx-skeleton-block").length).toBeGreaterThan(0);
        view.summaryReq(ORO.id);
        view.listReq();
    });

    it.each([
        ["/tarjetas", "No tienes compras a plazos activas en esta tarjeta"],
        ["/tarjetas?estado=terminadas", "Aún no hay compras terminadas en esta tarjeta"],
        ["/tarjetas?estado=todas", "Esta tarjeta aún no tiene compras a plazos"],
    ])("sin compras en %s dice «%s»", async (url, title) => {
        const view = await open(url);
        await view.flushBoth(ORO.id, []);
        expect(query(view.el, "zx-empty-state h2").textContent.trim()).toBe(title);
    });

    it("el vacío de «Activas» ofrece «Nueva compra a plazos» y a un lector no", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, []);
        expect(query(view.el, "zx-empty-state a").getAttribute("href")).toBe(
            `/tarjetas(modal:tarjeta/${ORO.id}/nueva-compra)`,
        );
        TestBed.resetTestingModule();
        const reader = await open("/tarjetas", { role: "READER" });
        await reader.flushBoth(ORO.id, []);
        expect(reader.el.querySelector("zx-empty-state a")).toBeNull();
    });

    it("un 500 de la lista muestra el error con «Reintentar» que repite la petición", async () => {
        const view = await open("/tarjetas");
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        view.listReq().flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        await settle(view.fixture);
        expect(view.el.querySelector("zx-error-state")).not.toBeNull();
        expect(view.el.querySelector("zx-card-summary article")).not.toBeNull();
        queryButton(view.el, "zx-error-state button").click();
        await settle(view.fixture);
        view.listReq().flush(page([purchase()]));
        await settle(view.fixture);
        expect(view.cards()).toHaveLength(1);
    });

    it("un error de red también ofrece reintento y un 404 no", async () => {
        const net = await open("/tarjetas");
        net.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        net.listReq().error(new ProgressEvent("error"));
        await settle(net.fixture);
        expect(net.el.querySelector("zx-error-state button")).not.toBeNull();
        TestBed.resetTestingModule();
        const gone = await open("/tarjetas");
        gone.summaryReq(ORO.id).flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "e" });
        gone.listReq().flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "e" });
        await settle(gone.fixture);
        const states = [...gone.el.querySelectorAll("zx-error-state")];
        const listState = states.at(-1) as HTMLElement;
        expect(listState.textContent).toContain("No encontramos lo que buscas.");
        expect(listState.querySelector("button")).toBeNull();
        expect(listState.querySelector("a")?.getAttribute("href")).toBe("/cuentas");
    });

    it("un fallo del resumen no oculta la lista y viceversa", async () => {
        const view = await open("/tarjetas");
        view.summaryReq(ORO.id).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        view.listReq().flush(page([purchase()]));
        await settle(view.fixture);
        expect(view.text()).toContain("No pudimos cargar el resumen de la tarjeta");
        expect(view.cards()).toHaveLength(1);
        queryButton(view.el, "zx-card-summary button").click();
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        await settle(view.fixture);
        expect(view.text()).toContain("Deuda total");
    });

    it("el lector no ve «Nueva compra a plazos» ni acciones, pero sí la lista", async () => {
        const view = await open("/tarjetas", { role: "READER" });
        await view.flushBoth(ORO.id, [purchase()]);
        expect(view.el.querySelector("[data-testid='new-purchase']")).toBeNull();
        expect(view.cards()).toHaveLength(1);
        expect(view.cards()[0]?.querySelectorAll("button")).toHaveLength(0);
    });

    it("el botón general de la cabecera abre el modal con la lista de tarjetas sobre /tarjetas, conservando la consulta", async () => {
        const view = await open(`/tarjetas?cuenta=${ORO.id}&estado=todas`);
        await view.flushBoth(ORO.id, [purchase()]);
        const link = query(view.el, "[data-testid='new-purchase']");
        expect(link.getAttribute("href")).toBe(`/tarjetas(modal:compras/nueva)?cuenta=${ORO.id}&estado=todas`);
    });

    it("al crearse una compra desde el modal recarga la lista y el resumen sin mostrar «cargando»", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [purchase()]);
        TestBed.inject(ModalOutcome).emit({ type: "purchase-created", id: "p-9" });
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        view.listReq().flush(page([purchase(), purchase({ id: "p-9", description: "Laptop" })]));
        await settle(view.fixture);
        expect(view.cards()).toHaveLength(2);
        expect(view.text()).toContain("Laptop");
    });
});

describe("InstallmentsPageComponent: tras pagar la tarjeta en el modal", () => {
    it("«card-paid» vuelve a pedir el resumen de la tarjeta elegida y deja la lista como estaba", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [purchase()]);
        TestBed.inject(ModalOutcome).emit({ type: "card-paid", id: ORO.id });
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        await settle(view.fixture);
        expect(view.cards()).toHaveLength(1);
    });
});

describe("InstallmentsPageComponent: acciones y coherencia", () => {
    it("el botón de pago queda deshabilitado cuando el próximo cargo pasa del próximo corte", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [advancedPurchase({ id: "p-1" })]);
        const pay = query(view.cards()[0], "[data-testid='pay']");
        expect(pay.getAttribute("aria-disabled")).toBe("true");
        expect(view.text()).toContain("La mensualidad de este ciclo ya está cargada. Próximo cargo: 15 ene 2027.");
    });

    const CLOSING_LEGEND = "Hoy es día de corte y ya se cargó una mensualidad del ciclo que cierra hoy.";
    const CYCLE_LEGEND = "La mensualidad de este ciclo ya está cargada.";

    it.each([
        ["00:00 del corte en Mexico_City", "2026-12-18T06:00:00Z", "America/Mexico_City", 18, 0, "2027-01-18", null],
        [
            "23:59 del día anterior en Mexico_City",
            "2026-12-18T05:59:00Z",
            "America/Mexico_City",
            18,
            0,
            "2027-01-18",
            CYCLE_LEGEND,
        ],
        [
            "23:59 del día anterior en Mazatlan",
            "2026-12-18T06:59:00Z",
            "America/Mazatlan",
            18,
            0,
            "2027-01-18",
            CYCLE_LEGEND,
        ],
        ["00:00 del corte en Mazatlan", "2026-12-18T07:00:00Z", "America/Mazatlan", 18, 0, "2027-01-18", null],
        [
            "día de corte con una mensualidad pagada",
            "2026-12-18T18:00:00Z",
            "America/Mexico_City",
            18,
            1,
            "2027-02-18",
            CLOSING_LEGEND,
        ],
        ["tarjeta sin día de corte", "2026-12-18T18:00:00Z", "America/Mexico_City", null, 1, "2027-02-18", null],
    ])("%s: botón y leyenda", async (_name, now, timeZone, cutOffDay, paid, next, legend) => {
        const view = await open("/tarjetas", { now, timeZone });
        await view.flushBoth(
            ORO.id,
            [purchase({ paidInstallments: paid, nextChargeDate: next })],
            summaryOf(ORO.id, { cutOffDay }),
        );
        const pay = query(view.cards()[0], "[data-testid='pay']");
        expect(pay.getAttribute("aria-disabled")).toBe(legend === null ? null : "true");
        const shown = view.cards()[0]?.querySelector("[data-testid='cycle-legend']");
        if (legend === null) {
            expect(shown).toBeNull();
        } else {
            expect(shown?.textContent).toContain(legend);
        }
    });

    it("con el resumen aún sin cargar el pago no se bloquea", async () => {
        const view = await open("/tarjetas", { now: "2026-12-06T18:00:00Z" });
        view.summaryReq(ORO.id);
        view.listReq().flush(page([advancedPurchase({ id: "p-1" })]));
        await settle(view.fixture);
        expect(query(view.cards()[0], "[data-testid='pay']").getAttribute("aria-disabled")).toBeNull();
    });

    it("pagar el día del corte bloquea el botón con la leyenda del día de corte", async () => {
        const view = await open("/tarjetas", { now: "2026-12-18T18:00:00Z" });
        await view.flushBoth(
            ORO.id,
            [purchase({ id: PURCHASE_ID, nextChargeDate: "2027-01-18" })],
            summaryOf(ORO.id, { cutOffDay: 18 }),
        );
        query(view.cards()[0], "[data-testid='pay']").click();
        await settle(view.fixture);
        view.http
            .expectOne(`${API}/compras-plazos/${PURCHASE_ID}/pagar`)
            .flush(paymentResult(purchase({ paidInstallments: 1, nextChargeDate: "2027-02-18" })));
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id, { cutOffDay: 18 }));
        await settle(view.fixture);
        expect(query(view.cards()[0], "[data-testid='pay']").getAttribute("aria-disabled")).toBe("true");
        expect(query(view.cards()[0], "[data-testid='cycle-legend']").textContent).toContain(CLOSING_LEGEND);
    });

    it("un 409 con el motivo del día de corte avisa en español y la leyenda sigue la compra releída", async () => {
        const view = await open("/tarjetas", { now: "2026-12-18T18:00:00Z" });
        await view.flushBoth(
            ORO.id,
            [purchase({ id: PURCHASE_ID, nextChargeDate: "2027-01-18" })],
            summaryOf(ORO.id, { cutOffDay: 18 }),
        );
        query(view.cards()[0], "[data-testid='pay']").click();
        await settle(view.fixture);
        view.http.expectOne(`${API}/compras-plazos/${PURCHASE_ID}/pagar`).flush(
            {
                error: {
                    code: "conflict",
                    message: "x",
                    details: [
                        {
                            field: "installmentPurchase",
                            message:
                                "an installment of this purchase was already charged for the cycle that closes today",
                        },
                    ],
                },
            },
            { status: 409, statusText: "e" },
        );
        await settle(view.fixture);
        view.http
            .expectOne({ method: "GET", url: `${API}/compras-plazos/${PURCHASE_ID}` })
            .flush(purchase({ paidInstallments: 1, nextChargeDate: "2027-02-18" }));
        await settle(view.fixture);
        expect(view.toasts()).toContain(CLOSING_LEGEND);
        expect(query(view.cards()[0], "[data-testid='cycle-legend']").textContent).toContain(CLOSING_LEGEND);
    });

    it("pagar actualiza la fila en su sitio y vuelve a pedir el resumen, que resalta lo que cambió", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [purchase({ id: PURCHASE_ID })]);
        const debt = query(view.el, "zx-card-summary article:nth-child(1) p");
        expect(debt.classList.contains("zx-value-flash")).toBe(false);
        query(view.cards()[0], "[data-testid='pay']").click();
        await settle(view.fixture);
        const updated = purchase({
            paidInstallments: 1,
            remainingInstallments: 5,
            remainingDebtInCents: 250_000,
            nextChargeDate: "2027-01-15",
        });
        view.http.expectOne(`${API}/compras-plazos/${PURCHASE_ID}/pagar`).flush(paymentResult(updated));
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id, { totalDebtInCents: 250_000 }));
        await settle(view.fixture);
        expect(view.cards()[0]?.textContent).toContain("$2,500.00");
        expect(view.toasts()).toContain("Mensualidad 1 de 6 pagada: $500.00.");
        expect(debt.textContent.trim()).toBe("$2,500.00");
        expect(debt.classList.contains("zx-value-flash")).toBe(true);
    });

    it("cancelar en «Activas» quita la fila y baja el contador", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [purchase({ id: PURCHASE_ID }), purchase({ id: "p-2", description: "Sala" })]);
        expect(query(view.el, "[aria-live='polite']").textContent.trim()).toBe("2 compras");
        query(view.cards()[0], "[data-testid='cancel-plan']").click();
        await settle(view.fixture);
        view.http
            .expectOne(`${API}/compras-plazos/${PURCHASE_ID}/cancelar`)
            .flush(cancelledPurchase({ id: PURCHASE_ID }));
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        await settle(view.fixture);
        expect(query(view.el, "[aria-live='polite']").textContent.trim()).toBe("1 compra");
        const left = view.cards().map((card) => query(card, "h3").textContent.trim());
        expect(left).toContain("Sala");
    });

    it("cancelar en «Todas» deja la compra como «Cancelada» sin acciones", async () => {
        const view = await open("/tarjetas?estado=todas");
        await view.flushBoth(ORO.id, [purchase({ id: PURCHASE_ID })]);
        query(view.cards()[0], "[data-testid='cancel-plan']").click();
        await settle(view.fixture);
        view.http
            .expectOne(`${API}/compras-plazos/${PURCHASE_ID}/cancelar`)
            .flush(cancelledPurchase({ id: PURCHASE_ID }));
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        await settle(view.fixture);
        expect(view.cards()).toHaveLength(1);
        expect(view.cards()[0]?.textContent).toContain("Cancelada");
        expect(view.cards()[0]?.querySelectorAll("button")).toHaveLength(0);
    });

    it("una compra que desaparece (404) se retira de la lista", async () => {
        const view = await open("/tarjetas");
        await view.flushBoth(ORO.id, [purchase({ id: PURCHASE_ID }), purchase({ id: "p-2", description: "Sala" })]);
        query(view.cards()[0], "[data-testid='pay']").click();
        await settle(view.fixture);
        view.http
            .expectOne(`${API}/compras-plazos/${PURCHASE_ID}/pagar`)
            .flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "e" });
        await settle(view.fixture);
        view.summaryReq(ORO.id).flush(summaryOf(ORO.id));
        await settle(view.fixture);
        expect(view.toasts()).toContain("Esta compra ya no existe.");
        expect(view.cards()).toHaveLength(1);
    });
});

describe("InstallmentsPageComponent: recarga en vivo", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    async function liveOpen(url = "/tarjetas") {
        const realtime = fakeRealtime();
        TestBed.overrideProvider(RealtimeClient, { useValue: realtime.client });
        const view = await open(url);
        await view.flushBoth(ORO.id, [purchase({ id: "p-1", description: "Refri" })]);
        return { view, realtime };
    }

    const fire = (realtime: ReturnType<typeof fakeRealtime>, message: Parameters<typeof realtime.emit>[0]) => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        realtime.emit(message);
        vi.advanceTimersByTime(500);
        vi.useRealTimers();
    };

    it("un mensaje de mensualidades recarga resumen y lista en silencio, una sola vez, sin esqueleto", async () => {
        const { view, realtime } = await liveOpen();
        fire(realtime, REAL_MESSAGES.installmentPaid);
        const summary = view.summaryReq(ORO.id);
        const list = view.listReq((p) => p.get("activa") === "true" && p.get("page") === "1");
        expect(view.el.querySelector("zx-skeleton")).toBeNull();
        expect(view.cards()).toHaveLength(1);
        summary.flush(summaryOf(ORO.id, { totalDebtInCents: 123_400 }));
        list.flush(page([purchase({ id: "p-1", description: "Refri" }), purchase({ id: "p-3", description: "Sala" })]));
        await settle(view.fixture);
        expect(view.cards()).toHaveLength(2);
        expect(view.text()).toContain("1,234.00");
        fire(realtime, { ...REAL_MESSAGES.installmentPaid, id: "otra" });
        view.http.match(() => true);
    });

    it("un fallo silencioso conserva las compras y no muestra error", async () => {
        const { view, realtime } = await liveOpen();
        fire(realtime, REAL_MESSAGES.installmentCharged);
        view.summaryReq(ORO.id).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        view.listReq().flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
        await settle(view.fixture);
        expect(view.cards()).toHaveLength(1);
        expect(view.el.querySelector("zx-error-state")).toBeNull();
    });

    it("un mensaje de balance no recarga las mensualidades", async () => {
        const { view, realtime } = await liveOpen();
        fire(realtime, REAL_MESSAGES.balanceChanged);
        expect(view.http.match((req) => req.url.includes("compras-plazos"))).toHaveLength(0);
    });
});
