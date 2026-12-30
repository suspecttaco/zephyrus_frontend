import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { realCategories } from "@app/testing/categories-stub";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { LIVE_COALESCE_MS, RealtimeClient, type RealtimeMessage } from "@app/core/realtime";
import { ModalOutcome } from "@app/shared";
import { Subject } from "rxjs";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { creditAccount } from "../account-fixtures";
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
const CARD = creditAccount({ id: CARD_ID, name: "Oro", cutOffDay: 15 });
const ARCHIVED_ID = ownCategoryId(1);
const CATEGORIES_URL = `${API}/categorias`;
const PERSONAL = categoryList([...personalCategories(), category(ARCHIVED_ID, "Vieja", { archived: true })]);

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
    categories: "ready" | "pending" = "ready",
) {
    const confirm = vi.fn().mockResolvedValue(true);
    const messages$ = new Subject<RealtimeMessage>();
    const resynced$ = new Subject<void>();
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
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), role: signal(role), user: signal({ id: "u1" }) },
            },
            { provide: RealtimeClient, useValue: { messages$, resynced$ } },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date(clock.now) },
            { provide: TIME_ZONE, useValue: clock.zone },
        ],
    });
    realCategories();
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    if (state === undefined) {
        await harness.navigateByUrl(`/tarjetas/${PURCHASE_ID}`);
    } else {
        await TestBed.inject(Router).navigateByUrl(`/tarjetas/${PURCHASE_ID}`, { state });
    }
    await settle(harness.fixture);
    if (categories === "ready") {
        http.expectOne(CATEGORIES_URL).flush(PERSONAL);
        await settle(harness.fixture);
    }
    const el = harness.fixture.nativeElement as HTMLElement;
    const view = {
        messages$,
        resynced$,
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
        async load(current: InstallmentPurchase, card: object = CARD) {
            http.expectOne({ method: "GET", url: `${API}/compras-plazos/${PURCHASE_ID}` }).flush(current);
            await settle(harness.fixture);
            http.expectOne({ method: "GET", url: `${API}/cuentas/${current.accountId}` }).flush(card);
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
    it("carga en cascada la compra y su tarjeta y muestra las métricas", async () => {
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
        expect(view.el.querySelector("[data-testid='pay']")).toBeNull();
        expect(view.el.querySelector("[data-testid='cycle-legend']")).toBeNull();
        expect(view.text()).not.toContain("Pagar mensualidad");
        expect(view.el.querySelector("[data-testid='advance']")).not.toBeNull();
    });

    const calendarDates = (view: Awaited<ReturnType<typeof open>>) =>
        view.rows().map((row) => /\d{1,2} [a-z]{3} \d{4}/.exec(row.textContent)?.[0]);

    it.each([
        ["NEXT", ["18 ene 2027", "18 feb 2027", "18 mar 2027"], "2027-01-18"],
        ["CLOSING", ["19 ene 2027", "19 feb 2027", "19 mar 2027"], "2027-01-19"],
        [null, ["18 ene 2027", "18 feb 2027", "18 mar 2027"], "2027-01-18"],
    ] as const)("con ciclo %s el calendario sigue la apertura de cada ciclo", async (cycle, dates, next) => {
        const view = await open();
        await view.load(
            purchase({ totalInstallments: 3, remainingInstallments: 3, nextChargeDate: next }),
            creditAccount({ id: CARD_ID, cutOffDay: 18, cutOffDayPurchaseCycle: cycle }),
        );
        expect(calendarDates(view)).toEqual(dates);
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

    it("si falla la tarjeta se muestra la compra, el calendario con la próxima fecha y un aviso", async () => {
        const view = await open();
        view.http.expectOne(`${API}/compras-plazos/${PURCHASE_ID}`).flush(purchase({ nextChargeDate: "2027-01-06" }));
        await settle(view.fixture);
        view.http
            .expectOne(`${API}/cuentas/${CARD_ID}`)
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(view.fixture);
        expect(query(view.el, "h1").textContent.trim()).toBe("Refrigerador");
        expect(view.rows()).toHaveLength(6);
        expect(view.text()).toContain("No pudimos cargar el corte de la tarjeta");
        expect(view.text()).toContain("Fechas previstas según el día de la compra");
        expect(view.text()).toContain("tu tarjeta");
    });

    it("tras adelantar se actualizan la compra y la tarjeta y la cifra resalta", async () => {
        const view = await open();
        await view.load(purchase());
        const remaining = () => query(view.el, "[role='group'] > div:nth-child(2) > span:nth-child(2)");
        expect(remaining().classList.contains("zx-value-flash")).toBe(false);
        query(view.el, "[data-testid='advance']").click();
        view.fixture.detectChanges();
        queryButton(view.el, "zx-advance-panel button[type='submit']").click();
        await settle(view.fixture);
        const updated = purchase({
            advancedInstallments: 1,
            remainingInstallments: 5,
            remainingDebtInCents: 250_000,
        });
        view.http.expectOne(`${API}/compras-plazos/${PURCHASE_ID}/adelantar`).flush(paymentResult(updated, 50_000));
        await settle(view.fixture);
        view.http.expectOne({ method: "GET", url: `${API}/cuentas/${CARD_ID}` }).flush(CARD);
        await settle(view.fixture);
        expect(view.metrics()[1]).toBe("Deuda restante $2,500.00");
        expect(view.metrics()[3]).toContain("Cubiertas 1 de 6");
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

describe("InstallmentDetailPageComponent: fecha de asiento", () => {
    const BASE = `${API}/compras-plazos/${PURCHASE_ID}`;
    const PREVIEW = `${BASE}/fecha-asiento/simular`;
    const CHANGE = `${BASE}/fecha-asiento`;
    type View = Awaited<ReturnType<typeof open>>;

    const change = (updated: InstallmentPurchase, patch: object = {}) => ({
        purchase: updated,
        changes: { moved: [], removed: [], created: [] },
        warnings: [],
        balanceInFavorInCents: 0,
        ...patch,
    });
    const active = () => purchase({ paidInstallments: 1, nextChargeDate: "2027-01-15" });
    const line = (view: View) => view.el.querySelector("[data-testid='posting-date']")?.textContent.trim();
    const button = (view: View, id: string) => view.el.querySelector<HTMLButtonElement>(`[data-testid='${id}']`);
    const input = (view: View) => query(view.el, "zx-posting-date-panel input") as HTMLInputElement;
    const changes = (view: View) =>
        [...view.el.querySelectorAll("[data-testid='posting-changes'] li")].map((item) => item.textContent.trim());

    async function click(view: View, id: string) {
        button(view, id)?.click();
        await settle(view.fixture);
    }
    async function pick(view: View, value: string) {
        const field = input(view);
        field.value = value;
        field.dispatchEvent(new Event("input"));
        await settle(view.fixture);
    }
    async function panel(current = active()) {
        const view = await open();
        await view.load(current);
        await click(view, "change-posting");
        return view;
    }
    async function reviewed(patch: object = {}, updated = purchase({ nextChargeDate: "2026-12-20" })) {
        const view = await panel();
        await pick(view, "2026-12-20");
        await click(view, "review-posting");
        view.http.expectOne(PREVIEW).flush(change(updated, patch));
        await settle(view.fixture);
        return view;
    }
    async function fail(view: View, url: string, status: number, code: string, details?: object[]) {
        view.http.expectOne(url).flush({ error: { code, message: "x", details } }, { status, statusText: "e" });
        await settle(view.fixture);
    }

    it.each([
        ["activa", purchase(), true],
        ["liquidada", settledPurchase(), true],
        ["cancelada", cancelledPurchase({ advancedInstallments: 0, partialPaidInCents: 0 }), false],
        ["adelantada", purchase({ advancedInstallments: 1 }), false],
        ["con abono", purchase({ partialPaidInCents: 100 }), false],
    ])("compra %s: muestra la fecha y ofrece corregir solo si procede", async (_name, current, editable) => {
        const view = await open();
        await view.load(current);
        expect(line(view)).toBe("Fecha de asiento: 6 dic 2026");
        expect(button(view, "change-posting") !== null).toBe(editable);
    });

    it("muestra la fecha asentada y el lector no la puede cambiar", async () => {
        const view = await open("READER");
        await view.load(purchase({ postedDate: "2026-12-09" }));
        expect(line(view)).toBe("Fecha de asiento: 9 dic 2026");
        expect(button(view, "change-posting")).toBeNull();
    });

    it("sin día de corte o sin tarjeta no muestra línea ni botón", async () => {
        const view = await open();
        await view.load(purchase(), creditAccount({ id: CARD_ID, cutOffDay: null }));
        expect(view.el.querySelector("zx-posting-date-panel")).toBeNull();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const failed = await open();
        failed.http.expectOne(BASE).flush(purchase());
        await settle(failed.fixture);
        await fail(failed, `${API}/cuentas/${CARD_ID}`, 500, "internal_server_error");
        expect(failed.el.querySelector("zx-posting-date-panel")).toBeNull();
        expect(button(failed, "change-posting")).toBeNull();
    });

    it("precarga el asiento, limita al rango de la compra y no revisa sin cambios o fuera de rango", async () => {
        const view = await panel();
        expect(input(view).value).toBe("2026-12-06");
        expect(input(view).getAttribute("min")).toBe("2026-11-06");
        expect(input(view).getAttribute("max")).toBe("2027-01-05");
        await click(view, "review-posting");
        await pick(view, "2027-01-06");
        expect(view.text()).toContain("La fecha de asiento debe estar entre 6 nov 2026 y 5 ene 2027.");
        await click(view, "review-posting");
        await pick(view, "");
        expect(view.text()).toContain("Escribe una fecha válida.");
        view.http.expectNone(PREVIEW);
    });

    it("revisar lista cada cambio, el próximo cargo y el aviso, sin guardar", async () => {
        const view = await reviewed({
            changes: {
                moved: [{ installmentNumber: 1, amountInCents: 50_000, from: "2026-12-06", to: "2026-12-07" }],
                removed: [{ installmentNumber: 2, amountInCents: 50_000, date: "2026-12-06" }],
                created: [{ installmentNumber: 3, amountInCents: 50_000, date: "2026-12-06" }],
            },
            warnings: ["CLOSED_STATEMENT_CHANGED"],
            balanceInFavorInCents: 2_500,
        });
        expect(changes(view)).toEqual([
            "Mensualidad 1 ($500.00): del 6 dic 2026 al 7 dic 2026.",
            "Mensualidad 2 ($500.00): se deshace el cargo del 6 dic 2026 y vuelve a reservado.",
            "Mensualidad 3 ($500.00): se carga con fecha 6 dic 2026.",
            "Próximo cargo: 20 dic 2026.",
        ]);
        expect(view.text()).toContain("Esto cambia los cargos de un estado de cuenta ya cerrado.");
        expect(view.text()).toContain("La tarjeta quedaría con $25.00 de saldo a favor.");
        expect(button(view, "save-posting")).not.toBeNull();
        view.http.expectNone(CHANGE);
        await pick(view, "2026-12-21");
        expect(button(view, "save-posting")).toBeNull();
        expect(changes(view)).toEqual([]);
    });

    it("una liquidada dice que vuelve a estar activa y una que se liquida lo dice", async () => {
        const view = await panel(settledPurchase());
        await pick(view, "2026-12-20");
        await click(view, "review-posting");
        view.http.expectOne(PREVIEW).flush(change(purchase({ nextChargeDate: "2026-12-20" })));
        await settle(view.fixture);
        expect(changes(view)).toEqual(["Próximo cargo: 20 dic 2026.", "La compra vuelve a estar activa."]);
        await pick(view, "2026-11-20");
        await click(view, "review-posting");
        view.http.expectOne(PREVIEW).flush(change(settledPurchase()));
        await settle(view.fixture);
        expect(changes(view)).toEqual(["La compra queda liquidada."]);
    });

    it("guardar envía la fecha una vez, bloquea lo demás y actualiza el detalle y la tarjeta", async () => {
        const view = await reviewed();
        await click(view, "save-posting");
        expect(button(view, "save-posting")?.textContent).toContain("Guardando…");
        expect(button(view, "advance")?.getAttribute("aria-disabled")).toBe("true");
        await click(view, "save-posting");
        expect(button(view, "close-posting")?.getAttribute("aria-disabled")).toBe("true");
        await click(view, "close-posting");
        expect(view.el.querySelector("zx-posting-date-panel form")).not.toBeNull();
        const request = view.http.expectOne({ method: "PUT", url: CHANGE });
        expect(request.request.body).toEqual({ postedDate: "2026-12-20" });
        request.flush(change(purchase({ postedDate: "2026-12-20", nextChargeDate: "2026-12-20" })));
        await settle(view.fixture);
        view.http.expectOne(`${API}/cuentas/${CARD_ID}`).flush(CARD);
        await settle(view.fixture);
        expect(view.toasts()).toContain("Fecha de asiento actualizada.");
        expect(view.el.querySelector("zx-posting-date-panel form")).toBeNull();
        expect(line(view)).toBe("Fecha de asiento: 20 dic 2026");
        expect(view.metrics()[3]).toContain("Cubiertas 0 de 6");
        expect(view.rows()[0]?.textContent).toContain("20 dic");
    });

    it("mientras revisa muestra el progreso y no repite la petición", async () => {
        const view = await panel();
        await pick(view, "2026-12-20");
        await click(view, "review-posting");
        expect(button(view, "review-posting")?.textContent).toContain("Revisando…");
        expect(input(view).disabled).toBe(true);
        await click(view, "review-posting");
        view.http.expectOne(PREVIEW);
    });

    it("un 400 en postedDate va al campo", async () => {
        const view = await panel();
        await pick(view, "2026-12-20");
        await click(view, "review-posting");
        await fail(view, PREVIEW, 400, "invalid_request", [{ field: "postedDate", message: "postedDate x" }]);
        expect(view.text()).toContain("La fecha de asiento debe estar entre 6 nov 2026 y 5 ene 2027.");
    });

    it("un 404 avisa y sale a la lista", async () => {
        const view = await reviewed();
        await click(view, "save-posting");
        await fail(view, CHANGE, 404, "not_found");
        expect(view.toasts()).toContain("Esta compra ya no existe.");
        await view.fixture.whenStable();
        expect(view.router.url).toBe("/movimientos?vista=plazos");
    });

    it("un 409 por mensualidades no identificables traduce el motivo y recarga la compra", async () => {
        const view = await reviewed();
        await click(view, "save-posting");
        await fail(view, CHANGE, 409, "conflict", [
            { field: "installmentPurchase", message: "the charged installments cannot be identified" },
        ]);
        view.http.expectOne({ method: "GET", url: BASE }).flush(active());
        await settle(view.fixture);
        view.http.expectOne(`${API}/cuentas/${CARD_ID}`).flush(CARD);
        await settle(view.fixture);
        expect(view.text()).toContain("No pudimos identificar las mensualidades cargadas de esta compra");
        expect(button(view, "review-posting")).not.toBeNull();
        expect(view.toasts()).toEqual([]);
    });

    it("un 409 por cancelada avisa el motivo y quita la acción", async () => {
        const view = await reviewed();
        await click(view, "save-posting");
        await fail(view, CHANGE, 409, "conflict", [
            { field: "installmentPurchase", message: "the purchase is cancelled" },
        ]);
        view.http.expectOne({ method: "GET", url: BASE }).flush(cancelledPurchase());
        await settle(view.fixture);
        view.http.expectOne(`${API}/cuentas/${CARD_ID}`).flush(CARD);
        await settle(view.fixture);
        expect(view.toasts()).toEqual(["La compra está cancelada: su fecha de asiento ya no se puede cambiar."]);
        expect(button(view, "change-posting")).toBeNull();
        expect(view.el.querySelector("zx-posting-date-panel form")).toBeNull();
    });

    it("un 409 por adelantos avisa el motivo y quita la acción", async () => {
        const view = await reviewed();
        await click(view, "save-posting");
        await fail(view, CHANGE, 409, "conflict", [
            { field: "installmentPurchase", message: "the purchase has advanced installments" },
        ]);
        view.http.expectOne({ method: "GET", url: BASE }).flush(advancedPurchase());
        await settle(view.fixture);
        view.http.expectOne(`${API}/cuentas/${CARD_ID}`).flush(CARD);
        await settle(view.fixture);
        expect(view.toasts()).toEqual([
            "La compra tiene mensualidades adelantadas: su fecha de asiento ya no se puede cambiar.",
        ]);
        expect(button(view, "change-posting")).toBeNull();
    });

    it("un error de red o 5xx conserva la fecha y permite reintentar", async () => {
        const view = await panel();
        await pick(view, "2026-12-20");
        await click(view, "review-posting");
        view.http.expectOne(PREVIEW).error(new ProgressEvent("error"));
        await settle(view.fixture);
        expect(view.text()).toContain("No hay conexión con el servidor. Revisa tu red.");
        expect(input(view).value).toBe("2026-12-20");
        await click(view, "review-posting");
        await fail(view, PREVIEW, 500, "internal_server_error");
        expect(view.text()).toContain("Algo salió mal de nuestro lado.");
        await click(view, "review-posting");
        view.http.expectOne(PREVIEW);
    });
});

describe("InstallmentDetailPageComponent: categoría y edición", () => {
    const BASE = `${API}/compras-plazos/${PURCHASE_ID}`;
    const categoryLine = (el: HTMLElement) =>
        el.querySelector("[data-testid='purchase-category'] span:last-child")?.textContent.trim() ?? null;

    it.each([
        ["GROCERIES", "Supermercado"],
        [ARCHIVED_ID, "Vieja (archivada)"],
        [null, "Sin categoría"],
        ["d0000000-0000-4000-8000-000000000999", null],
    ])("categoría %s se muestra como %s", async (id, label) => {
        const view = await open();
        await view.load(purchase({ category: id }));
        expect(categoryLine(view.el)).toBe(label);
        expect(view.text()).not.toContain("d0000000");
    });

    it("con la categoría elegida pinta su icono", async () => {
        const view = await open();
        await view.load(purchase({ category: "RENT" }));
        const line = query(view.el, "[data-testid='purchase-category']");
        expect(line.querySelector("[aria-hidden='true']")?.textContent.trim()).toBe("home");
    });

    it("mientras no llega la lista no muestra nada de la categoría", async () => {
        const view = await open("MEMBER", undefined, undefined, "pending");
        await view.load(purchase({ category: "RENT" }));
        expect(view.el.querySelector("[data-testid='purchase-category']")).toBeNull();
        view.http.expectOne(CATEGORIES_URL).flush(PERSONAL);
        await settle(view.fixture);
        expect(categoryLine(view.el)).toBe("Renta");
    });

    it.each([
        ["activa", purchase()],
        ["liquidada", settledPurchase()],
        ["cancelada", cancelledPurchase()],
    ])("compra %s: quien puede escribir ve «Editar compra», que abre el modal", async (_name, current) => {
        const view = await open();
        await view.load(current);
        const edit = query(view.el, "[data-testid='edit-purchase']");
        expect(edit.textContent).toContain("Editar compra");
        expect(edit.getAttribute("href")).toBe(`/tarjetas/${PURCHASE_ID}(modal:compras/${PURCHASE_ID}/editar)`);
    });

    it("un lector no ve «Editar compra»", async () => {
        const view = await open("READER");
        await view.load(purchase());
        expect(view.el.querySelector("[data-testid='edit-purchase']")).toBeNull();
    });

    async function eventRound(view: Awaited<ReturnType<typeof open>>, emit: () => void) {
        vi.useFakeTimers();
        emit();
        vi.advanceTimersByTime(LIVE_COALESCE_MS);
        vi.useRealTimers();
        await settle(view.fixture);
    }

    it.each(["installmentUpdated", "installmentRescheduled"] as const)(
        "%s relee la compra sin esqueleto y actualiza las cifras",
        async (name) => {
            const view = await open();
            await view.load(purchase());
            await eventRound(view, () => {
                view.messages$.next(REAL_MESSAGES[name]);
            });
            expect(view.el.querySelector("zx-installment-detail-skeleton")).toBeNull();
            view.http.expectOne(BASE).flush(purchase({ description: "Lavadora" }));
            await settle(view.fixture);
            expect(query(view.el, "h1").textContent.trim()).toBe("Lavadora");
            view.http.expectOne(`${API}/cuentas/${CARD_ID}`).flush(CARD);
            expect(view.toasts()).toEqual([]);
        },
    );

    it("sin cambios la relectura no descarta el panel abierto ni su revisión", async () => {
        const view = await open();
        await view.load(purchase());
        query(view.el, "[data-testid='change-posting']").click();
        await settle(view.fixture);
        await eventRound(view, () => {
            view.resynced$.next();
        });
        view.http.expectOne(BASE).flush(purchase());
        await settle(view.fixture);
        expect(view.el.querySelector("zx-posting-date-panel form")).not.toBeNull();
        view.http.expectNone(`${API}/cuentas/${CARD_ID}`);
    });

    it("al guardar desde el modal relee la compra", async () => {
        const view = await open();
        await view.load(purchase());
        TestBed.inject(ModalOutcome).emit({ type: "purchase-updated", id: PURCHASE_ID });
        view.http.expectOne(BASE).flush(purchase({ category: "RENT" }));
        await settle(view.fixture);
        expect(categoryLine(view.el)).toBe("Renta");
        view.http.expectOne(`${API}/cuentas/${CARD_ID}`).flush(CARD);
    });

    it("si la relectura responde 404 muestra que ya no existe", async () => {
        const view = await open();
        await view.load(purchase());
        await eventRound(view, () => {
            view.messages$.next(REAL_MESSAGES.installmentUpdated);
        });
        view.http
            .expectOne(BASE)
            .flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "e" });
        await settle(view.fixture);
        expect(view.el.querySelector("zx-error-state")).not.toBeNull();
    });

    it.each([
        ["simular", "review-posting", `${BASE}/fecha-asiento/simular`],
        ["guardar", "save-posting", `${BASE}/fecha-asiento`],
    ])("un 422 category_archived al %s la fecha lo explica y enlaza a «Editar compra»", async (_name, step, url) => {
        const view = await open();
        await view.load(purchase({ paidInstallments: 1, nextChargeDate: "2027-01-15" }));
        query(view.el, "[data-testid='change-posting']").click();
        await settle(view.fixture);
        const input = query(view.el, "zx-posting-date-panel input") as HTMLInputElement;
        input.value = "2026-12-20";
        input.dispatchEvent(new Event("input"));
        await settle(view.fixture);
        query(view.el, "[data-testid='review-posting']").click();
        await settle(view.fixture);
        if (step === "save-posting") {
            view.http.expectOne(`${BASE}/fecha-asiento/simular`).flush({
                purchase: purchase(),
                changes: { moved: [], removed: [], created: [] },
                warnings: [],
                balanceInFavorInCents: 0,
            });
            await settle(view.fixture);
            query(view.el, "[data-testid='save-posting']").click();
            await settle(view.fixture);
        }
        view.http.expectOne(url).flush(
            {
                error: {
                    code: "unprocessable_entity",
                    message: "x",
                    details: [{ field: "category", reason: "category_archived", message: "x" }],
                },
            },
            { status: 422, statusText: "e" },
        );
        await settle(view.fixture);
        expect(view.text()).toContain(
            "La compra volvería a estar activa y su categoría está archivada. Cambia o quita la categoría en «Editar compra» y vuelve a intentarlo.",
        );
        expect(query(view.el, "[data-testid='edit-from-posting']").getAttribute("href")).toBe(
            `/tarjetas/${PURCHASE_ID}(modal:compras/${PURCHASE_ID}/editar)`,
        );
        expect(view.el.querySelector("[data-testid='save-posting']")).toBeNull();
    });

    it("un 422 unknown_category de la fecha usa el texto de categoría", async () => {
        const view = await open();
        await view.load(purchase());
        query(view.el, "[data-testid='change-posting']").click();
        await settle(view.fixture);
        const input = query(view.el, "zx-posting-date-panel input") as HTMLInputElement;
        input.value = "2026-12-20";
        input.dispatchEvent(new Event("input"));
        await settle(view.fixture);
        query(view.el, "[data-testid='review-posting']").click();
        await settle(view.fixture);
        view.http.expectOne(`${BASE}/fecha-asiento/simular`).flush(
            {
                error: {
                    code: "unprocessable_entity",
                    message: "x",
                    details: [{ field: "category", reason: "unknown_category", message: "x" }],
                },
            },
            { status: 422, statusText: "e" },
        );
        await settle(view.fixture);
        expect(view.text()).toContain("La categoría ya no existe. Elige otra.");
    });
});
