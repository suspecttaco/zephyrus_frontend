import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { creditAccount } from "../account-fixtures";
import { confirmedOccurrence, INTERNET_ID, occurrence, occurrencePage, payment, VISA_ID } from "./recurring-fixtures";
import type { RecurringPayment } from "./recurring-model";
import { RecurringDetailPageComponent } from "./recurring-detail-page.component";
import { API, failure, found, MX, settle, TODAY_NOW } from "./recurring-testing";

async function open(url = `/pagos-recurrentes/${INTERNET_ID}`, role: GlobalRole = "MEMBER") {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "pagos-recurrentes", children: [] },
                { path: "pagos-recurrentes/:id", component: RecurringDetailPageComponent },
                { path: "pagos-recurrentes/:id/:accion", children: [] },
                { path: "cortes/:id", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal(role) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    const el = harness.fixture.nativeElement as HTMLElement;
    const view = {
        harness,
        http,
        el,
        router: TestBed.inject(Router),
        text: () => spacedText(el),
        getReq: () => http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` }),
        accountsReq: () => http.expectOne(`${API}/accounts`),
        occurrencesReq: () =>
            http.expectOne((r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.has("paymentId")),
        link: (name: string) => [...el.querySelectorAll("a")].find((a) => spacedText(a).startsWith(name)),
        async load(
            item: RecurringPayment = payment(),
            occurrences = occurrencePage([occurrence({ date: "2027-01-12" })]),
        ) {
            view.getReq().flush(item);
            view.accountsReq().flush([creditAccount({ id: VISA_ID, name: "Visa" })]);
            await settle(harness.fixture);
            view.occurrencesReq().flush(occurrences);
            await settle(harness.fixture);
        },
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("RecurringDetailPageComponent", () => {
    it("muestra el esqueleto y luego los datos del pago con su cuenta, categoría y demora", async () => {
        const v = await open();
        expect(v.el.querySelector("zx-skeleton")).not.toBeNull();
        await v.load();
        expect(query(v.el, "h1").textContent.trim()).toBe("Internet");
        const text = v.text();
        expect(text).toContain("El día 12 de cada mes");
        expect(text).toContain("$599.00");
        expect(text).toContain("12 ene 2027");
        expect(text).toContain("Visa");
        expect(text).toContain("Servicios");
        expect(text).toContain("Se asienta 4 días después");
        expect(text).toContain("En 29 días");
    });

    it("pide las ocurrencias de [hoy-90, +366 días) con paymentId y límite 20", async () => {
        const v = await open();
        v.getReq().flush(payment());
        v.accountsReq().flush([]);
        await settle(v.harness.fixture);
        const req = v.occurrencesReq();
        expect(req.request.params.get("from")).toBe("2026-09-15");
        expect(req.request.params.get("to")).toBe("2027-09-16");
        expect(req.request.params.get("paymentId")).toBe(INTERNET_ID);
        expect(req.request.params.get("limit")).toBe("20");
        req.flush(occurrencePage([]));
        await settle(v.harness.fixture);
        expect(v.text()).toContain("Este pago no tiene ocurrencias en el periodo consultado.");
    });

    it("las ocurrencias se agrupan por mes y sin enlace al propio pago", async () => {
        const v = await open();
        await v.load(
            payment(),
            occurrencePage([confirmedOccurrence({ date: "2026-11-12" }), occurrence({ date: "2027-01-12" })]),
        );
        const headings = [...v.el.querySelectorAll("[data-testid='day-heading']")].map((h) => spacedText(h));
        expect(headings).toEqual(["noviembre de 2026", "enero de 2027"]);
        const rows = v.el.querySelectorAll("[data-testid='occurrence-row']");
        expect(
            [...rows[0].querySelectorAll("a")].some(
                (a) => a.getAttribute("href") === `/pagos-recurrentes/${INTERNET_ID}`,
            ),
        ).toBe(false);
    });

    it("las acciones del detalle: «Confirmar próximo pago» con origen=detalle, «Editar» y «Dar de baja»", async () => {
        const v = await open();
        await v.load();
        expect(v.link("Confirmar próximo pago")?.getAttribute("href")).toBe(
            `/pagos-recurrentes/${INTERNET_ID}/confirmar?ocurrencia=2027-01-12&origen=detalle`,
        );
        expect(v.link("Editar")?.getAttribute("href")).toBe(`/pagos-recurrentes/${INTERNET_ID}/editar`);
        expect([...v.el.querySelectorAll("button")].some((b) => b.textContent.includes("Dar de baja"))).toBe(true);
    });

    it("un lector no ve acciones de escritura", async () => {
        const v = await open(undefined, "READER");
        await v.load();
        expect(v.link("Confirmar próximo pago")).toBeUndefined();
        expect(v.link("Editar")).toBeUndefined();
        expect(v.text()).not.toContain("Dar de baja");
    });

    it("«Dar de baja» tras confirmar envía DELETE, avisa y vuelve a la lista", async () => {
        const v = await open();
        await v.load();
        found([...v.el.querySelectorAll("button")].find((b) => b.textContent.includes("Dar de baja"))).click();
        await settle(v.harness.fixture);
        v.http
            .expectOne({ method: "DELETE", url: `${API}/pagos-recurrentes/${INTERNET_ID}` })
            .flush(null, { status: 204, statusText: "No Content" });
        await settle(v.harness.fixture);
        expect(v.router.url).toBe("/pagos-recurrentes");
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toEqual(["Pago recurrente dado de baja"]);
    });

    it("un id que no es UUID o un 404 muestran «No encontramos este pago» con la vuelta a la lista", async () => {
        const bad = await open("/pagos-recurrentes/abc");
        expect(bad.text()).toContain("No encontramos este pago");
        bad.http.expectNone(`${API}/pagos-recurrentes/abc`);
        expect(bad.link("Volver a pagos recurrentes")?.getAttribute("href")).toBe("/pagos-recurrentes");
        document.body.replaceChildren();
        TestBed.resetTestingModule();

        const missing = await open();
        const err = failure(404, "not_found");
        missing.getReq().flush(err.body, err.init);
        missing.accountsReq().flush([]);
        await settle(missing.harness.fixture);
        expect(missing.text()).toContain("No encontramos este pago");
    });

    it("un 500 al cargar el pago da el estado de error y «Reintentar» lo vuelve a pedir", async () => {
        const v = await open();
        const err = failure(500, "unexpected_error");
        v.getReq().flush(err.body, err.init);
        v.accountsReq().flush([]);
        await settle(v.harness.fixture);
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
        query(v.el, "zx-error-state button").click();
        await settle(v.harness.fixture);
        v.getReq().flush(payment());
        v.accountsReq().flush([]);
        await settle(v.harness.fixture);
        expect(query(v.el, "h1").textContent.trim()).toBe("Internet");
        v.occurrencesReq().flush(occurrencePage([]));
    });

    it("si fallan las cuentas el detalle sigue con «Cuenta no disponible»", async () => {
        const v = await open();
        v.getReq().flush(payment());
        const err = failure(500, "unexpected_error");
        v.accountsReq().flush(err.body, err.init);
        await settle(v.harness.fixture);
        expect(v.text()).toContain("Cuenta no disponible");
        v.occurrencesReq().flush(occurrencePage([]));
    });

    it("si fallan solo las ocurrencias el pago se queda y el error tiene reintento propio", async () => {
        const v = await open();
        v.getReq().flush(payment());
        v.accountsReq().flush([]);
        await settle(v.harness.fixture);
        const err = failure(500, "unexpected_error");
        v.occurrencesReq().flush(err.body, err.init);
        await settle(v.harness.fixture);
        expect(query(v.el, "h1").textContent.trim()).toBe("Internet");
        const retry = [...v.el.querySelectorAll("zx-error-state button")].find((b) =>
            b.textContent.includes("Reintentar"),
        );
        retry?.dispatchEvent(new Event("click"));
        await settle(v.harness.fixture);
        v.occurrencesReq().flush(occurrencePage([occurrence({ date: "2027-01-12" })]));
        await settle(v.harness.fixture);
        expect(v.el.querySelectorAll("[data-testid='occurrence-row']")).toHaveLength(1);
    });

    it("el filtro de estado va a la URL y filtra la página", async () => {
        const v = await open();
        await v.load(
            payment(),
            occurrencePage([confirmedOccurrence({ date: "2026-11-12" }), occurrence({ date: "2027-01-12" })]),
        );
        [...v.el.querySelectorAll<HTMLButtonElement>("zx-chip-group button")]
            .find((b) => b.textContent.trim() === "Confirmados")
            ?.click();
        await settle(v.harness.fixture);
        expect(v.router.url).toBe(`/pagos-recurrentes/${INTERNET_ID}?estado=confirmados`);
        expect(v.el.querySelectorAll("[data-testid='occurrence-row']")).toHaveLength(1);
    });
});
