import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { creditSummary } from "../account-fixtures";
import { InstallmentDetailPageComponent } from "./installment-detail-page.component";
import {
    advancedPurchase,
    cancelledPurchase,
    CARD_ID,
    paymentResult,
    purchase,
    PURCHASE_ID,
    settledPurchase,
} from "./installment-fixtures";
import type { InstallmentPurchase } from "./installment-model";

const API = "/api/v1";
const SUMMARY = creditSummary({
    accountId: CARD_ID,
    name: "Oro",
    cutOffDay: 15,
    nextCutOffDate: "2026-12-15",
    daysUntilCutOff: 9,
});

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

async function open(
    role: GlobalRole = "MEMBER",
    clock = { now: "2026-12-06T18:00:00Z", zone: "America/Mexico_City" },
    state?: object,
) {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "tarjetas/:id", component: InstallmentDetailPageComponent },
                { path: "tarjetas", children: [] },
                { path: "movimientos", children: [] },
                { path: "cuentas/:id", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal(role) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date(clock.now) },
            { provide: TIME_ZONE, useValue: clock.zone },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    if (state === undefined) {
        await harness.navigateByUrl(`/tarjetas/${PURCHASE_ID}`);
    } else {
        await TestBed.inject(Router).navigateByUrl(`/tarjetas/${PURCHASE_ID}`, { state });
    }
    await settle(harness.fixture);
    const el = harness.fixture.nativeElement as HTMLElement;
    const view = {
        harness,
        fixture: harness.fixture,
        http,
        el,
        router: TestBed.inject(Router),
        text: () => el.textContent.replace(/\s+/g, " "),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        async load(current: InstallmentPurchase, summary: object = SUMMARY) {
            http.expectOne({ method: "GET", url: `${API}/compras-plazos/${PURCHASE_ID}` }).flush(current);
            await settle(harness.fixture);
            http.expectOne({ method: "GET", url: `${API}/cuentas/${current.accountId}/resumen` }).flush(summary);
            await settle(harness.fixture);
        },
        rows: () => [...el.querySelectorAll("zx-installment-calendar ol > li")],
        metrics: () =>
            [...el.querySelectorAll("[role='group'] > div")].map((metric) =>
                [...metric.children].map((part) => part.textContent.trim()).join(" "),
            ),
    };
    return view;
}

describe("InstallmentDetailPageComponent", () => {
    it("carga en cascada la compra y el resumen de su tarjeta y muestra las métricas", async () => {
        const view = await open();
        const skeleton = query(view.el, "zx-installment-detail-skeleton");
        expect(skeleton.getAttribute("role")).toBe("status");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
        expect(skeleton.querySelector(".zx-skeleton-block")).not.toBeNull();
        expect(view.el.querySelectorAll("h1")).toHaveLength(0);
        await view.load(advancedPurchase());
        expect(view.el.querySelector("zx-installment-detail-skeleton")).toBeNull();
        expect(view.el.querySelectorAll("h1")).toHaveLength(1);
        expect(query(view.el, "h1").textContent.trim()).toBe("Refrigerador");
        expect(query(view.el, "[data-testid='purchase-status']").textContent).toContain("Activa");
        expect(view.metrics()).toEqual([
            "Mensualidad $500.00",
            "Deuda restante $900.00",
            "Total de la compra $3,000.00",
            "Mensualidades Cubiertas 4 de 6 Cargadas 1 · Adelantadas 3",
        ]);
        expect(view.text()).toContain("Abono de $100.00 en la última mensualidad");
        expect(view.text()).toContain("Próximo cargo: 15 ene 2027 · $500.00");
        expect(query(view.el, "[role='progressbar']").getAttribute("aria-valuenow")).toBe("70");
    });

    it("el enlace de regreso dice «Volver a compras a plazos», conserva la tarjeta y el nombre de la tarjeta enlaza a su cuenta", async () => {
        const view = await open();
        await view.load(purchase());
        const back = query(view.el, "[data-testid='back-link']");
        expect(back.textContent).toContain("Volver a compras a plazos");
        expect(back.getAttribute("href")).toBe("/movimientos?vista=plazos");
        const links = [...view.el.querySelectorAll("a")].filter(
            (a) => a.getAttribute("href") === `/cuentas/${CARD_ID}`,
        );
        expect(links.map((a) => a.lastElementChild?.textContent.trim())).toEqual([
            "Oro",
            "Ver movimientos de la tarjeta",
        ]);
    });

    it("«Volver» regresa a la pestaña de plazos de la tarjeta si se llegó desde ahí", async () => {
        const view = await open("MEMBER", undefined, { origen: "tarjeta", cuenta: CARD_ID });
        expect(query(view.el, "[data-testid='back-link']").getAttribute("href")).toBe(
            `/cuentas/${CARD_ID}?vista=plazos`,
        );
        await view.load(purchase());
        expect(query(view.el, "[data-testid='back-link']").getAttribute("href")).toBe(
            `/cuentas/${CARD_ID}?vista=plazos`,
        );
    });

    it("muestra el calendario con la próxima fecha y las acciones", async () => {
        const view = await open();
        await view.load(advancedPurchase());
        expect(view.rows()).toHaveLength(6);
        expect(view.rows()[1]?.textContent).toContain("15 ene 2027");
        expect(view.el.querySelector("[data-testid='pay']")).not.toBeNull();
        expect(query(view.el, "[data-testid='pay']").getAttribute("aria-disabled")).toBe("true");
    });

    it.each([
        ["00:00 del corte", "2026-12-18T06:00:00Z", 0, "2027-01-18", null],
        [
            "23:59 del día anterior",
            "2026-12-18T05:59:00Z",
            0,
            "2027-01-18",
            "La mensualidad de este ciclo ya está cargada.",
        ],
        [
            "día de corte con una mensualidad pagada",
            "2026-12-18T18:00:00Z",
            1,
            "2027-02-18",
            "Hoy es día de corte y ya se cargó una mensualidad del ciclo que cierra hoy.",
        ],
    ])("%s: botón y leyenda de pago", async (_name, now, paid, next, legend) => {
        const view = await open("MEMBER", { now, zone: "America/Mexico_City" });
        await view.load(
            purchase({ paidInstallments: paid, nextChargeDate: next }),
            creditSummary({ accountId: CARD_ID, name: "Oro", cutOffDay: 18 }),
        );
        const pay = query(view.el, "[data-testid='pay']");
        expect(pay.getAttribute("aria-disabled")).toBe(legend === null ? null : "true");
        const shown = view.el.querySelector("[data-testid='cycle-legend']");
        if (legend === null) {
            expect(shown).toBeNull();
            expect(pay.getAttribute("aria-describedby")).toBeNull();
        } else {
            expect(shown?.textContent).toContain(legend);
            expect(pay.getAttribute("aria-describedby")).toBe(shown?.id);
        }
    });

    it("sin día de corte la tarjeta no bloquea el pago", async () => {
        const view = await open("MEMBER", { now: "2026-12-18T18:00:00Z", zone: "America/Mexico_City" });
        await view.load(
            purchase({ paidInstallments: 1, nextChargeDate: "2027-02-18" }),
            creditSummary({ accountId: CARD_ID, name: "Oro", cutOffDay: null }),
        );
        expect(query(view.el, "[data-testid='pay']").getAttribute("aria-disabled")).toBeNull();
    });

    it("una compra liquidada o cancelada muestra su leyenda y no tiene acciones", async () => {
        const settled = await open();
        await settled.load(settledPurchase());
        expect(settled.text()).toContain("Liquidada: no quedan mensualidades por cargar");
        expect(settled.el.querySelector("zx-installment-actions button")).toBeNull();
        TestBed.resetTestingModule();
        const cancelled = await open();
        await cancelled.load(cancelledPurchase());
        expect(cancelled.text()).toContain("Cancelada: se liberó el crédito reservado y se abonó lo ya cargado");
        expect(cancelled.el.querySelector("zx-installment-actions button")).toBeNull();
    });

    it("un 404 muestra el aviso sin reintento y con enlace a las compras a plazos", async () => {
        const view = await open();
        view.http
            .expectOne(`${API}/compras-plazos/${PURCHASE_ID}`)
            .flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "e" });
        await settle(view.fixture);
        const state = query(view.el, "zx-error-state");
        expect(state.textContent).toContain("No encontramos lo que buscas.");
        expect(state.querySelector("button")).toBeNull();
        expect(state.querySelector("a")?.getAttribute("href")).toBe("/movimientos?vista=plazos");
    });

    it("otro error ofrece «Reintentar», que vuelve a pedir la compra", async () => {
        const view = await open();
        view.http
            .expectOne(`${API}/compras-plazos/${PURCHASE_ID}`)
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(view.fixture);
        queryButton(view.el, "zx-error-state button").click();
        await settle(view.fixture);
        await view.load(purchase());
        expect(query(view.el, "h1").textContent.trim()).toBe("Refrigerador");
    });

    it("si falla el resumen se muestra la compra, el calendario con la próxima fecha y un aviso", async () => {
        const view = await open();
        view.http.expectOne(`${API}/compras-plazos/${PURCHASE_ID}`).flush(purchase({ nextChargeDate: "2027-01-06" }));
        await settle(view.fixture);
        view.http
            .expectOne(`${API}/cuentas/${CARD_ID}/resumen`)
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(view.fixture);
        expect(query(view.el, "h1").textContent.trim()).toBe("Refrigerador");
        expect(view.rows()).toHaveLength(6);
        expect(view.text()).toContain("No pudimos cargar el corte de la tarjeta");
        expect(view.text()).toContain("Fechas previstas según el día de la compra");
    });

    it("tras pagar se actualizan la compra y el resumen y la cifra resalta", async () => {
        const view = await open();
        await view.load(purchase());
        const remaining = () => query(view.el, "[role='group'] > div:nth-child(2) > span:nth-child(2)");
        expect(remaining().classList.contains("zx-value-flash")).toBe(false);
        query(view.el, "[data-testid='pay']").click();
        await settle(view.fixture);
        const updated = purchase({
            paidInstallments: 1,
            remainingInstallments: 5,
            remainingDebtInCents: 250_000,
            nextChargeDate: "2027-01-15",
        });
        view.http.expectOne(`${API}/compras-plazos/${PURCHASE_ID}/pagar`).flush(paymentResult(updated));
        await settle(view.fixture);
        view.http.expectOne({ method: "GET", url: `${API}/cuentas/${CARD_ID}/resumen` }).flush(SUMMARY);
        await settle(view.fixture);
        expect(view.metrics()[1]).toBe("Deuda restante $2,500.00");
        expect(view.metrics()[3]).toContain("Cubiertas 1 de 6");
        expect(view.rows()[0]?.textContent).toContain("Cargada");
        expect(view.toasts()).toContain("Mensualidad 1 de 6 pagada: $500.00.");
        expect(remaining().classList.contains("zx-value-flash")).toBe(true);
    });

    it("al desaparecer la compra (404 al actuar) vuelve a la pestaña de compras a plazos", async () => {
        const view = await open();
        await view.load(purchase());
        query(view.el, "[data-testid='cancel-plan']").click();
        await settle(view.fixture);
        view.http
            .expectOne(`${API}/compras-plazos/${PURCHASE_ID}/cancelar`)
            .flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "e" });
        await settle(view.fixture);
        await view.fixture.whenStable();
        expect(view.router.url).toBe("/movimientos?vista=plazos");
    });

    it("un lector ve el detalle, el próximo cargo y el calendario sin acciones", async () => {
        const view = await open("READER");
        await view.load(purchase());
        expect(view.rows()).toHaveLength(6);
        expect(view.el.querySelectorAll("zx-installment-actions button")).toHaveLength(0);
        expect(view.text()).toContain("Próximo cargo:");
    });

    it("las secciones entran escalonadas como el detalle de cuenta", async () => {
        const view = await open();
        await view.load(purchase());
        const sections = query(view.el, "zx-installment-detail-page").querySelectorAll(":scope > section");
        expect(sections).toHaveLength(2);
        expect([...sections].every((section) => section.classList.contains("zx-item-in"))).toBe(true);
        expect(sections[1].getAttribute("style")).toBe("--zx-index: 1;");
        expect(query(view.el, "zx-installment-calendar").getAttribute("style")).toBe("--zx-index: 2;");
        expect(query(view.el, "zx-installment-calendar").classList.contains("zx-item-in")).toBe(true);
    });
});

describe("InstallmentDetailPageComponent: deuda por cobrar", () => {
    it("una compra activa ofrece «Registrar deuda de esta compra» con la compra en la URL", async () => {
        const view = await open();
        await view.load(purchase());
        const action = view.el.querySelector<HTMLAnchorElement>("[data-testid='register-debt']");
        expect(action?.textContent.trim()).toBe("Registrar deuda de esta compra");
        expect(action?.getAttribute("href")).toBe(
            `/tarjetas/${PURCHASE_ID}(modal:deuda-personal/nueva;origen=compra;compra=${PURCHASE_ID})`,
        );
    });

    it("una compra liquidada o cancelada, o un lector, no lo ve", async () => {
        const settled = await open();
        await settled.load(settledPurchase());
        expect(settled.el.querySelector("[data-testid='register-debt']")).toBeNull();
        TestBed.resetTestingModule();
        const reader = await open("READER");
        await reader.load(purchase());
        expect(reader.el.querySelector("[data-testid='register-debt']")).toBeNull();
    });
});
