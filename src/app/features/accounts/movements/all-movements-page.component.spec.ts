import { realCategories } from "@app/testing/categories-stub";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { silenceCategories } from "@app/testing/categories-stub";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService, ModalOutcome, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { account } from "../account-fixtures";
import type { Account } from "../account-model";
import { AllMovementsPageComponent } from "./all-movements-page.component";
import { globalMovement, globalPage, totals } from "./movement-fixtures";
import type { GlobalMovement } from "./movement-model";
import { summaryDto } from "../installments/installment-fixtures";

const A1 = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const A2 = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";
const FOREIGN = "ffffffff-3333-4333-8333-ffffffffffff";
const ACCOUNTS = [account({ id: A1, name: "Nómina" }), account({ id: A2, name: "Ahorro" })];

const ACCOUNTS_URL = "/api/v1/cuentas";
const LIST_URL = "/api/v1/movimientos";
const SUMMARY_URL = "/api/v1/compras-plazos/resumen";
const PLANS_URL = "/api/v1/compras-plazos";

const role = signal<"MEMBER" | "READER">("MEMBER");
const confirm = vi.fn();

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

async function open(
    url = "/movimientos",
    options: { as?: "MEMBER" | "READER"; accounts?: Account[] | "pending" } = {},
) {
    role.set(options.as ?? "MEMBER");
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "movimientos", component: AllMovementsPageComponent }]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), user: () => null, role } },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    const el = harness.fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const view = {
        harness,
        http,
        el,
        router,
        fixture: harness.fixture,
        accountRequests: () => http.match((r) => r.url === ACCOUNTS_URL),
        lists: () => http.match((r) => r.url === LIST_URL),
        list: (): TestRequest => http.expectOne((r) => r.url === LIST_URL),
        async respond(request: TestRequest, body: unknown, status = 200, error?: object) {
            if (status === 200) {
                request.flush(body as object);
            } else {
                request.flush(error ?? { error: { code: "internal_server_error", message: "x" } }, {
                    status,
                    statusText: "err",
                });
            }
            await settle(harness.fixture);
            const summaries = http.match((r) => r.url === SUMMARY_URL);
            if (summaries.length > 0) {
                for (const summary of summaries) {
                    summary.flush(summaryDto());
                }
                await settle(harness.fixture);
            }
        },
        rows: () => [...el.querySelectorAll("zx-account-movement-row")],
        text: () => spacedText(el),
        query: () => router.parseUrl(router.url).queryParams,
        button: (label: string) =>
            [...el.querySelectorAll<HTMLElement>("button, a")].find((b) => spacedText(b).includes(label)),
        async press(label: string) {
            view.button(label)?.click();
            await settle(harness.fixture);
        },
    };
    if (options.accounts !== "pending") {
        await view.respond(http.expectOne(ACCOUNTS_URL), options.accounts ?? ACCOUNTS);
    }
    return view;
}

type View = Awaited<ReturnType<typeof open>>;

const three = (): GlobalMovement[] => [
    globalMovement({ id: "m1", description: "Súper", accountName: "Nómina" }),
    globalMovement({
        id: "m2",
        description: "Quincena",
        type: "INCOME",
        amountInCents: 5_000_000,
        accountName: "Ahorro",
    }),
    globalMovement({
        id: "m3",
        type: "TRANSFER",
        description: "",
        accountName: "Nómina",
        destinationAccountId: A2,
        destinationAccountName: "Ahorro",
    }),
];

const fillList = async (v: View, data: GlobalMovement[] = three(), patch = {}) =>
    v.respond(v.list(), globalPage(data, patch));

beforeEach(() => {
    confirm.mockReset().mockResolvedValue(true);
});

afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
    TestBed.inject(ToastService).clear();
});

describe("AllMovementsPageComponent: carga", () => {
    it("pide GET /cuentas y luego GET /movimientos con page, limit=20 e includeTotals; nunca rutas por cuenta", async () => {
        const v = await open();
        const request = v.list();
        expect(request.request.method).toBe("GET");
        expect(request.request.params.get("page")).toBe("1");
        expect(request.request.params.get("limit")).toBe("20");
        expect(request.request.params.get("includeTotals")).toBe("true");
        for (const key of ["type", "category", "from", "to", "accountIds", "q"]) {
            expect(request.request.params.has(key)).toBe(false);
        }
        await v.respond(request, globalPage(three()));
        v.http.expectNone((r) => /\/cuentas\/(?!cortes$)[^/]+/.test(r.url));
        v.http.verify();
    });

    it("lleva los filtros de la URL a la consulta", async () => {
        const v = await open(
            `/movimientos?tipo=EGRESO&categoria=RENT&desde=2026-12-01&hasta=2026-12-31&cuentas=${A1}&q=renta&pagina=2`,
        );
        const params = v.list().request.params;
        expect(params.get("type")).toBe("EXPENSE");
        expect(params.get("category")).toBe("RENT");
        expect(params.get("from")).toBe("2026-12-01T00:00:00-06:00");
        expect(params.get("to")).toBe("2027-01-01T00:00:00-06:00");
        expect(params.get("accountIds")).toBe(A1);
        expect(params.get("q")).toBe("renta");
        expect(params.get("page")).toBe("2");
    });

    it("muestra un esqueleto con aria-busy mientras llegan las cuentas y luego mientras llega la lista", async () => {
        const v = await open("/movimientos", { accounts: "pending" });
        expect(v.el.querySelector("zx-movements-global-skeleton[aria-busy='true']")).not.toBeNull();
        expect(v.lists()).toHaveLength(0);
        await v.respond(v.http.expectOne(ACCOUNTS_URL), ACCOUNTS);
        expect(v.el.querySelector("zx-movements-global-skeleton")).toBeNull();
        expect(v.el.querySelector("[role='region'][aria-busy='true'] zx-movement-rows-skeleton")).not.toBeNull();
        await v.respond(v.list(), globalPage(three()));
        expect(v.el.querySelector("zx-movement-rows-skeleton")).toBeNull();
        expect(v.el.querySelector("[role='region'][aria-busy='true']")).toBeNull();
    });

    it("tiene h1 «Movimientos y compras a plazos», lista semántica y región con nombre", async () => {
        const v = await open();
        await fillList(v);
        expect(query(v.el, "h1").textContent.trim()).toBe("Movimientos y compras a plazos");
        const list = query(v.el, "ul[role='list']");
        expect(list.getAttribute("aria-label")).toBe("Lista de movimientos");
        expect(list.classList.contains("zx-content-in")).toBe(true);
        expect(query(v.el, "[role='region']").getAttribute("aria-labelledby")).toBe("all-movements-title");
    });

    it("el contador y el kicker siguen el total de la consulta, con y sin filtros", async () => {
        const v = await open();
        await fillList(v, three(), { total: 57 });
        expect(query(v.el, "span[aria-live='polite']").textContent.trim()).toBe("57 movimientos");
        expect(query(v.el, "[data-testid='movements-kicker']").textContent.trim()).toBe(
            "57 movimientos · 2 compras a plazos activas",
        );
        expect(query(v.el, "#tab-movimientos").textContent.trim()).toBe("Movimientos (57)");
        expect(query(v.el, "#tab-plazos").textContent.trim()).toBe("Compras a plazos (2)");
        TestBed.resetTestingModule();
        silenceCategories();
        document.body.replaceChildren();
        const filtered = await open("/movimientos?tipo=EGRESO");
        await fillList(filtered, three(), { total: 1 });
        expect(query(filtered.el, "span[aria-live='polite']").textContent.trim()).toBe("1 movimiento");
    });

    it("muestra los totales del filtro completo y no de la página", async () => {
        const v = await open();
        await fillList(v, three(), {
            total: 100,
            totalPages: 5,
            totals: totals({ incomeInCents: 9_900_000, incomeCount: 40 }),
        });
        const section = query(v.el, "zx-movements-summary section");
        expect(section.getAttribute("aria-label")).toBe("Resumen de movimientos");
        expect(spacedText(query(section, "[data-testid='total-income']"))).toContain("$99,000.00");
        expect(spacedText(query(section, "[data-testid='total-income']"))).toContain("40 movimientos");
        expect(spacedText(query(section, "[data-testid='total-net']"))).toContain("Ingresos menos egresos");
        expect(spacedText(query(section, "[data-testid='total-transfer']"))).toContain("1 movimiento");
    });

    it("sin `totals` en la respuesta oculta el bloque sin error", async () => {
        const v = await open();
        await fillList(v, three(), { totals: undefined });
        expect(v.el.querySelector("zx-movements-summary section")).toBeNull();
        expect(v.el.querySelector(".zx-skeleton-block")).toBeNull();
        expect(v.rows()).toHaveLength(3);
    });

    it("las filas traen el nombre de la cuenta y la transferencia se ve una sola vez", async () => {
        const v = await open();
        await fillList(v);
        expect(v.rows()).toHaveLength(3);
        expect(spacedText(v.rows()[0])).toContain("Nómina");
        expect(spacedText(v.rows()[1])).toContain("Ahorro");
        expect(spacedText(v.rows()[2])).toContain("Nómina → Ahorro");
        expect(v.rows().filter((row) => spacedText(row).includes("Transferencia"))).toHaveLength(1);
    });

    it("las filas entran escalonadas con tope de 6", async () => {
        const v = await open();
        const many = Array.from({ length: 9 }, (_, i) => globalMovement({ id: `m${String(i)}` }));
        await fillList(v, many, { total: 9 });
        expect(v.rows().map((row) => (row as HTMLElement).style.getPropertyValue("--zx-index"))).toEqual([
            "0",
            "1",
            "2",
            "3",
            "4",
            "5",
            "6",
            "6",
            "6",
        ]);
    });
});

describe("AllMovementsPageComponent: paginación y ventana", () => {
    it("pagina de 20 en 20: «Página 1 de 3», «Siguiente» pide page=2, atenúa y mantiene las filas hasta la respuesta", async () => {
        const v = await open();
        await fillList(v, three(), { total: 60, totalPages: 3 });
        expect(query(v.el, "zx-movements-pager").textContent).toContain("Página 1 de 3");
        await v.press("Siguiente");
        const next = v.list();
        expect(next.request.params.get("page")).toBe("2");
        expect(v.query()["pagina"]).toBe("2");
        expect(v.rows()).toHaveLength(3);
        expect(query(v.el, "ul[role='list']").classList.contains("opacity-60")).toBe(true);
        expect(query(v.el, "[role='region']").getAttribute("aria-busy")).toBe("true");
        await v.respond(next, globalPage([globalMovement({ id: "n1" })], { page: 2, total: 60, totalPages: 3 }));
        expect(v.rows()).toHaveLength(1);
        expect(query(v.el, "zx-movements-pager").textContent).toContain("Página 2 de 3");
        expect(document.activeElement?.id).toBe("all-movements-title");
    });

    it("con una sola página no hay paginación", async () => {
        const v = await open();
        await fillList(v);
        expect(v.el.querySelector("zx-movements-pager")).toBeNull();
    });

    it("recargar con `pagina=2` pide la página 2", async () => {
        const v = await open("/movimientos?pagina=2");
        expect(v.list().request.params.get("page")).toBe("2");
    });

    it("`pagina=99` con 3 páginas se corrige a la última con replaceUrl y se vuelve a pedir", async () => {
        const v = await open("/movimientos?pagina=99");
        const first = v.list();
        expect(first.request.params.get("page")).toBe("99");
        await v.respond(first, globalPage([], { page: 99, total: 60, totalPages: 3 }));
        expect(v.query()["pagina"]).toBe("3");
        const retry = v.list();
        expect(retry.request.params.get("page")).toBe("3");
        await v.respond(retry, globalPage(three(), { page: 3, total: 60, totalPages: 3 }));
        expect(query(v.el, "zx-movements-pager").textContent).toContain("Página 3 de 3");
    });

    it("con 1500 páginas limita la navegación a 1001 y avisa de la ventana", async () => {
        const v = await open("/movimientos?pagina=1001");
        await v.respond(v.list(), globalPage(three(), { page: 1001, total: 30_000, totalPages: 1500 }));
        expect(query(v.el, "zx-movements-pager").textContent).toContain("Página 1001 de 1001");
        expect(v.el.textContent).toContain(
            "Solo se pueden recorrer los primeros 20 020 resultados; acota con fechas o filtros.",
        );
        expect(queryButton(v.el, "[data-testid='pager-next']").disabled).toBe(true);
    });

    it("con 1500 páginas desde la página 1 avisa y deja «Siguiente» activo", async () => {
        const v = await open();
        await v.respond(v.list(), globalPage(three(), { total: 30_000, totalPages: 1500 }));
        expect(query(v.el, "zx-movements-pager").textContent).toContain("Página 1 de 1001");
        expect(v.el.textContent).toContain("Solo se pueden recorrer los primeros 20 020 resultados");
    });

    it("`pagina=2000` se acota a 1001 antes de pedir y la URL se corrige", async () => {
        const v = await open("/movimientos?pagina=2000");
        expect(v.list().request.params.get("page")).toBe("1001");
        expect(v.query()["pagina"]).toBe("1001");
        v.http.verify();
    });

    it("un 400 de `page` muestra el aviso y vuelve a la última página válida sin error genérico", async () => {
        const v = await open("/movimientos?pagina=5");
        await v.respond(v.list(), null, 400, {
            error: {
                code: "invalid_request",
                message: "x",
                details: [
                    { field: "page", message: "The page window cannot exceed 20000 rows; narrow with from and to." },
                ],
            },
        });
        expect(v.query()["pagina"]).toBe("1001");
        const retry = v.list();
        expect(retry.request.params.get("page")).toBe("1001");
        await v.respond(retry, globalPage(three(), { page: 1001, total: 30_000, totalPages: 1500 }));
        expect(v.el.textContent).toContain("Solo se pueden recorrer los primeros 20 020 resultados");
        expect(v.el.querySelector("zx-error-state")).toBeNull();
    });
});

describe("AllMovementsPageComponent: filtros", () => {
    it("cambiar el tipo vuelve a la página 1 y repite la consulta con el estado completo", async () => {
        const v = await open("/movimientos?pagina=2&q=luz");
        await v.respond(v.list(), globalPage(three(), { page: 2, total: 60, totalPages: 3 }));
        await v.press("Egresos");
        const request = v.list();
        expect(request.request.params.get("type")).toBe("EXPENSE");
        expect(request.request.params.get("page")).toBe("1");
        expect(request.request.params.get("q")).toBe("luz");
        expect(v.query()).toEqual({ q: "luz", tipo: "EGRESO" });
    });

    it("una consulta en vuelo se cancela y su respuesta tardía no se aplica", async () => {
        const v = await open();
        const first = v.list();
        await v.press("Egresos");
        expect(first.cancelled).toBe(true);
        const second = v.list();
        await v.respond(second, globalPage([globalMovement({ id: "nuevo", description: "Solo egresos" })]));
        expect(v.rows()).toHaveLength(1);
        expect(spacedText(v.rows()[0])).toContain("Solo egresos");
    });

    it("un rango inválido muestra el mensaje y no pide movimientos", async () => {
        const v = await open("/movimientos?desde=2026-12-31&hasta=2026-12-01");
        expect(v.lists()).toHaveLength(0);
        expect(v.text()).toContain("La fecha inicial no puede ser posterior a la final.");
    });

    it("las cuentas ajenas de la URL se descartan y se limpian sin error", async () => {
        const v = await open(`/movimientos?cuentas=${A1},${FOREIGN}`);
        expect(v.query()["cuentas"]).toBe(A1);
        const request = v.list();
        expect(request.request.params.get("accountIds")).toBe(A1);
        await v.respond(request, globalPage(three()));
        expect(v.el.querySelector("zx-error-state")).toBeNull();
    });

    it("todas las cuentas en la URL equivalen a ninguna: se limpia y no manda `accountIds`", async () => {
        const v = await open(`/movimientos?cuentas=${A1},${A2}`);
        expect(v.query()["cuentas"]).toBeUndefined();
        expect(v.list().request.params.has("accountIds")).toBe(false);
    });

    it("elegir una cuenta en «Más filtros» pide `accountIds` y vuelve a la página 1", async () => {
        const v = await open("/movimientos?pagina=2");
        await v.respond(v.list(), globalPage(three(), { page: 2, total: 60, totalPages: 3 }));
        await v.press("Más filtros");
        const boxes = [...v.el.querySelectorAll<HTMLInputElement>("zx-account-multi-filter input")];
        boxes.find((box) => box.closest("label")?.textContent.includes("Ahorro"))?.click();
        await settle(v.fixture);
        const request = v.list();
        expect(request.request.params.get("accountIds")).toBe(A1);
        expect(request.request.params.get("page")).toBe("1");
        expect(v.query()["cuentas"]).toBe(A1);
    });

    it("la búsqueda espera 300 ms, recorta y vuelve a la página 1", async () => {
        const v = await open("/movimientos?pagina=2");
        await v.respond(v.list(), globalPage(three(), { page: 2, total: 60, totalPages: 3 }));
        vi.useFakeTimers();
        const input = queryInput(v.el, "input[type='search']");
        input.value = "  súper  ";
        input.dispatchEvent(new Event("input"));
        vi.advanceTimersByTime(299);
        await settle(v.fixture);
        expect(v.lists()).toHaveLength(0);
        vi.advanceTimersByTime(1);
        await settle(v.fixture);
        vi.useRealTimers();
        const request = v.list();
        expect(request.request.params.get("q")).toBe("súper");
        expect(request.request.params.get("page")).toBe("1");
        expect(v.query()["q"]).toBe("súper");
    });

    it("un 404 de cuenta recarga las cuentas, limpia `cuentas` y repite una vez", async () => {
        const v = await open(`/movimientos?cuentas=${A1}`);
        await v.respond(v.list(), null, 404, { error: { code: "not_found", message: "x" } });
        const accounts = v.http.expectOne(ACCOUNTS_URL);
        await v.respond(accounts, [account({ id: A2, name: "Ahorro" })]);
        expect(v.query()["cuentas"]).toBeUndefined();
        const retry = v.list();
        expect(retry.request.params.has("accountIds")).toBe(false);
        await v.respond(retry, globalPage(three()));
        expect(v.rows()).toHaveLength(3);
    });

    it("si el 404 persiste tras recargar las cuentas muestra el error en lugar de repetir sin fin", async () => {
        const v = await open(`/movimientos?cuentas=${A1}`);
        await v.respond(v.list(), null, 404, { error: { code: "not_found", message: "x" } });
        await v.respond(v.http.expectOne(ACCOUNTS_URL), [...ACCOUNTS]);
        await v.respond(v.list(), null, 404, { error: { code: "not_found", message: "x" } });
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
        v.http.expectNone(ACCOUNTS_URL);
    });

    it("un 400 de `q` se muestra en el campo de búsqueda", async () => {
        const v = await open("/movimientos?q=luz");
        await v.respond(v.list(), null, 400, {
            error: {
                code: "invalid_request",
                message: "x",
                details: [{ field: "q", message: "Must be at least 1 characters." }],
            },
        });
        expect(v.el.querySelector("input[type='search']")?.getAttribute("aria-invalid")).toBe("true");
        expect(v.el.querySelector(".zx-error-msg")?.textContent.trim().length).toBeGreaterThan(0);
        expect(v.el.querySelector("zx-error-state")).toBeNull();
    });

    it("otro 400 se muestra como aviso en español", async () => {
        const v = await open("/movimientos");
        await v.respond(v.list(), null, 400, {
            error: {
                code: "invalid_request",
                message: "x",
                details: [{ field: "accountIds", message: "Must be at most 20 items." }],
            },
        });
        const alert = query(v.el, "zx-alert");
        expect(alert.getAttribute("role")).toBe("alert");
        expect(alert.textContent).not.toMatch(/Must be/);
    });
});

describe("AllMovementsPageComponent: estados", () => {
    it("sin cuentas muestra «Primero crea una cuenta» con «Crear cuenta» y no pide movimientos", async () => {
        const v = await open("/movimientos", { accounts: [] });
        expect(v.lists()).toHaveLength(0);
        expect(query(v.el, "[data-testid='movements-empty-accounts'] h2").textContent.trim()).toBe(
            "Primero crea una cuenta",
        );
        expect(v.button("Crear cuenta")?.getAttribute("href")).toMatch(/modal:cuenta(\/|%2F)nueva/);
        expect(v.button("Registrar movimiento")).toBeUndefined();
        const reports = query(v.el, "[data-testid='view-my-reports']");
        expect(reports.getAttribute("href")).toBe("/reportes");
    });

    it("un lector sin cuentas no ve «Crear cuenta»", async () => {
        const v = await open("/movimientos", { as: "READER", accounts: [] });
        expect(v.button("Crear cuenta")).toBeUndefined();
        expect(v.text()).toContain("Primero crea una cuenta");
    });

    it("sin movimientos y sin filtros: «Aún no tienes movimientos» con «Registrar movimiento»", async () => {
        const v = await open();
        await fillList(v, []);
        expect(query(v.el, "zx-empty-state h2").textContent.trim()).toBe("Aún no tienes movimientos");
        const action = query(v.el, "zx-empty-state a");
        expect(action.textContent.trim()).toBe("Registrar movimiento");
        expect(action.getAttribute("href")).toContain("(modal:movimiento/nuevo)");
    });

    it("un lector sin movimientos no ve la acción", async () => {
        const v = await open("/movimientos", { as: "READER" });
        await fillList(v, []);
        expect(v.el.querySelector("zx-empty-state a")).toBeNull();
        expect(v.text()).toContain("Cuando haya movimientos, aparecerán aquí.");
    });

    it("con filtros sin resultados: «Ningún movimiento coincide con los filtros» y «Limpiar filtros» los quita", async () => {
        const v = await open("/movimientos?tipo=EGRESO&q=zzz");
        await fillList(v, []);
        expect(query(v.el, "zx-empty-state h2").textContent.trim()).toBe("Ningún movimiento coincide con los filtros");
        await v.press("Limpiar filtros");
        expect(v.query()).toEqual({});
        const request = v.list();
        expect(request.request.params.has("type")).toBe(false);
        expect(request.request.params.has("q")).toBe(false);
    });

    it("un error de la lista muestra «Reintentar» y reintenta con la misma consulta", async () => {
        const v = await open("/movimientos?tipo=INGRESO");
        await v.respond(v.list(), null, 500);
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
        expect(v.text()).not.toMatch(/internal|error occurred/i);
        await v.press("Reintentar");
        const retry = v.list();
        expect(retry.request.params.get("type")).toBe("INCOME");
        await v.respond(retry, globalPage(three()));
        expect(v.el.querySelector("zx-error-state")).toBeNull();
        expect(v.rows()).toHaveLength(3);
    });

    it("un error de las cuentas muestra «Reintentar» y vuelve a pedirlas", async () => {
        const v = await open("/movimientos", { accounts: "pending" });
        await v.respond(v.http.expectOne(ACCOUNTS_URL), null, 500);
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
        expect(v.lists()).toHaveLength(0);
        await v.press("Reintentar");
        await v.respond(v.http.expectOne(ACCOUNTS_URL), ACCOUNTS);
        await v.respond(v.list(), globalPage(three()));
        expect(v.rows()).toHaveLength(3);
    });
});

describe("AllMovementsPageComponent: acciones", () => {
    it("«Registrar movimiento» y «Transferir» abren el modal sobre la lista", async () => {
        const v = await open();
        await fillList(v);
        expect(v.el.querySelector("[data-testid='register-movement']")?.getAttribute("href")).toBe(
            "/movimientos(modal:movimiento/nuevo)",
        );
        expect(v.el.querySelector("[data-testid='transfer-movement']")?.getAttribute("href")).toBe(
            "/movimientos(modal:movimiento/nuevo;tipo=TRANSFERENCIA)",
        );
        expect(v.button("Pagar tarjeta")).toBeUndefined();
    });

    it("con filtros activos el modal conserva la query de la lista y no añade parámetros de retorno", async () => {
        const v = await open("/movimientos?tipo=EGRESO&pagina=2");
        await fillList(v, three(), { page: 2, total: 60, totalPages: 3 });
        const href = v.el.querySelector("[data-testid='register-movement']")?.getAttribute("href") ?? "";
        expect(href).toBe("/movimientos(modal:movimiento/nuevo)?tipo=EGRESO&pagina=2");
        expect(href).not.toContain("origen");
    });

    it("un lector no ve las acciones", async () => {
        const v = await open("/movimientos", { as: "READER" });
        await fillList(v);
        expect(v.el.querySelector("[data-testid='register-movement']")).toBeNull();
        expect(v.el.querySelector("[data-testid='transfer-movement']")).toBeNull();
    });
});

describe("AllMovementsPageComponent: editar y eliminar", () => {
    it("«Editar» abre el modal con la cuenta dueña y deja intactos los filtros activos de la lista", async () => {
        const v = await open("/movimientos?tipo=EGRESO");
        await fillList(v);
        const href = v.el.querySelector("[data-testid='edit-movement']")?.getAttribute("href") ?? "";
        expect(href).toBe(
            "/movimientos(modal:movimiento/m1/editar;cuenta=0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11)?tipo=EGRESO",
        );
    });

    it("eliminar confirma, borra y recarga la lista con los mismos filtros", async () => {
        const v = await open("/movimientos?tipo=EGRESO");
        await fillList(v);
        v.el.querySelector<HTMLButtonElement>("[data-testid='delete-movement']")?.click();
        await settle(v.fixture);
        expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ destructive: true }));
        const request = v.http.expectOne("/api/v1/cuentas/0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11/movimientos/m1");
        expect(request.request.method).toBe("DELETE");
        request.flush(null, { status: 204, statusText: "No Content" });
        await settle(v.fixture);
        const reload = v.list();
        expect(reload.request.params.get("type")).toBe("EXPENSE");
        await v.respond(reload, globalPage(three().slice(1)));
        expect(v.rows()).toHaveLength(2);
    });

    it("la transferencia aparece con «Eliminar» deshabilitado y su motivo", async () => {
        const v = await open();
        await fillList(v);
        const row = v.rows()[2] as HTMLElement;
        expect(row.querySelector<HTMLButtonElement>("[data-testid='delete-movement']")?.disabled).toBe(true);
        expect(row.querySelector("[data-testid='delete-reason']")?.textContent).toContain("transferencia");
    });

    it("un lector no ve acciones por fila", async () => {
        const v = await open("/movimientos", { as: "READER" });
        await fillList(v);
        expect(v.el.querySelector("[data-testid='edit-movement']")).toBeNull();
        expect(v.el.querySelector("[data-testid='delete-movement']")).toBeNull();
    });
});

describe("AllMovementsPageComponent: pestañas", () => {
    it("abre en Movimientos con la barra «Vistas unificadas…» y no pide la lista de plazos", async () => {
        const v = await open();
        await fillList(v);
        const bar = query(v.el, "[role='tablist']");
        expect(bar.getAttribute("aria-label")).toBe("Vistas unificadas de movimientos y compras a plazos");
        expect(query(v.el, "#tab-movimientos").getAttribute("aria-selected")).toBe("true");
        expect(query(v.el, "#tab-plazos").getAttribute("aria-selected")).toBe("false");
        expect(query(v.el, "#tab-plazos").getAttribute("tabindex")).toBe("-1");
        const panel = query(v.el, "[role='tabpanel']");
        expect(panel.id).toBe("panel-movimientos");
        expect(panel.getAttribute("aria-labelledby")).toBe("tab-movimientos");
        v.http.expectNone((request) => request.url === PLANS_URL);
    });

    it("elegir «Compras a plazos» pone vista=plazos en la URL y conserva los filtros de movimientos", async () => {
        const v = await open("/movimientos?tipo=EGRESO");
        await fillList(v);
        query(v.el, "#tab-plazos").click();
        await settle(v.fixture);
        expect(v.query()).toEqual({ tipo: "EGRESO", vista: "plazos" });
        expect(query(v.el, "[role='tabpanel']").id).toBe("panel-plazos");
        expect(query(v.el, "#tab-plazos").getAttribute("aria-selected")).toBe("true");
        query(v.el, "#tab-movimientos").click();
        await settle(v.fixture);
        expect(v.query()).toEqual({ tipo: "EGRESO" });
    });

    it("las flechas del teclado, Inicio y Fin cambian de pestaña", async () => {
        const v = await open();
        await fillList(v);
        query(v.el, "#tab-movimientos").dispatchEvent(
            new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
        );
        await settle(v.fixture);
        expect(v.query()["vista"]).toBe("plazos");
        query(v.el, "#tab-plazos").dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
        await settle(v.fixture);
        expect(v.query()["vista"]).toBeUndefined();
    });

    it("con vista=plazos pide la lista de todas las tarjetas, sin cuenta y por próximo cargo", async () => {
        const v = await open("/movimientos?vista=plazos");
        await v.respond(v.list(), globalPage(three()));
        const request = v.http.expectOne((r) => r.url === PLANS_URL);
        expect(request.request.params.has("cuenta")).toBe(false);
        expect(request.request.params.get("sortBy")).toBe("nextChargeDate");
        expect(request.request.params.get("activa")).toBe("true");
        expect(request.request.params.get("limit")).toBe("20");
        expect(query(v.el, "h2#installments-all-title").textContent.trim()).toBe(
            "Todas las compras a plazos (Meses sin intereses)",
        );
        expect(v.text()).not.toContain("Próximamente");
    });

    it("el aviso «Nueva compra a plazos» abre el modal y reemplaza a las acciones de movimientos", async () => {
        const v = await open("/movimientos?vista=plazos");
        await v.respond(v.list(), globalPage(three()));
        expect(v.el.querySelector("[data-testid='register-movement']")).toBeNull();
        expect(spacedText(query(v.el, "[data-testid='new-purchase']"))).toContain("Nueva compra a plazos");
    });
});

describe("AllMovementsPageComponent: resultado del modal", () => {
    it("`movement-saved` recarga la lista con los mismos filtros, sin esqueleto, y el resumen de plazos", async () => {
        const v = await open("/movimientos?tipo=EGRESO");
        await fillList(v);
        TestBed.inject(ModalOutcome).emit({ type: "movement-saved", id: "m9" });
        await settle(v.fixture);
        expect(v.el.querySelector("zx-movements-global-skeleton")).toBeNull();
        const request = v.list();
        expect(request.request.params.get("type")).toBe("EXPENSE");
        await v.respond(
            request,
            globalPage([...three(), globalMovement({ id: "m9", description: "Recién guardado" })]),
        );
        expect(v.rows()).toHaveLength(4);
        expect(v.text()).toContain("Recién guardado");
    });

    it("`recurring-confirmed` recarga la lista: confirmar un pago crea un egreso", async () => {
        const v = await open("/movimientos");
        await fillList(v);
        TestBed.inject(ModalOutcome).emit({ type: "recurring-confirmed", id: "p1" });
        await settle(v.fixture);
        await v.respond(v.list(), globalPage([...three(), globalMovement({ id: "m10", description: "Internet" })]));
        expect(v.text()).toContain("Internet");
    });

    it("`purchase-created` recarga la lista: la primera mensualidad entra como egreso", async () => {
        const v = await open("/movimientos");
        await fillList(v);
        TestBed.inject(ModalOutcome).emit({ type: "purchase-created", id: "p1" });
        await settle(v.fixture);
        await v.respond(v.list(), globalPage([...three(), globalMovement({ id: "m11", description: "Pantalla" })]));
        expect(v.text()).toContain("Pantalla");
    });

    it("un evento ajeno no recarga la lista", async () => {
        const v = await open();
        await fillList(v);
        TestBed.inject(ModalOutcome).emit({ type: "account-saved", id: "a" });
        await settle(v.fixture);
        expect(v.lists()).toHaveLength(0);
    });
});

describe("AllMovementsPageComponent: categoría de la dirección (F69 R17, R18)", () => {
    const PETS = ownCategoryId(1);
    const OLD = ownCategoryId(2);
    const URL = "/api/v1/categorias";
    const ownList = () =>
        categoryList([
            ...personalCategories(),
            category(PETS, "Mascotas"),
            category(OLD, "Jardín viejo", { archived: true }),
        ]);

    it.each([
        [PETS, PETS],
        [OLD, OLD],
        [ownCategoryId(9), null],
    ])("con categoria=%s espera a la lista y consulta lo que exista", async (wanted, sent) => {
        realCategories();
        const v = await open(`/movimientos?categoria=${wanted}`);
        expect(v.lists()).toHaveLength(0);
        v.http.expectOne(URL).flush(ownList());
        await settle(v.fixture);
        expect(v.list().request.params.get("category")).toBe(sent);
    });

    it("ofrece activas y archivadas al final y las filas usan el nombre propio", async () => {
        realCategories();
        const v = await open(`/movimientos?categoria=${PETS}`);
        v.http.expectOne(URL).flush(ownList());
        await settle(v.fixture);
        await fillList(v, [globalMovement({ description: "", category: PETS })]);
        const select = v.el.querySelector<HTMLSelectElement>("zx-movement-filters select");
        const labels = [...(select?.options ?? [])].map((o) => o.textContent.trim());
        expect(labels.slice(-2)).toEqual(["Mascotas", "Jardín viejo (archivada)"]);
        expect(v.rows()[0]?.textContent).toContain("Mascotas");
        expect(v.text()).not.toContain(PETS);
    });

    it("sin categoria en la dirección no espera a la lista y no muestra códigos", async () => {
        realCategories();
        const v = await open();
        await fillList(v, [globalMovement({ description: "", category: PETS })]);
        expect(v.rows()).toHaveLength(1);
        expect(v.text()).not.toContain(PETS);
    });
});
