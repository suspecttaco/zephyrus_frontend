import { realCategories } from "@app/testing/categories-stub";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { silenceCategories } from "@app/testing/categories-stub";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { BreakpointObserver } from "@angular/cdk/layout";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { of } from "rxjs";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import {
    ConfirmDialogService,
    HeaderContext,
    modalLink,
    ModalOutcome,
    NOW,
    TIME_ZONE,
    ToastService,
} from "@app/shared";
import { query, queryButton, spacedText } from "@app/testing/dom";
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
    phone?: boolean;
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
                useValue: { status: signal("authenticated"), user: () => null, role: signal(options.role ?? "MEMBER") },
            },
            { provide: ConfirmDialogService, useValue: { confirm } },
            {
                provide: BreakpointObserver,
                useValue: { observe: () => of({ matches: options.phone ?? false, breakpoints: {} }) },
            },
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
        accountsReq: () => http.expectOne(`${API}/cuentas`),
        async load(
            payments: RecurringPayment[] = [payment(), agua()],
            accounts: Account[] = [VISA, DEBITO],
            extra: Partial<RecurringPaymentPage> = {},
        ) {
            view.listReq().flush(paymentPage(payments, extra));
            view.accountsReq().flush(accounts);
            await settle(harness.fixture);
        },
        cards: () => [...el.querySelectorAll("zx-recurring-card")] as HTMLElement[],
        link: (root: ParentNode, name: string) =>
            [...root.querySelectorAll("a")].find((a) => spacedText(a).startsWith(name)),
        chip: (name: string) =>
            [...el.querySelectorAll<HTMLButtonElement>("zx-recurring-filters [aria-pressed]")].find(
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

    it("la urgencia es de aviso a 3 días o menos y neutra después, con las clases del diseño", async () => {
        const view = await open();
        await view.load([
            payment({ nextDueDate: "2026-12-17" }),
            agua({ nextDueDate: "2026-12-18" }),
            payment({ id: "a", nextDueDate: "2026-12-14" }),
        ]);
        const badges = view.cards().map((card) => query(card, "span.rounded-full"));
        expect(badges[0].textContent.trim()).toBe("En 3 días");
        expect(badges[0].className).toContain("bg-warning-container");
        expect(badges[1].textContent.trim()).toBe("En 4 días");
        expect(badges[1].className).toContain("bg-surface-container");
        expect(badges[1].className).toContain("text-on-surface-variant");
        expect(badges[2].textContent.trim()).toBe("Hoy");
        expect(badges[2].className).toContain("text-on-warning-container");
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
    });

    it("«Ver detalle» va al detalle y «Confirmar» y «Editar» abren su modal sobre la lista con la próxima ocurrencia", async () => {
        const view = await open();
        await view.load();
        const card = view.cards()[0];
        expect(view.link(card, "Ver detalle")?.getAttribute("href")).toBe(`/pagos-recurrentes/${INTERNET_ID}`);
        expect(view.link(card, "Confirmar")?.getAttribute("href")).toBe(
            `/pagos-recurrentes(modal:pago-recurrente/${INTERNET_ID}/confirmar;ocurrencia=2027-01-12)`,
        );
        expect(view.link(card, "Editar")?.getAttribute("href")).toBe(
            `/pagos-recurrentes(modal:pago-recurrente/${INTERNET_ID}/editar)`,
        );
    });

    it("«Nuevo pago recurrente» abre el modal sobre la lista y con 100 pagos no se bloquea ni muestra leyenda", async () => {
        const view = await open();
        await view.load();
        expect(view.link(view.el, "Nuevo pago recurrente")?.getAttribute("href")).toBe(
            "/pagos-recurrentes(modal:pago-recurrente/nuevo)",
        );

        document.body.replaceChildren();
        TestBed.resetTestingModule();
        silenceCategories();
        const full = await open();
        await full.load([payment()], [VISA], { total: 100, totalPages: 5 });
        expect(query(full.el, "[data-testid='new-payment']").tagName).toBe("A");
        expect(full.el.querySelector("[data-testid='limit-legend']")).toBeNull();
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
        const skeleton = query(view.el, "zx-recurring-skeleton");
        expect(skeleton.getAttribute("role")).toBe("status");
        expect(skeleton.textContent).toContain("Cargando…");
        view.listReq().flush(paymentPage([]));
        view.accountsReq().flush([]);
    });

    it("sin pagos: vacío con la acción de alta para quien escribe y solo texto para un lector", async () => {
        const writer = await open();
        await writer.load([], [VISA]);
        expect(writer.text()).toContain("Aún no tienes pagos recurrentes");
        expect(writer.link(query(writer.el, "zx-empty-state"), "Nuevo pago recurrente")).toBeDefined();
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        silenceCategories();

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

    it("la paginación de 20 en 20 usa el paginador de movimientos y cambia pagina en la URL", async () => {
        const view = await open();
        await view.load([payment()], [VISA], { totalPages: 3, total: 41 });
        expect(view.el.querySelector("zx-pagination")).toBeNull();
        expect(query(view.el, "[data-testid='payment-count']").textContent.trim()).toBe("41 pagos recurrentes");
        queryButton(view.el, "zx-movements-pager [data-testid='pager-next']").click();
        await settle(view.harness.fixture);
        expect(view.router.url).toBe("/pagos-recurrentes?pagina=2");
        view.listReq((params) => params.get("page") === "2").flush(
            paymentPage([agua()], { page: 2, totalPages: 3, total: 41 }),
        );
        await settle(view.harness.fixture);
    });

    it("con una sola página no hay paginador", async () => {
        const view = await open();
        await view.load();
        expect(view.el.querySelector("zx-movements-pager")).toBeNull();
    });
});

describe("RecurringListPageComponent: apertura, barra y selector de vista", () => {
    it("la tarjeta de apertura trae kicker, h1, subtítulo, acción y la barra «Subsecciones de pagos»", async () => {
        const view = await open();
        await view.load();
        const opening = query(view.el, "section");
        expect(spacedText(opening)).toContain("Pagos · Pagos periódicos");
        expect(query(opening, "h1").textContent.trim()).toBe("Pagos recurrentes");
        expect(spacedText(opening)).toContain(
            "Recordatorios de pagos que se repiten: confirmas cada uno cuando lo pagas.",
        );
        for (const name of ["rounded-lg", "border", "bg-surface", "p-gutter-lg", "sm:p-gutter-xl"]) {
            expect(opening.classList.contains(name), name).toBe(true);
        }
        expect(query(opening, "[data-testid='new-payment']").classList.contains("max-md:hidden")).toBe(true);
        const bar = query(opening, "[data-testid='payments-tabs-bar']");
        expect(query(bar, "[aria-selected='true']").textContent.trim()).toBe("Pagos recurrentes");
        expect(query(bar, "a[href='/cortes']").textContent.trim()).toBe("Cortes y pagos");
        expect(query(view.el, "#payments-panel").getAttribute("role")).toBe("tabpanel");
    });

    it("el selector «Pagos / Calendario» es un control de dos columnas con el activo marcado", async () => {
        const view = await open();
        await view.load();
        const nav = query(view.el, "[data-testid='recurring-views']");
        for (const name of ["flex", "border-b"]) {
            expect(nav.classList.contains(name), name).toBe(true);
        }
        const links = [...nav.querySelectorAll("a")];
        expect(links.map((link) => link.textContent.trim())).toEqual(["Pagos", "Calendario"]);
        expect(links.map((link) => link.getAttribute("aria-current"))).toEqual(["page", null]);
        expect(links[0].classList.contains("border-primary")).toBe(true);
        expect(links[0].classList.contains("min-h-11")).toBe(true);
        expect(links[1].getAttribute("href")).toBe("/pagos-recurrentes?vista=calendario");
    });

    it("una vista inválida cae en «Pagos» y no se pide el calendario ni la lectura de pagos extra", async () => {
        const view = await open("/pagos-recurrentes?vista=otra");
        await view.load();
        expect(query(view.el, "[data-testid='view-pagos']").getAttribute("aria-current")).toBe("page");
        view.http.expectNone(
            (req) =>
                req.url === `${API}/pagos-recurrentes/ocurrencias` && req.params.get("from")?.endsWith("-01") === true,
        );
        view.http.expectNone((req) => req.url === `${API}/pagos-recurrentes` && req.params.get("limit") === "100");
    });

    it("cambiar a «Calendario» conserva mes y estado, reinicia la página y pide el mes", async () => {
        const view = await open("/pagos-recurrentes?mes=2027-02&estado=pendientes&pagina=3");
        await view.load([payment()], [VISA], { page: 3, totalPages: 3, total: 41 });
        query(view.el, "[data-testid='view-calendario']").click();
        await settle(view.harness.fixture);
        expect(Object.fromEntries(new URL(view.router.url, "http://x").searchParams)).toEqual({
            vista: "calendario",
            mes: "2027-02",
            estado: "pendientes",
        });
        expect(view.el.querySelector("zx-recurring-filters")).toBeNull();
        expect(query(view.el, "[data-testid='view-calendario']").getAttribute("aria-current")).toBe("page");
        const req = view.http.expectOne(
            (r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.get("from") === "2027-02-01",
        );
        expect(req.request.params.get("to")).toBe("2027-03-01");
        expect(req.request.params.get("limit")).toBe("20");
        req.flush(occurrencePage([]));
        view.http
            .match((r) => r.url === `${API}/pagos-recurrentes` && r.params.get("limit") === "100")
            .forEach((r) => {
                r.flush(paymentPage([]));
            });
    });
});

describe("RecurringListPageComponent: chips de frecuencia y «Más filtros»", () => {
    it("los chips miden 44 px, marcan el activo con aria-pressed y «Más filtros» va en la misma fila", async () => {
        const view = await open("/pagos-recurrentes?frecuencia=MONTHLY");
        await view.load();
        const names = [...view.el.querySelectorAll("zx-recurring-filters [aria-pressed]")].map((button) =>
            button.textContent.trim(),
        );
        expect(names).toEqual(["Todas", "Semanal", "Mensual", "Anual"]);
        expect(view.chip("Mensual")?.getAttribute("aria-pressed")).toBe("true");
        expect(view.chip("Mensual")?.className).toContain("bg-primary");
        expect(view.chip("Todas")?.getAttribute("aria-pressed")).toBe("false");
        for (const name of ["Todas", "Semanal", "Mensual", "Anual"]) {
            expect(view.chip(name)?.classList.contains("min-h-11"), name).toBe(true);
            expect(view.chip(name)?.classList.contains("rounded-full"), name).toBe(true);
        }
        const more = query(view.el, "[data-testid='more-filters']");
        expect(more.classList.contains("text-primary")).toBe(true);
        expect(more.parentElement).toBe(view.chip("Todas")?.parentElement);
        expect(spacedText(more)).toBe("Más filtros");
    });

    it("no hay «Limpiar filtros» suelto: solo vive en el estado sin resultados", async () => {
        const view = await open("/pagos-recurrentes?frecuencia=WEEKLY");
        await view.load([gimnasio()]);
        expect(view.text()).not.toContain("Limpiar filtros");
    });
});

describe("RecurringListPageComponent: móvil", () => {
    it("conecta la cabecera con la flecha, el título y la acción «Nuevo pago», y la suelta al salir", async () => {
        const view = await open("/pagos-recurrentes", { phone: true });
        await view.load();
        const context = TestBed.inject(HeaderContext);
        const value = context.value();
        expect(value?.title).toBe("Pagos recurrentes");
        expect(value?.backLink).toBe("/cortes");
        expect(value?.action).toEqual({
            label: "Nuevo pago",
            icon: "add",
            link: modalLink("pago-recurrente", "nuevo"),
        });
        await view.router.navigateByUrl("/cortes/x");
        await settle(view.harness.fixture);
        expect(context.value()).toBeNull();
    });

    it("un lector no tiene acción en la cabecera", async () => {
        const view = await open("/pagos-recurrentes", { phone: true, role: "READER" });
        await view.load();
        expect(TestBed.inject(HeaderContext).value()?.action).toBeUndefined();
    });

    it("la tarjeta móvil trae título, insignia, importe, recuadro, «Confirmar» y «Ver detalle» y bajo el borde «Editar» y «Dar de baja»", async () => {
        const view = await open("/pagos-recurrentes", { phone: true });
        await view.load();
        const card = query(view.cards()[0], "article");
        for (const name of ["rounded-lg", "p-4", "shadow-sm", "gap-3.5"]) {
            expect(card.classList.contains(name), name).toBe(true);
        }
        const text = spacedText(card);
        expect(text).toContain("Internet");
        expect(text).toContain("En 29 días");
        expect(text).toContain("$599.00");
        expect(text).toContain("Cuenta · Categoría");
        expect(text).toContain("Visa · Servicios");
        expect(text).toContain("Próximo pago");
        expect(text).toContain("12 ene 2027");
        expect(text).toContain("Asiento");
        expect(text).toContain("Se asienta 4 días después");
        expect(spacedText(query(card, "[data-testid='card-confirm']"))).toContain("Confirmar");
        expect(spacedText(query(card, "[data-testid='card-detail']"))).toContain("Ver detalle");
        const footer = found(query(card, "[data-testid='card-edit']").parentElement);
        expect(footer.classList.contains("border-t")).toBe(true);
        expect(footer.classList.contains("justify-end")).toBe(true);
        expect(footer.textContent).toContain("Dar de baja");
        expect(card.querySelector(".font-mono")?.className).toContain("text-title-lg");
    });

    it("sin retraso de asiento la tarjeta móvil no pinta la fila «Asiento»", async () => {
        const view = await open("/pagos-recurrentes", { phone: true });
        await view.load([agua()]);
        expect(spacedText(view.cards()[0])).not.toContain("Asiento");
    });

    it("las insignias móviles distinguen hoy, la semana próxima y lo lejano", async () => {
        const view = await open("/pagos-recurrentes", { phone: true });
        await view.load([
            payment({ nextDueDate: "2026-12-14" }),
            agua({ nextDueDate: "2026-12-18" }),
            gimnasio({ nextDueDate: "2027-01-12" }),
        ]);
        const chips = view.cards().map((card) => query(card, "h3").nextElementSibling as HTMLElement);
        expect(chips[0].className).toContain("bg-secondary-container");
        expect(chips[1].className).toContain("bg-primary-container");
        expect(chips[2].className).toContain("bg-surface-container");
    });

    it("el selector va subrayado, los chips no traen «Más filtros» y el h1 solo es legible por lectores", async () => {
        const view = await open("/pagos-recurrentes", { phone: true });
        await view.load();
        const nav = query(view.el, "[data-testid='recurring-views']");
        expect(nav.classList.contains("border-b")).toBe(true);
        expect(nav.className).not.toContain("rounded");
        expect(query(nav, "[data-testid='view-pagos']").className).toContain("border-primary");
        expect(view.el.querySelector("[data-testid='more-filters']")).toBeNull();
        expect(view.chip("Anual")?.className).toContain("px-4");
        expect(query(view.el, "h1").classList.contains("max-md:sr-only")).toBe(true);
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

describe("RecurringListPageComponent: refresco por los modales", () => {
    it.each(["recurring-saved", "recurring-confirmed", "movement-removed"] as const)(
        "%s vuelve a pedir la lista",
        async (type) => {
            const view = await open();
            await view.load();
            TestBed.inject(ModalOutcome).emit({ type, id: INTERNET_ID });
            await settle(view.harness.fixture);
            view.listReq().flush(paymentPage([payment(), agua(), gimnasio()]));
            await settle(view.harness.fixture);
            expect(view.cards()).toHaveLength(3);
        },
    );

    it("recurring-removed quita la tarjeta sin volver a pedir la lista", async () => {
        const view = await open();
        await view.load();
        TestBed.inject(ModalOutcome).emit({ type: "recurring-removed", id: INTERNET_ID });
        await settle(view.harness.fixture);
        view.http.expectNone((req) => req.url === `${API}/pagos-recurrentes`);
        expect(view.cards()).toHaveLength(1);
        expect(query(view.el, "[data-testid='payment-count']").textContent.trim()).toBe("1 pago recurrente");
    });

    it("en el calendario los eventos del modal no piden la lista", async () => {
        const view = await open("/pagos-recurrentes?vista=calendario");
        await settle(view.harness.fixture);
        TestBed.inject(ModalOutcome).emit({ type: "recurring-saved", id: INTERNET_ID });
        await settle(view.harness.fixture);
        view.http.expectNone((req) => req.url === `${API}/pagos-recurrentes` && req.params.get("limit") === "20");
    });
});

describe("RecurringListPageComponent: movimiento y accesibilidad (R18, R19)", () => {
    it("las tarjetas entran escalonadas después del filtro y del encabezado", async () => {
        const view = await open();
        await view.load();
        const items = [...view.el.querySelectorAll<HTMLElement>("ul[aria-label='Lista de pagos recurrentes'] > li")];
        expect(items.map((item) => item.classList.contains("zx-item-in"))).toEqual([true, true]);
        expect(items.map((item) => item.style.getPropertyValue("--zx-index"))).toEqual(["2", "3"]);
        expect(query(view.el, "zx-recurring-filters").classList.contains("zx-item-in")).toBe(true);
    });

    it("la lista tiene nombre accesible y los enlaces de cada tarjeta nombran el pago", async () => {
        const view = await open();
        await view.load();
        expect(query(view.el, "ul[role='list']").getAttribute("aria-label")).toBe("Lista de pagos recurrentes");
        expect(spacedText(view.link(view.cards()[1], "Ver detalle") as HTMLElement)).toBe("Ver detalle Agua");
        expect(query(view.el, "section[role='region']").getAttribute("aria-labelledby")).toBe("recurring-list-title");
    });

    it("el encabezado «Tus pagos» lleva el conteo con aria-live", async () => {
        const view = await open();
        await view.load();
        const count = query(view.el, "[data-testid='payment-count']");
        expect(count.textContent.trim()).toBe("2 pagos recurrentes");
        expect(count.getAttribute("aria-live")).toBe("polite");
        expect(query(view.el, "#recurring-list-title").textContent.trim()).toBe("Tus pagos");
    });
});

describe("RecurringListPageComponent: categorías personales (F69 R17, R18)", () => {
    const PETS = ownCategoryId(1);

    it.each([
        [PETS, PETS],
        [ownCategoryId(9), null],
    ])("con categoria=%s espera a la lista y rotula la tarjeta con el nombre", async (wanted, sent) => {
        realCategories();
        const v = await open(`/pagos-recurrentes?categoria=${wanted}`);
        v.http.expectNone((r) => r.url === `${API}/pagos-recurrentes`);
        v.http
            .expectOne(`${API}/categorias`)
            .flush(categoryList([...personalCategories(), category(PETS, "Mascotas")]));
        await settle(v.harness.fixture);
        const request = v.listReq();
        expect(request.request.params.get("category")).toBe(sent);
        request.flush(paymentPage([payment({ category: PETS })]));
        v.accountsReq().flush([VISA]);
        await settle(v.harness.fixture);
        expect(v.cards()[0]?.textContent).toContain("Mascotas");
        expect(v.text()).not.toContain(PETS);
    });
});
