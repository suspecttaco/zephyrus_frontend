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
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import {
    agua,
    DEBITO_ID,
    gimnasio,
    INTERNET_ID,
    occurrencePage,
    payment,
    paymentPage,
    VISA_ID,
} from "./recurring-fixtures";
import type { RecurringPayment, RecurringPaymentPage } from "./recurring-model";
import { RecurringListPageComponent } from "./recurring-list-page.component";
import { API, failure, found, MX, settle, TODAY_NOW } from "./recurring-testing";

const VISA = creditAccount({ id: VISA_ID, name: "Visa" });
const DEBITO = account({ id: DEBITO_ID, name: "Nómina" });

interface Options {
    role?: GlobalRole;
    confirm?: boolean;
}

async function open(url = "/pagos-recurrentes", options: Options = {}) {
    const confirm = vi.fn().mockResolvedValue(options.confirm ?? true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "pagos-recurrentes", component: RecurringListPageComponent },
                { path: "pagos-recurrentes/:id", children: [] },
                { path: "pagos-recurrentes/:id/:accion", children: [] },
                { path: "cortes/:id", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), role: signal(options.role ?? "MEMBER") },
            },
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
        confirm,
        router: TestBed.inject(Router),
        text: () => el.textContent.replace(/\s+/g, " "),
        listReq: (match: (params: URLSearchParams) => boolean = () => true) =>
            http.expectOne(
                (req) => req.url === `${API}/pagos-recurrentes` && match(new URLSearchParams(req.params.toString())),
            ),
        accountsReq: () => http.expectOne(`${API}/accounts`),
        overdueReq: () => http.expectOne((req) => req.url === `${API}/pagos-recurrentes/ocurrencias`),
        async load(
            payments: RecurringPayment[] = [payment(), agua()],
            accounts: Account[] = [VISA, DEBITO],
            extra: Partial<RecurringPaymentPage> = {},
        ) {
            view.listReq().flush(paymentPage(payments, extra));
            view.accountsReq().flush(accounts);
            view.overdueReq().flush(occurrencePage([]));
            await settle(harness.fixture);
        },
        cards: () => [...el.querySelectorAll("zx-recurring-card")] as HTMLElement[],
        link: (root: ParentNode, name: string) =>
            [...root.querySelectorAll("a")].find((a) => spacedText(a).startsWith(name)),
        chip: (name: string) =>
            [...el.querySelectorAll<HTMLButtonElement>("zx-chip-group button")].find(
                (button) => button.textContent.trim() === name,
            ),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("RecurringListPageComponent: lista de pagos (R2)", () => {
    it("pinta una tarjeta con el sondeo: monto, frecuencia, cuenta, categoría, próxima fecha, insignia y demora", async () => {
        const view = await open();
        await view.load();
        expect(query(view.el, "h1").textContent.trim()).toBe("Pagos recurrentes");
        const [internet, water] = view.cards();
        const text = spacedText(internet);
        expect(text).toContain("Internet");
        expect(text).toContain("$599.00");
        expect(text).toContain("El día 12 de cada mes");
        expect(text).toContain("Visa");
        expect(text).toContain("Servicios");
        expect(text).toContain("Próximo pago: 12 ene 2027");
        expect(text).toContain("En 29 días");
        expect(text).toContain("Se asienta 4 días después");
        const waterText = spacedText(water);
        expect(waterText).toContain("Nómina");
        expect(waterText).toContain("En 6 días");
        expect(waterText).not.toContain("Se asienta");
    });

    it("la urgencia es de aviso a 3 días o menos y neutra después", async () => {
        const view = await open();
        await view.load([
            payment({ nextDueDate: "2026-12-17" }),
            agua({ nextDueDate: "2026-12-18" }),
            payment({ id: "a", nextDueDate: "2026-12-14" }),
        ]);
        const badges = view.cards().map((card) => [...card.querySelectorAll("zx-badge")].map((b) => b as HTMLElement));
        expect(badges[0][0].textContent.trim()).toBe("En 3 días");
        expect(badges[0][0].className).toContain("bg-warning-container");
        expect(badges[1][0].textContent.trim()).toBe("En 4 días");
        expect(badges[1][0].className).toContain("bg-surface-container ");
        expect(badges[2][0].textContent.trim()).toBe("Hoy");
    });

    it("la consulta usa limit 20, orden por nombre y sin filtros por omisión", async () => {
        const view = await open();
        const req = view.listReq();
        expect(req.request.params.get("limit")).toBe("20");
        expect(req.request.params.get("page")).toBe("1");
        expect(req.request.params.get("sortBy")).toBe("name");
        expect(req.request.params.get("order")).toBe("asc");
        expect(req.request.params.has("frequency")).toBe(false);
        req.flush(paymentPage([payment()]));
        view.accountsReq().flush([VISA]);
        view.overdueReq().flush(occurrencePage([]));
    });

    it("los filtros de la URL viajan en la consulta", async () => {
        const view = await open(
            `/pagos-recurrentes?frecuencia=WEEKLY&cuenta=${VISA_ID}&categoria=RENT&orden=monto&pagina=2`,
        );
        const req = view.listReq();
        expect(Object.fromEntries(req.request.params.keys().map((key) => [key, req.request.params.get(key)]))).toEqual({
            page: "2",
            limit: "20",
            sortBy: "amountInCents",
            order: "desc",
            frequency: "WEEKLY",
            accountId: VISA_ID,
            category: "RENT",
        });
        req.flush(paymentPage([gimnasio()], { page: 2, totalPages: 2, total: 21 }));
        view.accountsReq().flush([VISA]);
        view.overdueReq().flush(occurrencePage([]));
    });

    it("«Ver detalle», «Confirmar» y «Editar» enlazan con la próxima ocurrencia y el origen", async () => {
        const view = await open();
        await view.load();
        const card = view.cards()[0];
        expect(view.link(card, "Ver detalle")?.getAttribute("href")).toBe(`/pagos-recurrentes/${INTERNET_ID}`);
        expect(view.link(card, "Confirmar")?.getAttribute("href")).toBe(
            `/pagos-recurrentes/${INTERNET_ID}/confirmar?ocurrencia=2027-01-12&origen=pagos`,
        );
        expect(view.link(card, "Editar")?.getAttribute("href")).toBe(`/pagos-recurrentes/${INTERNET_ID}/editar`);
    });

    it("«Nuevo pago recurrente» lleva a /nuevo y con 100 pagos queda inactivo con la leyenda", async () => {
        const view = await open();
        await view.load();
        expect(view.link(view.el, "Nuevo pago recurrente")?.getAttribute("href")).toBe("/pagos-recurrentes/nuevo");
        expect(view.el.querySelector("[data-testid='limit-legend']")).toBeNull();

        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const full = await open();
        await full.load([payment()], [VISA], { total: 100, totalPages: 5 });
        const button = query(full.el, "[data-testid='new-payment']");
        expect(button.tagName).toBe("BUTTON");
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect(query(full.el, "[data-testid='limit-legend']").textContent.trim()).toBe(
            "Llegaste al máximo de 100 pagos recurrentes",
        );
    });

    it("con 99 pagos el botón sigue activo", async () => {
        const view = await open();
        await view.load([payment()], [VISA], { total: 99, totalPages: 5 });
        expect(query(view.el, "[data-testid='new-payment']").tagName).toBe("A");
    });

    it("un lector ve la lista y el detalle pero no «Nuevo», «Confirmar», «Editar» ni «Dar de baja»", async () => {
        const view = await open("/pagos-recurrentes", { role: "READER" });
        await view.load();
        expect(view.link(view.el, "Nuevo pago recurrente")).toBeUndefined();
        const card = view.cards()[0];
        expect(view.link(card, "Ver detalle")).toBeDefined();
        expect(view.link(card, "Confirmar")).toBeUndefined();
        expect(view.link(card, "Editar")).toBeUndefined();
        expect([...card.querySelectorAll("button")].some((b) => b.textContent.includes("Dar de baja"))).toBe(false);
    });
});

describe("RecurringListPageComponent: estados (R3)", () => {
    it("muestra un esqueleto accesible mientras carga", async () => {
        const view = await open();
        const skeleton = query(view.el, "zx-skeleton");
        expect(skeleton.getAttribute("role")).toBe("status");
        expect(skeleton.textContent).toContain("Cargando…");
        view.listReq().flush(paymentPage([]));
        view.accountsReq().flush([]);
        view.overdueReq().flush(occurrencePage([]));
    });

    it("sin pagos: vacío con la acción de alta para quien escribe y solo texto para un lector", async () => {
        const writer = await open();
        await writer.load([], [VISA]);
        expect(writer.text()).toContain("Aún no tienes pagos recurrentes");
        expect(writer.link(query(writer.el, "zx-empty-state"), "Nuevo pago recurrente")).toBeDefined();
        document.body.replaceChildren();
        TestBed.resetTestingModule();

        const reader = await open("/pagos-recurrentes", { role: "READER" });
        await reader.load([], [VISA]);
        expect(reader.text()).toContain("Cuando haya pagos recurrentes, aparecerán aquí.");
        expect(reader.el.querySelector("zx-empty-state a")).toBeNull();
    });

    it("sin resultados por filtros: vacío filtrado y «Limpiar filtros» vuelve a la lista completa", async () => {
        const view = await open("/pagos-recurrentes?frecuencia=YEARLY&orden=monto");
        await view.load([], [VISA]);
        expect(view.text()).toContain("Ningún pago coincide con los filtros");
        const clear = [...query(view.el, "zx-empty-state").querySelectorAll("button")].find((b) =>
            b.textContent.includes("Limpiar filtros"),
        );
        clear?.click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe("/pagos-recurrentes");
        view.listReq((params) => !params.has("frequency") && params.get("sortBy") === "name").flush(
            paymentPage([payment()]),
        );
        await settle(view.harness.fixture);
        expect(view.cards()).toHaveLength(1);
    });

    it("un error 500 muestra el estado de error y «Reintentar» repite una sola petición", async () => {
        const view = await open();
        const err = failure(500, "unexpected_error");
        view.listReq().flush(err.body, err.init);
        view.accountsReq().flush([VISA]);
        view.overdueReq().flush(occurrencePage([]));
        await settle(view.harness.fixture);
        expect(view.el.querySelector("zx-error-state")).not.toBeNull();
        const retry = [...view.el.querySelectorAll("zx-error-state button")].find((b) =>
            b.textContent.includes("Reintentar"),
        ) as HTMLButtonElement;
        retry.click();
        await settle(view.harness.fixture);
        const retried = view.http.match((req) => req.url === `${API}/pagos-recurrentes`);
        expect(retried).toHaveLength(1);
        retried[0].flush(paymentPage([payment()]));
        await settle(view.harness.fixture);
        expect(view.cards()).toHaveLength(1);
    });

    it("si fallan solo las cuentas la lista sigue con «Cuenta no disponible» y un aviso con reintento", async () => {
        const view = await open();
        view.listReq().flush(paymentPage([payment()]));
        const err = failure(500, "unexpected_error");
        view.accountsReq().flush(err.body, err.init);
        view.overdueReq().flush(occurrencePage([]));
        await settle(view.harness.fixture);
        expect(spacedText(view.cards()[0])).toContain("Cuenta no disponible");
        const alert = query(view.el, "zx-alert");
        expect(alert.textContent).toContain("No pudimos cargar tus cuentas");
        query(alert, "button").click();
        await settle(view.harness.fixture);
        view.accountsReq().flush([VISA]);
        await settle(view.harness.fixture);
        expect(spacedText(view.cards()[0])).toContain("Visa");
        expect(view.el.querySelector("zx-alert")).toBeNull();
    });

    it("una página mayor que totalPages se corrige a la última", async () => {
        const view = await open("/pagos-recurrentes?pagina=9");
        view.listReq((params) => params.get("page") === "9").flush(
            paymentPage([], { page: 9, totalPages: 2, total: 21 }),
        );
        view.accountsReq().flush([VISA]);
        view.overdueReq().flush(occurrencePage([]));
        await settle(view.harness.fixture);
        expect(view.router.url).toBe("/pagos-recurrentes?pagina=2");
        view.listReq((params) => params.get("page") === "2").flush(
            paymentPage([payment()], { page: 2, totalPages: 2, total: 21 }),
        );
        await settle(view.harness.fixture);
        expect(view.cards()).toHaveLength(1);
    });

    it("una respuesta tardía de un filtro anterior se descarta", async () => {
        const view = await open();
        await view.load([payment()]);
        await view.router.navigateByUrl("/pagos-recurrentes?frecuencia=WEEKLY");
        await settle(view.harness.fixture);
        const stale = view.listReq((params) => params.get("frequency") === "WEEKLY");
        await view.router.navigateByUrl("/pagos-recurrentes?frecuencia=YEARLY");
        await settle(view.harness.fixture);
        const current = view.listReq((params) => params.get("frequency") === "YEARLY");
        current.flush(paymentPage([agua({ name: "Anual vigente" })]));
        await settle(view.harness.fixture);
        stale.flush(paymentPage([agua({ name: "Semanal tardío" })]));
        await settle(view.harness.fixture);
        expect(view.text()).toContain("Anual vigente");
        expect(view.text()).not.toContain("Semanal tardío");
    });
});

describe("RecurringListPageComponent: filtros y paginación en la URL", () => {
    it("elegir una frecuencia cambia la URL y reinicia la página", async () => {
        const view = await open("/pagos-recurrentes?pagina=2");
        await view.load([payment()], [VISA], { page: 2, totalPages: 3, total: 41 });
        view.chip("Semanal")?.click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe("/pagos-recurrentes?frecuencia=WEEKLY");
        view.listReq((params) => params.get("frequency") === "WEEKLY" && params.get("page") === "1").flush(
            paymentPage([gimnasio()]),
        );
        await settle(view.harness.fixture);
        expect(view.chip("Semanal")?.getAttribute("aria-pressed")).toBe("true");
    });

    it("«Más filtros» muestra cuenta, categoría y orden, y el orden cambia la URL", async () => {
        const view = await open();
        await view.load();
        const toggle = found(
            [...view.el.querySelectorAll("button")].find((b) => b.textContent.includes("Más filtros")),
        );
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        toggle.click();
        await settle(view.harness.fixture);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        const selects = [...view.el.querySelectorAll<HTMLSelectElement>("zx-recurring-filters select")];
        expect(selects).toHaveLength(3);
        const sort = selects[2];
        sort.value = "monto";
        sort.dispatchEvent(new Event("change"));
        await settle(view.harness.fixture);
        expect(view.router.url).toBe("/pagos-recurrentes?orden=monto");
    });

    it("la paginación usa zx-pagination y cambia pagina en la URL", async () => {
        const view = await open();
        await view.load([payment()], [VISA], { totalPages: 3, total: 41 });
        const next = [...view.el.querySelectorAll<HTMLButtonElement>("zx-pagination button")].find((b) =>
            b.textContent.includes("Siguiente"),
        );
        next?.click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe("/pagos-recurrentes?pagina=2");
        view.listReq((params) => params.get("page") === "2").flush(
            paymentPage([agua()], { page: 2, totalPages: 3, total: 41 }),
        );
        await settle(view.harness.fixture);
    });
});

describe("RecurringListPageComponent: pestañas (R4)", () => {
    it("la barra «Subsecciones de pagos» tiene Pagos recurrentes activa y enlaza a /cortes", async () => {
        const view = await open();
        await view.load();
        const bar = query(view.el, "[data-testid='payments-tabs-bar']");
        expect(query(bar, "[aria-selected='true']").textContent.trim()).toBe("Pagos recurrentes");
        expect(query(bar, "a[href='/cortes']").textContent.trim()).toBe("Cortes y pagos");
        expect(query(view.el, "#payments-panel").getAttribute("role")).toBe("tabpanel");
    });

    it("usa roles de pestañas con aria-selected y aria-controls, y el panel inactivo queda oculto", async () => {
        const view = await open();
        await view.load();
        const tabs = [...view.el.querySelectorAll<HTMLElement>("zx-tabs [role='tab']")];
        expect(tabs.map((tab) => tab.textContent.trim())).toEqual(["Pagos", "Calendario"]);
        expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false"]);
        expect(tabs.map((tab) => tab.getAttribute("aria-controls"))).toEqual([
            "recurring-panel-pagos",
            "recurring-panel-calendario",
        ]);
        expect(query(view.el, "#recurring-panel-pagos").hidden).toBe(false);
        expect(query(view.el, "#recurring-panel-calendario").hidden).toBe(true);
        expect(query(view.el, "#recurring-panel-calendario").getAttribute("role")).toBe("tabpanel");
    });

    it("con «Pagos» activo no se piden las ocurrencias del calendario ni la lectura de pagos extra", async () => {
        const view = await open();
        await view.load();
        view.http.expectNone(
            (req) =>
                req.url === `${API}/pagos-recurrentes/ocurrencias` && req.params.get("from")?.endsWith("-01") === true,
        );
        view.http.expectNone((req) => req.url === `${API}/pagos-recurrentes` && req.params.get("limit") === "100");
    });

    it("una vista inválida cae en «Pagos»", async () => {
        const view = await open("/pagos-recurrentes?vista=otra");
        await view.load();
        expect(query(view.el, "#recurring-panel-pagos").hidden).toBe(false);
    });

    it("cambiar a «Calendario» conserva mes y estado y reinicia la página", async () => {
        const view = await open("/pagos-recurrentes?mes=2027-02&estado=pendientes&pagina=3");
        await view.load([payment()], [VISA], { page: 3, totalPages: 3, total: 41 });
        const calendar = [...view.el.querySelectorAll<HTMLButtonElement>("zx-tabs [role='tab']")][1];
        calendar.click();
        await settle(view.harness.fixture);
        expect(Object.fromEntries(new URL(view.router.url, "http://x").searchParams)).toEqual({
            vista: "calendario",
            mes: "2027-02",
            estado: "pendientes",
        });
        expect(query(view.el, "#recurring-panel-calendario").hidden).toBe(false);
        expect(query(view.el, "#recurring-panel-pagos").hidden).toBe(true);
        const req = view.http.expectOne(
            (r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.get("from") === "2027-02-01",
        );
        expect(req.request.params.get("to")).toBe("2027-03-01");
        req.flush(occurrencePage([]));
        view.http
            .match((r) => r.url === `${API}/pagos-recurrentes` && r.params.get("limit") === "100")
            .forEach((r) => {
                r.flush(paymentPage([]));
            });
    });
});

describe("RecurringListPageComponent: baja desde la lista (R9, R18)", () => {
    it("tras aceptar el diálogo envía un solo DELETE, avisa y la fila sale animada", async () => {
        const view = await open();
        await view.load();
        const remove = [...view.cards()[0].querySelectorAll("button")].find((b) =>
            b.textContent.includes("Dar de baja"),
        );
        remove?.click();
        remove?.click();
        await settle(view.harness.fixture);
        expect(view.confirm).toHaveBeenCalledTimes(1);
        const req = view.http.expectOne({ method: "DELETE", url: `${API}/pagos-recurrentes/${INTERNET_ID}` });
        req.flush(null, { status: 204, statusText: "No Content" });
        await settle(view.harness.fixture);
        expect(view.toasts()).toEqual(["Pago recurrente dado de baja"]);
        expect(view.cards()).toHaveLength(1);
        expect(spacedText(view.cards()[0])).toContain("Agua");
    });

    it("con 500 el pago se queda y se avisa", async () => {
        const view = await open();
        await view.load();
        const remove = [...view.cards()[0].querySelectorAll("button")].find((b) =>
            b.textContent.includes("Dar de baja"),
        );
        remove?.click();
        await settle(view.harness.fixture);
        const err = failure(500, "unexpected_error");
        view.http
            .expectOne({ method: "DELETE", url: `${API}/pagos-recurrentes/${INTERNET_ID}` })
            .flush(err.body, err.init);
        await settle(view.harness.fixture);
        expect(view.cards()).toHaveLength(2);
        expect(view.toasts()).toHaveLength(1);
    });

    it("cancelar el diálogo no envía nada", async () => {
        const view = await open("/pagos-recurrentes", { confirm: false });
        await view.load();
        const remove = [...view.cards()[0].querySelectorAll("button")].find((b) =>
            b.textContent.includes("Dar de baja"),
        );
        remove?.click();
        await settle(view.harness.fixture);
        view.http.expectNone({ method: "DELETE", url: `${API}/pagos-recurrentes/${INTERNET_ID}` });
        expect(view.cards()).toHaveLength(2);
    });
});

describe("RecurringListPageComponent: movimiento y accesibilidad (R18, R19)", () => {
    it("las tarjetas entran escalonadas y el contenido con zx-content-in", async () => {
        const view = await open();
        await view.load();
        const items = [...view.el.querySelectorAll<HTMLElement>("ul[aria-label='Lista de pagos recurrentes'] > li")];
        expect(items.map((item) => item.classList.contains("zx-item-in"))).toEqual([true, true]);
        expect(items.map((item) => item.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
        expect(query(view.el, "ul[aria-label='Lista de pagos recurrentes']").classList.contains("zx-content-in")).toBe(
            true,
        );
    });

    it("la lista tiene nombre accesible y los enlaces de cada tarjeta nombran el pago", async () => {
        const view = await open();
        await view.load();
        expect(query(view.el, "ul[role='list']").getAttribute("aria-label")).toBe("Lista de pagos recurrentes");
        expect(spacedText(view.link(view.cards()[1], "Ver detalle") as HTMLElement)).toBe("Ver detalle Agua");
        expect(query(view.el, "[role='region']").getAttribute("aria-labelledby")).toBe("recurring-list-title");
    });
});
