import { category, categoryList, householdCategories, ownCategoryId } from "@app/core/categories/categories-testing";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import type { GlobalRole } from "@app/core/auth";
import { ActiveGroup } from "@app/core/groups";
import {
    ANA_ID,
    group,
    GROUP_ID,
    groupPage,
    LUIS_ID,
    member,
    OTHER_GROUP_ID,
    REA_ID,
    trio,
} from "@app/core/groups/group-fixtures";
import { RealtimeClient } from "@app/core/realtime";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { fakeRealtime } from "@app/core/realtime/realtime-testing";
import { HeaderContext, ModalOutcome, ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { categoryId, CENT_ID, expense, expensePage, probeExpenses, RENT_ID, RENTA_ID } from "./expense-fixtures";
import { ExpensesListPageComponent } from "./expenses-list-page.component";
import {
    baseProviders,
    CATEGORIES_URL,
    EXPENSES_URL,
    failure,
    flushActive,
    flushCategories,
    GROUPS_URL,
    resetBody,
    settle,
    testAuth,
} from "./expenses-testing";

const API = "/api/v1";
const FAMILIA = group({ name: "Familia Gómez" });
const CASA = group({ id: OTHER_GROUP_ID, name: "Casa de playa" });

async function setup(role: GlobalRole = "MEMBER", url = "/gastos-grupo", groups = [FAMILIA], me = ANA_ID) {
    const auth = testAuth(role, me);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "gastos-grupo", component: ExpensesListPageComponent },
                { path: "gastos-grupo/:id", children: [] },
                { path: "grupo", children: [] },
            ]),
            ...baseProviders(auth, vi.fn()),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(url);
    const el = harness.fixture.nativeElement as HTMLElement;
    await flushActive(http, groups);
    await flushCategories(http);
    await settle(harness.fixture);
    return { harness, http, el, fixture: harness.fixture, router: TestBed.inject(Router) };
}

type Env = Awaited<ReturnType<typeof setup>>;

const listRequests = (http: HttpTestingController) => http.match((r) => r.url === EXPENSES_URL);
const reportRequests = (http: HttpTestingController) =>
    http.match((r) => r.url === `${API}/reportes/distribucion-gastos`);
const params = (request: { request: { params: { keys(): string[]; get(k: string): string | null } } }) =>
    Object.fromEntries(request.request.params.keys().map((key) => [key, request.request.params.get(key)]));

async function load(
    env: Env,
    options: {
        expenses?: ReturnType<typeof probeExpenses>;
        page?: Partial<{ page: number; total: number; totalPages: number; totalInCents: number }>;
        members?: ReturnType<typeof trio>;
        group?: string;
    } = {},
) {
    const [list] = listRequests(env.http);
    list.flush(expensePage(options.expenses ?? probeExpenses(), options.page));
    for (const roster of env.http.match(`${GROUPS_URL}/${options.group ?? GROUP_ID}/miembros`)) {
        roster.flush({ data: options.members ?? trio() });
    }
    await settle(env.fixture);
}

const rows = (env: Env) => [...env.el.querySelectorAll("zx-expense-row")];
const text = (element: Element | null | undefined) => (element?.textContent ?? "").replace(/\s+/g, " ").trim();
const button = (env: Env, label: string) =>
    [...env.el.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === label || b.getAttribute("aria-label") === label,
    );

afterEach(() => {
    TestBed.inject(ToastService).clear();
    resetBody();
});

describe("ExpensesListPageComponent", () => {
    it("pide los gastos del hogar activo con 20 por página, fecha descendente y el mes en curso", async () => {
        const env = await setup();
        const [list] = listRequests(env.http);
        expect(params(list)).toEqual({
            grupo: GROUP_ID,
            page: "1",
            limit: "20",
            sortBy: "date",
            order: "desc",
            mes: "2026-12",
        });
        list.flush(expensePage([]));
        await settle(env.fixture);
        expect(text(query(env.el, "h1"))).toBe("Gastos del grupo");
        expect(text(query(env.el, "[data-testid='expenses-kicker']"))).toBe("Hogar · Familia Gómez");
        expect(env.el.textContent).toContain("Sin cuentas privadas visibles.");
    });

    it("la apertura es la tarjeta del mockup: título solo para lectores en móvil, h2 visual y botón solo en escritorio", async () => {
        const env = await setup();
        await load(env);
        const opening = query(env.el, "[data-testid='expenses-opening']");
        expect(opening.classList.contains("rounded-lg")).toBe(true);
        expect(opening.classList.contains("md:p-gutter-xl")).toBe(true);
        expect(query(opening, "h1").classList.contains("max-md:sr-only")).toBe(true);
        const mobileTitle = query(opening, "h2");
        expect(text(mobileTitle)).toBe("Gastos del grupo");
        expect(mobileTitle.classList.contains("text-display-lg-mobile")).toBe(true);
        expect(mobileTitle.classList.contains("md:hidden")).toBe(true);
        const add = query(opening, "[data-testid='add-expense']");
        expect(add.classList.contains("max-md:hidden")).toBe(true);
        expect(text(add)).toMatch(/Agregar gasto$/);
    });

    it("la cabecera móvil lleva el regreso a Hogar, el título y «Agregar gasto» solo con permiso de escribir", async () => {
        const env = await setup();
        await load(env);
        const header = TestBed.inject(HeaderContext).value();
        expect(header).toMatchObject({
            title: "Gastos del grupo",
            backLabel: "Volver a hogar",
            backLink: `/grupo/${GROUP_ID}`,
            action: {
                label: "Agregar gasto",
                icon: "add",
                link: [{ outlets: { modal: ["gasto-grupo", "nuevo"] } }],
            },
        });
    });

    it("la cabecera móvil de un lector no lleva acción", async () => {
        const env = await setup("READER");
        await load(env);
        expect(TestBed.inject(HeaderContext).value()).toMatchObject({
            title: "Gastos del grupo",
            backLink: `/grupo/${GROUP_ID}`,
        });
        expect(TestBed.inject(HeaderContext).value()?.action).toBeUndefined();
    });

    it("mientras llega la página muestra el esqueleto con aria-busy", async () => {
        const env = await setup();
        const history = () => query(env.el, "section[aria-label='Historial cronológico']");
        expect(query(env.el, "zx-expenses-skeleton").getAttribute("aria-busy")).toBe("true");
        expect(history().getAttribute("aria-busy")).toBe("true");
        await load(env);
        expect(env.el.querySelector("zx-expenses-skeleton")).toBeNull();
        expect(history().getAttribute("aria-busy")).toBe("false");
    });

    it("cada fila muestra icono, descripción, fecha, quién pagó, categoría, monto y «Tu parte»", async () => {
        const env = await setup();
        await load(env);
        expect(rows(env)).toHaveLength(3);
        const [rent, groceries, gift] = rows(env);
        expect(text(rent)).toContain("Renta de diciembre");
        expect(text(rent)).toContain("Pagaste tú");
        expect(text(rent)).toContain("Renta");
        expect(text(rent)).toContain("$12,000.00");
        expect(text(rent)).toContain("Tu parte: $4,000.00");
        expect(rent.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("home");
        expect(text(query(rent, "[data-testid='expense-meta-desktop']"))).toMatch(/ · Pagaste tú · Renta$/);
        expect(text(groceries)).toContain("Pagó Luis");
        expect(text(groceries)).toContain("Alimentos");
        expect(text(groceries)).toContain("$1,860.00");
        expect(text(groceries)).toContain("Tu parte: $465.00");
        expect(groceries.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("shopping_bag");
        expect(text(gift)).toContain("No participas");
        expect(text(gift)).toContain("$500.00");
    });

    it("la fila usa categoryName del gasto y no el catálogo: un nombre renombrado se ve sin recargarlo", async () => {
        const env = await setup();
        await load(env, { expenses: [expense({ categoryName: "Despensa y hogar" })] });
        const [row] = rows(env);
        expect(text(query(row as HTMLElement, "[data-testid='expense-meta-desktop']"))).toMatch(
            / · Pagó Luis · Despensa y hogar$/,
        );
        expect(env.http.match((r) => r.url === CATEGORIES_URL)).toHaveLength(0);
    });

    it.each(["Unknown", ""])(
        "categoryName %j omite el fragmento de categoría y deja conserva el icono del id",
        async (name) => {
            const env = await setup();
            await load(env, { expenses: [expense({ categoryName: name, paidBy: ANA_ID })] });
            const [row] = rows(env);
            const desktop = text(query(row, "[data-testid='expense-meta-desktop']"));
            const mobile = text(query(row, "[data-testid='expense-meta-mobile']"));
            expect(desktop).toMatch(/ · Pagaste tú$/);
            expect(mobile).toMatch(/ · Pagaste tú$/);
            expect(row.textContent).not.toContain("Unknown");
            expect(row.querySelector(".material-symbols-outlined")?.textContent.trim()).toBe("shopping_bag");
        },
    );

    it("la lista muestra la categoría de cada gasto aunque el catálogo falle", async () => {
        const auth = testAuth("MEMBER", ANA_ID);
        TestBed.configureTestingModule({
            providers: [
                provideRouter([
                    { path: "gastos-grupo", component: ExpensesListPageComponent },
                    { path: "gastos-grupo/:id", children: [] },
                ]),
                ...baseProviders(auth, vi.fn()),
            ],
        });
        const harness = await RouterTestingHarness.create();
        document.body.append(harness.fixture.nativeElement as HTMLElement);
        const http = TestBed.inject(HttpTestingController);
        await harness.navigateByUrl("/gastos-grupo");
        await flushActive(http, [FAMILIA]);
        TestBed.tick();
        const { body, init } = failure(500, "internal_server_error");
        http.expectOne((r) => r.url === CATEGORIES_URL).flush(body, init);
        await settle(harness.fixture);
        const [list] = listRequests(http);
        list.flush(expensePage(probeExpenses()));
        await settle(harness.fixture);
        const el = harness.fixture.nativeElement as HTMLElement;
        expect(el.querySelectorAll("zx-expense-row")).toHaveLength(3);
        expect(text(query(el, "[data-testid='expense-meta-desktop']"))).toMatch(/ · Renta$/);
        resetBody();
    });

    it("en móvil la fila nombra a quien pagó sin «Pagó» ni categoría, salvo cuando pagaste tú", async () => {
        const env = await setup();
        await load(env);
        const [rent, groceries] = rows(env);
        expect(text(query(rent as HTMLElement, "[data-testid='expense-meta-mobile']"))).toMatch(
            /^(Hoy|Ayer|\d+ \w+) · Pagaste tú · Renta$/,
        );
        expect(text(query(groceries as HTMLElement, "[data-testid='expense-meta-mobile']"))).toMatch(
            /^(Hoy|Ayer|\d+ \w+) · Luis$/,
        );
        expect(text(query(groceries as HTMLElement, "[data-testid='expense-meta-desktop']"))).toMatch(
            /^(Hoy|Ayer|\d+ \w+) · Pagó Luis · Alimentos$/,
        );
    });

    it("la fila calca el mockup: icono de 44 px, título truncado y «Tu parte» en primario solo si pagaste tú", async () => {
        const env = await setup();
        await load(env);
        const [rent, groceries] = rows(env);
        const icon = query(rent, "span.rounded-full");
        expect(icon.classList.contains("h-11")).toBe(true);
        expect(icon.classList.contains("w-11")).toBe(true);
        expect(query(rent as HTMLElement, "[data-testid='expense-title']").classList.contains("truncate")).toBe(true);
        expect(query(rent as HTMLElement, "[data-testid='share']").classList.contains("text-primary")).toBe(true);
        expect(
            query(groceries as HTMLElement, "[data-testid='share']").classList.contains("text-on-surface-variant"),
        ).toBe(true);
    });

    it("una descripción de 200 caracteres sin espacios no ensancha la fila", async () => {
        const env = await setup();
        await load(env, { expenses: [expense({ description: "x".repeat(200) })] });
        const row = rows(env)[0] as HTMLElement;
        expect(query(row, "[data-testid='expense-title']").classList.contains("truncate")).toBe(true);
        expect(query(row, "a > div").classList.contains("min-w-0")).toBe(true);
        expect(row.classList.contains("min-w-0")).toBe(true);
        expect(query(env.el, "li.zx-item-in").classList.contains("min-w-0")).toBe(true);
    });

    it("cada fila enlaza al detalle del gasto", async () => {
        const env = await setup();
        await load(env);
        expect(rows(env)[0]?.querySelector("a")?.getAttribute("href")).toBe(`/gastos-grupo/${RENT_ID}`);
    });

    it("un centavo entre dos se muestra sin dividir en el cliente", async () => {
        const env = await setup();
        await load(env, {
            expenses: [
                expense({
                    id: CENT_ID,
                    amountInCents: 1,
                    shares: [
                        [ANA_ID, 1],
                        [LUIS_ID, 0],
                    ],
                }),
                expense({
                    amountInCents: 1,
                    shares: [
                        [LUIS_ID, 1],
                        [ANA_ID, 0],
                    ],
                }),
            ],
        });
        expect(text(rows(env)[0])).toContain("Tu parte: $0.01");
        expect(text(rows(env)[1])).toContain("Tu parte: $0.00");
    });

    it("un administrador del sistema que no es miembro no ve línea de parte ni el alta", async () => {
        const env = await setup("SYSTEM_ADMIN");
        await load(env, {
            expenses: [probeExpenses()[2]],
            members: [member(LUIS_ID, "GROUP_ADMIN"), member(REA_ID, "MEMBER")],
        });
        expect(env.el.querySelectorAll("[data-testid='share']")).toHaveLength(0);
        expect(text(rows(env)[0])).not.toContain("No participas");
        expect(env.el.querySelector("a[href^='/gastos-grupo(modal:gasto-grupo/nuevo)']")).toBeNull();
    });

    it("el total del mes es el totalInCents de la página aunque traiga 20 de 45 gastos", async () => {
        const env = await setup();
        await load(env, {
            expenses: Array.from({ length: 20 }, (_, i) =>
                expense({ id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, "0")}` }),
            ),
            page: { total: 45, totalPages: 3, totalInCents: 1_445_900 },
        });
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("$14,459.00");
        expect(text(query(env.el, "[data-testid='total-label']"))).toBe("Total del mes:");
        expect(text(query(env.el, "[data-testid='total-label-mobile']"))).toBe("Total del mes");
        expect(env.el.querySelector("zx-pagination")).toBeNull();
        expect(query(env.el, "zx-movements-pager").textContent).toContain("Página 1 de 3");
    });

    it("cada carga es una sola petición a /gastos y ninguna al reporte", async () => {
        const env = await setup();
        const list = env.http.match((r) => r.url === EXPENSES_URL);
        expect(list).toHaveLength(1);
        expect(reportRequests(env.http)).toHaveLength(0);
        list[0].flush(expensePage(probeExpenses()));
        await settle(env.fixture);
        expect(reportRequests(env.http)).toHaveLength(0);
        expect(listRequests(env.http)).toHaveLength(0);
    });

    it("mientras la página carga el total es «—» y el monto aparece al llegar", async () => {
        const env = await setup();
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("—");
        await load(env, { page: { totalInCents: 987_650 } });
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("$9,876.50");
    });

    it("«Mes anterior» cambia la URL y repite solo la lista con mes=2026-11, con su propio total", async () => {
        const env = await setup();
        await load(env, { page: { totalInCents: 1_000_000 } });
        button(env, "Mes anterior")?.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/gastos-grupo?mes=2026-11");
        const [list] = listRequests(env.http);
        expect(list.request.params.get("mes")).toBe("2026-11");
        expect(reportRequests(env.http)).toHaveLength(0);
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("—");
        list.flush(expensePage(probeExpenses(), { totalInCents: 250_000 }));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("$2,500.00");
        expect(text(query(env.el, "[data-testid='period-label']"))).toBe("noviembre de 2026");
    });

    it("«Todos» quita el mes y muestra el dinero de todo lo filtrado, no el número de gastos", async () => {
        const env = await setup();
        await load(env);
        button(env, "Todos")?.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/gastos-grupo?mes=todos");
        expect(reportRequests(env.http)).toHaveLength(0);
        const [list] = listRequests(env.http);
        expect(list.request.params.has("mes")).toBe(false);
        expect(list.request.params.has("from")).toBe(false);
        list.flush(expensePage(probeExpenses(), { total: 45, totalPages: 3, totalInCents: 4_500_000 }));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("$45,000.00");
        expect(text(query(env.el, "[data-testid='period-total']"))).not.toContain("gastos");
        expect(text(query(env.el, "[data-testid='total-label']"))).toBe("Total:");
        expect(button(env, "Mes en curso")).toBeDefined();
    });

    it("la categoría añade categoria a la consulta y el total es el totalInCents que responde la lista", async () => {
        const env = await setup();
        await load(env);
        const select = query(env.el, "[data-testid='category-select']") as HTMLSelectElement;
        const labels = [...select.options].map((option) => option.textContent.trim());
        expect(labels[0]).toBe("Todas");
        expect(labels).toContain("Renta");
        expect(select.getAttribute("id")).toBe("expenses-category");
        expect(query(env.el, "label[for='expenses-category']").textContent.trim()).toBe("Categoría");
        select.value = RENTA_ID;
        select.dispatchEvent(new Event("change"));
        await settle(env.fixture);
        expect(env.router.url).toBe(`/gastos-grupo?categoria=${RENTA_ID}`);
        const [list] = listRequests(env.http);
        expect(list.request.params.get("categoria")).toBe(RENTA_ID);
        expect(reportRequests(env.http)).toHaveLength(0);
        list.flush(expensePage([probeExpenses()[0]], { totalInCents: 1_200_000 }));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("$12,000.00");
        expect(text(query(env.el, "[data-testid='total-label']"))).toBe("Total de Renta:");
        expect(text(query(env.el, "[data-testid='total-label-mobile']"))).toBe("Total de Renta");
    });

    it("una categoría que no está en el catálogo se descarta", async () => {
        const env = await setup("MEMBER", `/gastos-grupo?categoria=${categoryId(9)}`);
        const [list] = listRequests(env.http);
        expect(list.request.params.has("categoria")).toBe(false);
    });

    it("el total no depende de la página mostrada: la 2 conserva la cifra de todo lo filtrado", async () => {
        const env = await setup();
        await load(env, { page: { total: 45, totalPages: 3, totalInCents: 1_445_900 } });
        query(env.el, "[data-testid='pager-next']").click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/gastos-grupo?pagina=2");
        expect(reportRequests(env.http)).toHaveLength(0);
        const [list] = listRequests(env.http);
        expect(list.request.params.get("page")).toBe("2");
        list.flush(expensePage(probeExpenses(), { page: 2, total: 45, totalPages: 3, totalInCents: 1_445_900 }));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("$14,459.00");
    });

    it("si la lista falla se muestra su error y el total queda en «—», sin aviso de total", async () => {
        const env = await setup();
        const [list] = listRequests(env.http);
        const { body, init } = failure(500, "internal_server_error");
        list.flush(body, init);
        await settle(env.fixture);
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
        expect(text(query(env.el, "[data-testid='period-total']"))).toBe("—");
        expect(env.el.querySelector("[data-testid='total-failed']")).toBeNull();
        expect(env.el.textContent).not.toContain("No se pudo calcular el total.");
    });

    it("una página mayor que la última redirige a la última", async () => {
        const env = await setup("MEMBER", "/gastos-grupo?pagina=9");
        const [list] = listRequests(env.http);
        list.flush(expensePage([], { page: 9, total: 45, totalPages: 3 }));
        await settle(env.fixture);
        expect(env.router.url).toBe("/gastos-grupo?pagina=3");
    });

    it("sin hogar activo muestra «Todavía no tienes un hogar» con el enlace a /grupo", async () => {
        const env = await setup("MEMBER", "/gastos-grupo", []);
        expect(env.el.textContent).toContain("Todavía no tienes un hogar");
        expect(query(env.el, "a[href='/grupo']:not([data-testid='back-to-group'])").textContent.trim()).toBe(
            "Ir a Grupo familiar",
        );
        expect(query(env.el, "[data-testid='back-to-group']").getAttribute("href")).toBe("/grupo");
        expect(TestBed.inject(HeaderContext).value()?.backLink).toBe("/grupo");
        env.http.expectNone((r) => r.url === EXPENSES_URL);
    });

    it("«Volver al grupo» abre antes que la apertura y lleva al panel del hogar activo, también en la cabecera móvil", async () => {
        const env = await setup();
        await load(env);
        const back = query(env.el, "[data-testid='back-to-group']");
        expect(back.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(back)).toMatch(/Volver al grupo$/);
        expect(back.compareDocumentPosition(query(env.el, "[data-testid='expenses-opening']"))).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
        );
        expect(TestBed.inject(HeaderContext).value()?.backLink).toBe(`/grupo/${GROUP_ID}`);
    });

    it("con ActiveGroup cargando muestra el esqueleto y con error su reintento llama a refresh", async () => {
        const auth = testAuth();
        TestBed.configureTestingModule({
            providers: [
                provideRouter([{ path: "gastos-grupo", component: ExpensesListPageComponent }]),
                ...baseProviders(auth, vi.fn()),
            ],
        });
        const harness = await RouterTestingHarness.create();
        document.body.append(harness.fixture.nativeElement as HTMLElement);
        const http = TestBed.inject(HttpTestingController);
        await harness.navigateByUrl("/gastos-grupo");
        const el = harness.fixture.nativeElement as HTMLElement;
        TestBed.tick();
        await settle(harness.fixture);
        expect(el.querySelector("zx-expenses-skeleton")).not.toBeNull();
        const { body, init } = failure(500, "internal_server_error");
        http.match((r) => r.url === GROUPS_URL)[0]?.flush(body, init);
        await settle(harness.fixture);
        expect(el.querySelector("zx-error-state")).not.toBeNull();
        const refresh = vi.spyOn(TestBed.inject(ActiveGroup), "refresh");
        query(el, "zx-error-state button").click();
        expect(refresh).toHaveBeenCalledTimes(1);
        http.match((r) => r.url === GROUPS_URL).forEach((r) => {
            r.flush(groupPage([]));
        });
    });

    it("vacío del periodo con escritura ofrece «Agregar gasto»; para un lector solo el texto", async () => {
        const writer = await setup();
        await load(writer, { expenses: [] });
        expect(writer.el.textContent).toContain("No hay gastos en diciembre de 2026");
        expect(writer.el.querySelectorAll("a[href^='/gastos-grupo(modal:gasto-grupo/nuevo)']")).toHaveLength(2);
        resetBody();
        const reader = await setup("MEMBER", "/gastos-grupo", [FAMILIA], REA_ID);
        await load(reader, { expenses: [] });
        expect(reader.el.textContent).toContain("Cuando alguien registre un gasto, aparecerá aquí");
        expect(reader.el.querySelector("a[href^='/gastos-grupo(modal:gasto-grupo/nuevo)']")).toBeNull();
    });

    it("vacío con filtros ofrece «Limpiar filtros», que vuelve al mes en curso sin categoría", async () => {
        const env = await setup("MEMBER", `/gastos-grupo?mes=2026-11&categoria=${RENTA_ID}`);
        const [list] = listRequests(env.http);
        list.flush(expensePage([]));
        await settle(env.fixture);
        expect(env.el.textContent).toContain("Ningún gasto coincide con estos filtros");
        button(env, "Limpiar filtros")?.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/gastos-grupo");
    });

    it("un 500 muestra el error con «Reintentar», que repite la consulta", async () => {
        const env = await setup();
        const [list] = listRequests(env.http);
        const { body, init } = failure(500, "internal_server_error");
        list.flush(body, init);
        await settle(env.fixture);
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
        button(env, "Reintentar")?.click();
        await settle(env.fixture);
        expect(listRequests(env.http)).toHaveLength(1);
        expect(reportRequests(env.http)).toHaveLength(0);
    });

    it("la respuesta tardía de un intento anterior se descarta", async () => {
        const env = await setup();
        const [first] = listRequests(env.http);
        button(env, "Mes anterior")?.click();
        await settle(env.fixture);
        const [second] = listRequests(env.http);
        second.flush(expensePage([expense({ description: "Del mes anterior" })]));
        await settle(env.fixture);
        first.flush(expensePage([expense({ description: "Tardío" })]));
        await settle(env.fixture);
        expect(env.el.textContent).toContain("Del mes anterior");
        expect(env.el.textContent).not.toContain("Tardío");
    });

    it("cambiar de hogar activo consulta con otro grupo y vuelve a la página 1", async () => {
        const env = await setup("MEMBER", "/gastos-grupo?pagina=2", [FAMILIA, CASA]);
        const active = TestBed.inject(ActiveGroup);
        expect(active.activeId()).toBe(OTHER_GROUP_ID);
        active.select(GROUP_ID);
        await settle(env.fixture);
        const pending = listRequests(env.http);
        expect(env.router.url).toBe("/gastos-grupo");
        expect(pending.map((request) => request.request.params.get("grupo"))).toContain(GROUP_ID);
        expect(pending.at(-1)?.request.params.get("page")).toBe("1");
    });

    it("un 403 de la lista saca el hogar de ActiveGroup y pasa al siguiente", async () => {
        const env = await setup("MEMBER", "/gastos-grupo", [FAMILIA, CASA]);
        const active = TestBed.inject(ActiveGroup);
        const dropped = active.activeId();
        const [list] = listRequests(env.http);
        const { body, init } = failure(403, "forbidden");
        list.flush(body, init);
        await settle(env.fixture);
        expect(active.groups()?.map((g) => g.id)).not.toContain(dropped);
        expect(active.activeId()).not.toBe(dropped);
        const next = listRequests(env.http);
        expect(next.at(-1)?.request.params.get("grupo")).toBe(active.activeId());
    });

    it("un lector del grupo no ve «Agregar gasto» pero sí la lista", async () => {
        const env = await setup("MEMBER", "/gastos-grupo", [FAMILIA], REA_ID);
        await load(env);
        expect(env.el.querySelector("a[href^='/gastos-grupo(modal:gasto-grupo/nuevo)']")).toBeNull();
        expect(rows(env)).toHaveLength(3);
    });

    it("un lector global tampoco ve «Agregar gasto»", async () => {
        const env = await setup("READER");
        await load(env);
        expect(env.el.querySelector("a[href^='/gastos-grupo(modal:gasto-grupo/nuevo)']")).toBeNull();
    });

    it("el administrador del grupo ve «Agregar gasto» en la cabecera", async () => {
        const env = await setup();
        await load(env);
        expect(text(query(env.el, "a[href^='/gastos-grupo(modal:gasto-grupo/nuevo)']"))).toMatch(/Agregar gasto$/);
    });

    it("las filas entran escalonadas con zx-item-in y --zx-index", async () => {
        const env = await setup();
        await load(env);
        const items = [...env.el.querySelectorAll("ul > li.zx-item-in")] as HTMLElement[];
        expect(items.map((item) => item.style.getPropertyValue("--zx-index"))).toEqual(["0", "1", "2"]);
    });

    it("las categorías se piden una sola vez", async () => {
        const env = await setup();
        await load(env);
        env.http.expectNone((r) => r.url === CATEGORIES_URL);
    });
});

describe("ExpensesListPageComponent: recarga en vivo", () => {
    async function liveSetup(loadFirst = true) {
        const realtime = fakeRealtime();
        TestBed.overrideProvider(RealtimeClient, { useValue: realtime.client });
        const env = await setup();
        if (loadFirst) {
            await load(env);
        }
        return { ...env, realtime };
    }

    // Solo se simula el temporizador de coalescencia; el resto de la prueba corre con relojes reales.
    function trigger(env: Awaited<ReturnType<typeof liveSetup>>, message: Parameters<typeof env.realtime.emit>[0]) {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        env.realtime.emit(message);
        vi.advanceTimersByTime(500);
        vi.useRealTimers();
    }

    afterEach(() => {
        vi.useRealTimers();
    });

    it("un mensaje del hogar activo recarga lista y total en silencio, sin esqueleto, y refleja lo nuevo", async () => {
        const env = await liveSetup();
        const before = rows(env).length;
        expect(before).toBeGreaterThan(2);
        trigger(env, REAL_MESSAGES.expenseCreated);
        const lists = listRequests(env.http);
        expect(lists).toHaveLength(1);
        expect(params(lists[0] as never)).toMatchObject({ grupo: GROUP_ID, page: "1" });
        expect(env.el.querySelector("zx-expenses-skeleton")).toBeNull();
        expect(rows(env)).toHaveLength(before);
        expect(reportRequests(env.http)).toHaveLength(0);
        const shown = text(env.el.querySelector("[data-testid='period-total']"));
        expect(shown).not.toBe("—");
        lists[0]?.flush(expensePage(probeExpenses().slice(0, 2), { totalInCents: 777_000 }));
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(2);
        expect(text(env.el.querySelector("[data-testid='period-total']"))).toContain("7,770.00");
    });

    it("varios mensajes seguidos hacen una sola recarga", async () => {
        const env = await liveSetup();
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        env.realtime.emit(REAL_MESSAGES.expenseCreated);
        env.realtime.emit(REAL_MESSAGES.balanceChanged);
        env.realtime.emit({ ...REAL_MESSAGES.balanceChanged, id: "otro" });
        vi.advanceTimersByTime(5000);
        vi.useRealTimers();
        expect(listRequests(env.http)).toHaveLength(1);
    });

    it("un mensaje de otro hogar no recarga", async () => {
        const env = await liveSetup();
        trigger(env, { ...REAL_MESSAGES.balanceChanged, groupId: OTHER_GROUP_ID });
        expect(listRequests(env.http)).toHaveLength(0);
        expect(reportRequests(env.http)).toHaveLength(0);
    });

    it("un fallo silencioso conserva la lista y el total y no muestra error", async () => {
        const env = await liveSetup();
        const before = rows(env).length;
        const total = text(env.el.querySelector("[data-testid='period-total']"));
        trigger(env, REAL_MESSAGES.balanceChanged);
        const fail500 = failure(500);
        listRequests(env.http)[0]?.flush(fail500.body, fail500.init);
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(before);
        expect(env.el.querySelector("zx-error-state")).toBeNull();
        expect(text(env.el.querySelector("[data-testid='period-total']"))).toBe(total);
    });

    it("mientras la primera carga sigue en curso no pide otra", async () => {
        const env = await liveSetup(false);
        trigger(env, REAL_MESSAGES.balanceChanged);
        expect(listRequests(env.http)).toHaveLength(1);
    });
});

describe("ExpensesListPageComponent: refresco por el modal", () => {
    it("expense-saved recarga lista y total en silencio y refleja el gasto nuevo", async () => {
        const env = await setup();
        await load(env);
        const before = rows(env).length;
        TestBed.inject(ModalOutcome).emit({ type: "expense-saved", id: CENT_ID });
        const lists = listRequests(env.http);
        expect(lists).toHaveLength(1);
        expect(env.el.querySelector("zx-expenses-skeleton")).toBeNull();
        expect(rows(env)).toHaveLength(before);
        lists[0]?.flush(expensePage(probeExpenses().slice(0, 2), { totalInCents: 777_000 }));
        await settle(env.fixture);
        expect(rows(env)).toHaveLength(2);
        expect(text(env.el.querySelector("[data-testid='period-total']"))).toContain("7,770.00");
        expect(reportRequests(env.http)).toHaveLength(0);
    });

    it("otros eventos del modal no recargan la lista", async () => {
        const env = await setup();
        await load(env);
        TestBed.inject(ModalOutcome).emit({ type: "group-saved", id: GROUP_ID });
        expect(listRequests(env.http)).toHaveLength(0);
    });
});

describe("ExpensesListPageComponent: categorías del hogar (F69 R17, R19)", () => {
    const PETS = ownCategoryId(1);

    async function mount(url: string) {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([{ path: "gastos-grupo", component: ExpensesListPageComponent }]),
                ...baseProviders(testAuth(), vi.fn()),
            ],
        });
        const harness = await RouterTestingHarness.create();
        document.body.append(harness.fixture.nativeElement as HTMLElement);
        const http = TestBed.inject(HttpTestingController);
        await harness.navigateByUrl(url);
        await flushActive(http, [FAMILIA]);
        TestBed.tick();
        const el = harness.fixture.nativeElement as HTMLElement;
        return { harness, http, el, fixture: harness.fixture, router: TestBed.inject(Router) };
    }

    const list = () => categoryList([...householdCategories(), category(PETS, "Mascotas", { archived: true })]);

    it("el filtro ofrece activas y archivadas al final y acepta una propia en la dirección", async () => {
        const env = await mount(`/gastos-grupo?categoria=${PETS}`);
        expect(listRequests(env.http)).toHaveLength(0);
        env.http.expectOne(CATEGORIES_URL).flush(list());
        await settle(env.fixture);
        const [request] = listRequests(env.http);
        expect(request.request.params.get("categoria")).toBe(PETS);
        const select = query(env.el, "[data-testid='category-select']") as HTMLSelectElement;
        expect([...select.options].map((o) => o.textContent.trim()).at(-1)).toBe("Mascotas (archivada)");
        expect(select.value).toBe(PETS);
    });

    it("sin filtro en la dirección la lista no espera a las categorías ni se repite al llegar", async () => {
        const env = await mount("/gastos-grupo");
        const first = listRequests(env.http);
        expect(first).toHaveLength(1);
        env.http.expectOne(CATEGORIES_URL).flush(list());
        await settle(env.fixture);
        expect(listRequests(env.http)).toHaveLength(0);
    });
});
