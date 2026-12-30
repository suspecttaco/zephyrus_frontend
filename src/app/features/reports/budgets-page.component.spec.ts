import { category, ownCategoryId } from "@app/core/categories/categories-testing";
import { categoryList } from "@app/core/categories/categories-testing";
import { query } from "@app/testing/dom";
import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { ModalOutcome } from "@app/shared/modal/modal-outcome.service";
import { group, GROUP_ID, LUIS_ID, OTHER_GROUP_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { REAL_MESSAGES } from "@app/core/realtime/realtime-fixtures";
import { budget, budgetPage, budgetReport, budgetRow, RENTA_ID, threeBudgets } from "./reports-fixtures";
import {
    BUDGET_REPORT_URL,
    BUDGETS_URL,
    byTestId,
    allByTestId,
    CATEGORIES_URL,
    flushGroups,
    links,
    open,
    params,
    must,
    resetBody,
    settle,
    setup,
    text,
    type Env,
    type Replies,
    type Table,
} from "./reports-testing";

const reportTable = (report = budgetReport(threeBudgets())): Table => ({
    report: { url: BUDGET_REPORT_URL, fallback: { data: report } },
    categories: { url: CATEGORIES_URL, fallback: categoryList() },
});

const openMonth = (report = budgetReport(threeBudgets()), options = {}, replies: Replies = {}, url = "/presupuestos") =>
    open(url, reportTable(report), options, replies);

const NEW_BUDGET = "/presupuestos(modal:presupuesto/nuevo)";

const progress = (env: Pick<Env, "el">) =>
    allByTestId(env, "budget-card").map((card) => card.querySelector("zx-progress-bar"));

afterEach(() => {
    resetBody();
});

describe("BudgetsPage: presupuestos del mes (R2, R3)", () => {
    it("pide el reporte con grupo y mes, nada más", async () => {
        const env = await openMonth();
        const [request] = env.seen["report"] ?? [];
        expect(request).toBeDefined();
        expect(params(must(request))).toEqual({ grupo: GROUP_ID, mes: "2026-12" });
        expect(text(env.el.querySelector("h1"))).toBe("Presupuestos");
        expect(text(byTestId(env, "help"))).toContain("Lo que el hogar planea gastar");
    });

    it("pinta tres tarjetas con estado en texto, icono y color distinto, y la barra acotada a 100", async () => {
        const env = await openMonth();
        const cards = allByTestId(env, "budget-card");
        expect(cards.map((card) => card.getAttribute("data-state"))).toEqual(["normal", "warning", "exceeded"]);
        expect(cards.map((card) => text(card.querySelector("[data-testid='state']")))).toEqual([
            "Dentro del presupuesto",
            "Cerca del límite",
            "Excedido",
        ]);
        expect(
            cards.map((card) =>
                card.querySelector("[data-testid='state'] .material-symbols-outlined")?.textContent.trim(),
            ),
        ).toEqual(["check_circle", "warning", "error"]);
        expect(progress(env).map((bar) => bar?.getAttribute("aria-valuenow"))).toEqual(["45", "88", "100"]);
        const fills = progress(env).map((bar) => bar?.firstElementChild?.className ?? "");
        expect(fills[0]).toContain("bg-success".replace("success", "primary"));
        expect(fills[1]).toContain("bg-warning");
        expect(fills[2]).toContain("bg-error");
        expect(progress(env)[2]?.classList.contains("bg-surface-container")).toBe(true);
        expect(progress(env)[2]?.classList.contains("bg-error-container")).toBe(false);
        expect(text(must(cards[1]).querySelector("[data-testid='amounts']"))).toBe("$3,520.00 de $4,000.00");
        expect(text(must(cards[2]).querySelector("[data-testid='percent']"))).toBe("111.4 %");
        expect(text(must(cards[2]).querySelector("[data-testid='message']"))).toBe(
            "Excedido por $250.00 este periodo.",
        );
        expect(text(must(cards[1]).querySelector("[data-testid='message']"))).toBe(
            "Aviso: superaste el 80 % del presupuesto.",
        );
        expect(must(cards[0]).querySelector("[data-testid='message']")).toBeNull();
    });

    it("respeta el orden del servidor y muestra el periodo con el último día incluido", async () => {
        const env = await openMonth();
        const names = allByTestId(env, "budget-card").map((card) => text(card.querySelector("h2")));
        expect(names).toEqual(["Renta", "Alimentos", "Servicios"]);
        expect(text(must(allByTestId(env, "budget-card")[0]).querySelector("[data-testid='period']"))).toBe(
            "1 dic – 31 dic de 2026",
        );
    });

    it.each([
        [80, false, "80 %", "warning"],
        [99.96, false, "99.9 %", "warning"],
        [500, true, "500 %", "exceeded"],
    ] as const)(
        "usedPercent %s (exceeded %s) se muestra como «%s» en estado %s",
        async (usedPercent, exceeded, label, state) => {
            const env = await openMonth(budgetReport([budgetRow({ usedPercent, exceeded })]));
            const card = must(allByTestId(env, "budget-card")[0]);
            expect(text(card.querySelector("[data-testid='percent']"))).toBe(label);
            expect(card.getAttribute("data-state")).toBe(state);
        },
    );

    it("el resumen muestra límite, consumido, desvío con signo y porcentaje o raya si es null", async () => {
        const env = await openMonth(
            budgetReport([budgetRow()], {
                totals: {
                    limitInCents: 400_000,
                    consumedInCents: 352_000,
                    deviationInCents: -48_000,
                    usedPercent: null,
                },
            }),
        );
        const totals = text(byTestId(env, "totals"));
        expect(totals).toContain("Límite total $4,000.00");
        expect(totals).toContain("Consumido $3,520.00");
        expect(totals).toContain("Desvío -$480.00");
        expect(text(byTestId(env, "total-used"))).toBe("—");
    });

    it("el consumo mostrado es el del servidor: no se calcula nada en el cliente", async () => {
        const env = await openMonth(
            budgetReport([budgetRow({ consumedInCents: 123_456, usedPercent: 31 })], {
                totals: { limitInCents: 999, consumedInCents: 777, deviationInCents: 1, usedPercent: 12.5 },
            }),
        );
        expect(text(byTestId(env, "totals"))).toContain("Consumido $7.77");
        expect(text(must(allByTestId(env, "budget-card")[0]).querySelector("[data-testid='amounts']"))).toContain(
            "$1,234.56",
        );
    });

    it("la nota de periodo largo solo aparece cuando el presupuesto excede el mes", async () => {
        const env = await openMonth(
            budgetReport([
                budgetRow(),
                budgetRow({
                    budgetId: "b0000000-0000-4000-8000-0000000000aa",
                    periodStart: "2026-10-10T06:00:00.000Z",
                    periodEnd: "2027-03-01T06:00:00.000Z",
                }),
            ]),
        );
        const notes = allByTestId(env, "budget-card").map(
            (card) => card.querySelector("[data-testid='long-period']") !== null,
        );
        expect(notes).toEqual([false, true]);
        expect(text(env.el.querySelector("[data-testid='long-period']"))).toBe(
            "El consumo corresponde a todo el periodo del presupuesto.",
        );
    });

    it("«Gasto sin presupuesto» solo con filas y su enlace de registro solo con permiso", async () => {
        const report = budgetReport(threeBudgets(), {
            unbudgeted: [{ categoryId: RENTA_ID, categoryName: "Transporte", spentInCents: 51_000 }],
        });
        const admin = await openMonth(report);
        const block = must(byTestId(admin, "unbudgeted"));
        expect(text(block)).toContain("Gasto sin presupuesto");
        expect(text(block)).toContain("Transporte");
        expect(text(block)).toContain("$510.00");
        const link = [...block.querySelectorAll("a")].find((a) => text(a) === "Registrar presupuesto");
        expect(link?.getAttribute("href")).toBe(`/presupuestos(modal:presupuesto/nuevo;categoria=${RENTA_ID})`);
        resetBody();
        const none = await openMonth(budgetReport(threeBudgets()));
        expect(byTestId(none, "unbudgeted")).toBeNull();
        resetBody();
        const member = await openMonth(report, { me: LUIS_ID });
        expect([...must(byTestId(member, "unbudgeted")).querySelectorAll("a")]).toHaveLength(0);
    });

    it("vacío: con permiso ofrece registrar y sin él no", async () => {
        const empty = budgetReport([], {
            totals: { limitInCents: 0, consumedInCents: 0, deviationInCents: 0, usedPercent: null },
        });
        const admin = await openMonth(empty);
        expect(text(admin.el)).toContain("No hay presupuestos para este mes.");
        expect(
            links(admin).some((a) => text(a) === "Registrar presupuesto" && a.getAttribute("href") === NEW_BUDGET),
        ).toBe(true);
        resetBody();
        const member = await openMonth(empty, { me: LUIS_ID });
        expect(text(member.el)).toContain("No hay presupuestos para este mes.");
        expect(links(member).some((a) => text(a) === "Registrar presupuesto")).toBe(false);
    });

    it("muestra «Nuevo presupuesto» solo a quien administra y la nota de solo lectura al resto", async () => {
        const admin = await openMonth();
        expect(byTestId(admin, "register")?.getAttribute("href")).toBe(NEW_BUDGET);
        expect(byTestId(admin, "read-only-note")).toBeNull();
        resetBody();
        for (const me of [LUIS_ID, REA_ID]) {
            const env = await openMonth(budgetReport(threeBudgets()), { me });
            expect(byTestId(env, "register")).toBeNull();
            expect(text(byTestId(env, "read-only-note"))).toBe("Tu rol en este hogar es de solo lectura.");
            resetBody();
        }
        const reader = await openMonth(budgetReport(threeBudgets()), { role: "READER" });
        expect(byTestId(reader, "register")).toBeNull();
        expect(byTestId(reader, "read-only-note")).not.toBeNull();
    });

    it("el mes sale de la URL y cambiarlo pide el mes nuevo; la respuesta tardía del anterior se descarta", async () => {
        const env = await openMonth(budgetReport(threeBudgets()), {}, {}, "/presupuestos?mes=2026-09");
        expect(params(must(must(env.seen["report"])[0]))).toEqual({ grupo: GROUP_ID, mes: "2026-09" });
        query(env.el, "[data-testid='month-next']").click();
        await settle(env.fixture);
        const late = env.http.match((r) => r.url === BUDGET_REPORT_URL);
        expect(late).toHaveLength(1);
        expect(env.router.url).toBe("/presupuestos?mes=2026-10");
        query(env.el, "[data-testid='month-next']").click();
        await settle(env.fixture);
        const [latest] = env.http.match((r) => r.url === BUDGET_REPORT_URL);
        expect(params(must(latest))["mes"]).toBe("2026-11");
        must(latest).flush({ data: budgetReport([budgetRow({ categoryName: "Nueva" })]) });
        await settle(env.fixture);
        must(late[0]).flush({ data: budgetReport([budgetRow({ categoryName: "Vieja" })]) });
        await settle(env.fixture);
        expect(text(env.el)).toContain("Nueva");
        expect(text(env.el)).not.toContain("Vieja");
    });

    it("el mes en curso no se escribe en la URL y no hay «Este mes»", async () => {
        const env = await openMonth(budgetReport(threeBudgets()), {}, {}, "/presupuestos?mes=2026-12");
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos");
        query(env.el, "[data-testid='month-previous']").click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos?mes=2026-11");
        expect(byTestId(env, "month-today")).toBeNull();
        query(env.el, "[data-testid='month-next']").click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos");
    });

    it("pulsar «Por mes» estando en otro mes vuelve al mes actual", async () => {
        const env = await openMonth(budgetReport(threeBudgets()), {}, {}, "/presupuestos?mes=2026-09");
        const chip = must(
            [...env.el.querySelectorAll<HTMLElement>("zx-chip-group button")].find((b) => text(b) === "Por mes"),
        );
        chip.click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos");
        const [latest] = env.http.match((r) => r.url === BUDGET_REPORT_URL);
        expect(params(must(latest))["mes"]).toBe("2026-12");
    });

    it("un error del bloque muestra «Reintentar» y repite solo su consulta", async () => {
        const env = await openMonth(budgetReport(threeBudgets()), {}, { report: { fail: 500 } });
        expect(env.el.textContent).toContain("Reintentar");
        const retry = must([...env.el.querySelectorAll("button")].find((b) => text(b) === "Reintentar"));
        retry.click();
        await settle(env.fixture);
        const again = env.http.match((r) => r.url === BUDGET_REPORT_URL);
        expect(again).toHaveLength(1);
        must(again[0]).flush({ data: budgetReport(threeBudgets()) });
        await settle(env.fixture);
        expect(allByTestId(env, "budget-card")).toHaveLength(3);
    });

    it("el esqueleto se ve mientras llega la respuesta", async () => {
        const env = await openMonth(budgetReport(threeBudgets()), {}, { report: "hold" });
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(env.el.querySelector("div[aria-busy='true'] zx-skeleton")).not.toBeNull();
    });

    it("un 403 descarta el hogar", async () => {
        const env = await openMonth(budgetReport(threeBudgets()), {}, { report: { fail: 403, code: "forbidden" } });
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
        expect(text(env.el)).toContain("Todavía no tienes un hogar");
    });
});

describe("BudgetsPage: calca del mockup (F46 R1)", () => {
    it("volver al grupo, kicker, pestañas, chips de periodo y regiones", async () => {
        const env = await openMonth();
        expect(byTestId(env, "back-to-group")?.getAttribute("href")).toBe(`/grupo/${GROUP_ID}`);
        expect(text(byTestId(env, "back-to-group"))).toContain("Volver al grupo");
        expect(text(byTestId(env, "kicker"))).toBe("Hogar · Familia Gómez");
        const tablist = must(env.el.querySelector("[role='tablist']"));
        expect(tablist.getAttribute("aria-label")).toBe("Vistas de presupuestos");
        expect([...tablist.querySelectorAll("[role='tab']")].map((tab) => text(tab))).toEqual([
            "Presupuestos",
            "Reportes del hogar",
        ]);
        expect(tablist.querySelector("[aria-selected='true']")?.textContent.trim()).toBe("Presupuestos");
        expect([...env.el.querySelectorAll("zx-chip-group button")].map((chip) => text(chip))).toEqual([
            "Por mes",
            "Todos los periodos",
        ]);
        expect(env.el.querySelector("section[aria-label='Selector de periodo']")).not.toBeNull();
        expect(byTestId(env, "totals")?.getAttribute("aria-label")).toBe("Resumen de presupuestos");
        expect(env.el.querySelector("ul[aria-label='Presupuestos por categoría']")).not.toBeNull();
    });

    it("el alta desde el modal recarga el mes a la vista sin esqueleto", async () => {
        const env = await openMonth();
        TestBed.inject(ModalOutcome).emit({ type: "budget-saved", id: "x" });
        await settle(env.fixture);
        expect(allByTestId(env, "budget-card")).toHaveLength(3);
        const [request] = env.http.match((r) => r.url === BUDGET_REPORT_URL);
        must(request).flush({ data: budgetReport([budgetRow()]) });
        await settle(env.fixture);
        expect(allByTestId(env, "budget-card")).toHaveLength(1);
    });
});

describe("BudgetsPage: hogar activo (R2, R17)", () => {
    it("sin hogares ofrece crear uno; en error el reintento llama a refresh", async () => {
        const env = await setup();
        await flushGroups(env, []);
        expect(text(env.el)).toContain("Todavía no tienes un hogar");
        expect(links(env).some((a) => a.getAttribute("href") === "/grupo/nuevo")).toBe(true);
        resetBody();
        const broken = await setup();
        TestBed.tick();
        for (const request of broken.http.match((r) => r.url.endsWith("/grupohogares"))) {
            request.flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        }
        await settle(broken.fixture);
        const retry = must([...broken.el.querySelectorAll("button")].find((b) => text(b) === "Reintentar"));
        retry.click();
        await settle(broken.fixture);
        expect(broken.http.match((r) => r.url.endsWith("/grupohogares")).length).toBeGreaterThan(0);
    });

    it("mientras el hogar carga se ve el esqueleto de página", async () => {
        const env = await setup();
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(env.http.match((r) => r.url === BUDGET_REPORT_URL)).toHaveLength(0);
    });

    it("cambiar de hogar pide con el grupo nuevo y descarta la respuesta tardía del anterior", async () => {
        const env = await setup();
        await flushGroups(env, [group(), group({ id: OTHER_GROUP_ID, name: "Zona norte" })]);
        const first = env.http.match((r) => r.url === BUDGET_REPORT_URL);
        expect(first).toHaveLength(1);
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        await settle(env.fixture);
        const second = env.http.match((r) => r.url === BUDGET_REPORT_URL);
        expect(params(must(second[0]))["grupo"]).toBe(OTHER_GROUP_ID);
        must(second[0]).flush({ data: budgetReport([budgetRow({ categoryName: "Del otro hogar" })]) });
        await settle(env.fixture);
        must(first[0]).flush({ data: budgetReport([budgetRow({ categoryName: "Del primero" })]) });
        await settle(env.fixture);
        expect(text(env.el)).toContain("Del otro hogar");
        expect(text(env.el)).not.toContain("Del primero");
    });

    it("«Actualizar» repite la consulta conservando lo mostrado hasta que llega la nueva", async () => {
        const env = await openMonth();
        must(byTestId(env, "refresh")).click();
        await settle(env.fixture);
        expect(allByTestId(env, "budget-card")).toHaveLength(3);
        expect(byTestId(env, "refresh")?.getAttribute("aria-busy")).toBe("true");
        const [request] = env.http.match((r) => r.url === BUDGET_REPORT_URL);
        must(request).flush({ data: budgetReport([budgetRow()]) });
        await settle(env.fixture);
        expect(allByTestId(env, "budget-card")).toHaveLength(1);
    });

    it("la señal de balance del hogar activo recarga una sola vez en 500 ms y la de otro hogar no", async () => {
        const env = await openMonth();
        vi.useFakeTimers();
        try {
            env.realtime.emit({ ...REAL_MESSAGES.balanceChanged, groupId: OTHER_GROUP_ID });
            vi.advanceTimersByTime(600);
            expect(env.http.match((r) => r.url === BUDGET_REPORT_URL)).toHaveLength(0);
            env.realtime.emit(REAL_MESSAGES.balanceChanged);
            env.realtime.emit(REAL_MESSAGES.expenseCreated);
            vi.advanceTimersByTime(499);
            expect(env.http.match((r) => r.url === BUDGET_REPORT_URL)).toHaveLength(0);
            vi.advanceTimersByTime(1);
            const reloads = env.http.match((r) => r.url === BUDGET_REPORT_URL);
            expect(reloads).toHaveLength(1);
            expect(params(must(reloads[0]))).toEqual({ grupo: GROUP_ID, mes: "2026-12" });
            expect(allByTestId(env, "budget-card")).toHaveLength(3);
        } finally {
            vi.useRealTimers();
        }
    });

    it("cambiar de persona reinicia lo mostrado", async () => {
        const env = await openMonth();
        env.auth.user.set({ ...env.auth.user(), id: LUIS_ID });
        TestBed.tick();
        await settle(env.fixture);
        expect(allByTestId(env, "budget-card")).toHaveLength(0);
        await flushGroups(env);
        expect(env.http.match((r) => r.url === BUDGET_REPORT_URL)).toHaveLength(1);
    });
});

describe("BudgetsPage: todos los periodos (R4)", () => {
    const allTable = (
        data = [
            budget({
                id: "b0000000-0000-4000-8000-0000000000b1",
                periodStart: "2026-12-01T06:00:00.000Z",
                periodEnd: "2027-01-01T06:00:00.000Z",
            }),
            budget({
                id: "b0000000-0000-4000-8000-0000000000b2",
                categoryId: RENTA_ID,
                periodStart: "2027-01-01T06:00:00.000Z",
                periodEnd: "2027-02-01T06:00:00.000Z",
            }),
            budget({
                id: "b0000000-0000-4000-8000-0000000000b3",
                categoryId: "c0000000-0000-4000-8000-0000000000ff",
                periodStart: "2026-11-01T06:00:00.000Z",
                periodEnd: "2026-12-01T06:00:00.000Z",
            }),
        ],
        page = {},
    ): Table => ({
        all: { url: BUDGETS_URL, fallback: budgetPage(data, page) },
        categories: { url: CATEGORIES_URL, fallback: categoryList() },
    });

    it("pide la lista con los parámetros exactos y deriva el estado temporal del reloj", async () => {
        const env = await open("/presupuestos?mes=todos", allTable());
        expect(params(must(must(env.seen["all"])[0]))).toEqual({
            grupo: GROUP_ID,
            sortBy: "periodStart",
            order: "desc",
            limit: "20",
            page: "1",
        });
        const rows = allByTestId(env, "budget-row");
        expect(rows.map((row) => text(row.querySelector("[data-testid='phase']")))).toEqual([
            "Vigente",
            "Futuro",
            "Terminado",
        ]);
        expect(rows.map((row) => text(row.querySelector("p")))).toEqual(["Alimentos", "Renta", "Categoría eliminada"]);
        expect(text(must(rows[0]).querySelector("[data-testid='limit']"))).toBe("$4,000.00");
        const link = must(rows[2]).querySelector("a");
        expect(link?.getAttribute("href")).toBe("/presupuestos?mes=2026-11");
        expect(text(link)).toBe("Elige un mes para ver el consumo");
        expect(text(byTestId(env, "total"))).toBe("3 presupuestos");
    });

    it.each([
        ["2026-12-01T05:59:59.999Z", "Futuro"],
        ["2026-12-01T06:00:00.000Z", "Vigente"],
        ["2027-01-01T05:59:59.999Z", "Vigente"],
        ["2027-01-01T06:00:00.000Z", "Terminado"],
    ])("con ahora=%s el presupuesto de diciembre es %s", async (now, label) => {
        const env = await open("/presupuestos?mes=todos", allTable([budget()]), { now });
        expect(text(must(allByTestId(env, "budget-row")[0]).querySelector("[data-testid='phase']"))).toBe(label);
    });

    it("pagina y ajusta una página fuera de rango", async () => {
        const env = await open(
            "/presupuestos?mes=todos&pagina=9",
            allTable([budget()], { page: 2, total: 21, totalPages: 2 }),
        );
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos?mes=todos&pagina=2");
        expect(env.el.querySelector("zx-movements-pager")).not.toBeNull();
    });

    it("vacío, error y cambio de vista", async () => {
        const empty = await open("/presupuestos?mes=todos", allTable([]));
        expect(text(empty.el)).toContain("Este hogar aún no tiene presupuestos.");
        resetBody();
        const failed = await open("/presupuestos?mes=todos", allTable(), {}, { all: { fail: 500 } });
        expect(text(failed.el)).toContain("Reintentar");
        resetBody();
        const env = await open("/presupuestos", reportTable());
        const chip = must(
            [...env.el.querySelectorAll("zx-chip-group button")].find((b) => text(b) === "Todos los periodos"),
        );
        (chip as HTMLElement).click();
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos?mes=todos");
        expect(env.http.match((r) => r.url === BUDGETS_URL)).toHaveLength(1);
    });
});

describe("BudgetsPageComponent: categorías archivadas (F69 R19, R22)", () => {
    const PETS = ownCategoryId(1);

    it("el gasto sin presupuesto de una archivada no ofrece registrar y usa el nombre del servidor", async () => {
        const report = budgetReport(threeBudgets(), {
            unbudgeted: [
                { categoryId: PETS, categoryName: "Mascotas", spentInCents: 100 },
                { categoryId: RENTA_ID, categoryName: "Renta", spentInCents: 200 },
            ],
        });
        const env = await openMonth(
            report,
            {},
            {
                categories: { body: categoryList([category(PETS, "Mascotas", { archived: true })]) },
            },
        );
        const block = must(byTestId(env, "unbudgeted"));
        expect(text(block)).toContain("Mascotas");
        const links = [...block.querySelectorAll("a")].map((a) => a.getAttribute("href"));
        expect(links).toEqual([`/presupuestos(modal:presupuesto/nuevo;categoria=${RENTA_ID})`]);
    });
});

describe("BudgetsPageComponent: lista de categorías en error (F69 R22)", () => {
    it("no ofrece registrar mientras no se sabe qué categorías están archivadas", async () => {
        const report = budgetReport(threeBudgets(), {
            unbudgeted: [{ categoryId: RENTA_ID, categoryName: "Renta", spentInCents: 200 }],
        });
        const env = await openMonth(report, {}, { categories: { fail: 500 } });
        const block = must(byTestId(env, "unbudgeted"));
        expect(text(block)).toContain("Renta");
        expect(block.querySelectorAll("a")).toHaveLength(0);
    });
});
