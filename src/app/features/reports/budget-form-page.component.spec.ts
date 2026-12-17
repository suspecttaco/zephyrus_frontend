import { query } from "@app/testing/dom";
import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { group, GROUP_ID, LUIS_ID, OTHER_GROUP_ID, trio } from "@app/core/groups/group-fixtures";
import type { BudgetFormPageComponent } from "./budget-form-page.component";
import { ALIMENTOS_ID, budget, categoryPage } from "./reports-fixtures";
import {
    answer,
    BUDGETS_URL,
    byTestId,
    CATEGORIES_URL,
    choose,
    failure,
    fill,
    flushGroups,
    MEMBERS_URL,
    open,
    must,
    resetBody,
    selectOf,
    rosterTable,
    settle,
    setup,
    text,
    toastMessages,
    type Env,
    type Table,
} from "./reports-testing";

const table = (): Table => ({ categories: { url: CATEGORIES_URL, fallback: categoryPage() } });
const openForm = (query = "", options = {}) => open(`/presupuestos/nuevo${query}`, table(), options);

function hasUnsaved(env: Pick<Env, "harness">): boolean {
    const page = env.harness.routeDebugElement?.componentInstance as BudgetFormPageComponent | undefined;
    return must(page).hasUnsavedChanges();
}

const posts = (env: Pick<Env, "http">) => env.http.match((r) => r.method === "POST" && r.url === BUDGETS_URL);

async function submit(env: Env): Promise<void> {
    must(byTestId(env, "submit")).click();
    await settle(env.fixture);
}

function fillValid(env: Env, amount = "4000.10"): void {
    choose(env, "Categoría", ALIMENTOS_ID);
    fill(env, "Límite", amount);
}

afterEach(() => {
    resetBody();
});

describe("BudgetFormPage (R5, R16)", () => {
    it("muestra los campos y el aviso fijo de que no se edita ni se elimina", async () => {
        const env = await openForm();
        expect(text(env.el.querySelector("h1"))).toBe("Registrar presupuesto");
        expect(text(byTestId(env, "no-edit"))).toBe(
            "Un presupuesto no se puede editar ni eliminar después; si te equivocas, tendrás que dejarlo hasta que termine su periodo.",
        );
        expect([...env.el.querySelectorAll("label")].map((l) => text(l))).toEqual(
            expect.arrayContaining(["Categoría", "Límite"]),
        );
        expect(env.el.querySelector("zx-month-stepper")).not.toBeNull();
    });

    it("«Un mes» envía un solo POST con el cuerpo exacto y vuelve al mes con el aviso", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const [request] = posts(env);
        expect(must(request).request.body).toEqual({
            groupId: GROUP_ID,
            categoryId: ALIMENTOS_ID,
            limitAmountInCents: 400_010,
            periodStart: "2026-12-01T00:00:00-06:00",
            periodEnd: "2027-01-01T00:00:00-06:00",
        });
        expect(must(request).request.headers.has("Idempotency-Key")).toBe(false);
        must(request).flush(budget(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos");
        expect(toastMessages()).toContain("Presupuesto registrado.");
    });

    it("«Otro periodo» incluye el día «Hasta»: periodEnd es el inicio del día siguiente", async () => {
        const env = await openForm();
        query(env.el, "[role='radio']:not([aria-checked='true'])").click();
        env.fixture.detectChanges();
        fillValid(env, "250");
        fill(env, "Desde", "2026-12-01");
        fill(env, "Hasta", "2026-12-15");
        await submit(env);
        const [request] = posts(env);
        expect(must(request).request.body).toMatchObject({
            limitAmountInCents: 25_000,
            periodStart: "2026-12-01T00:00:00-06:00",
            periodEnd: "2026-12-16T00:00:00-06:00",
        });
    });

    it("un mes futuro navega al mes de periodStart con el parámetro", async () => {
        const env = await openForm();
        fillValid(env);
        query(env.el, "[data-testid='month-next']").click();
        await settle(env.fixture);
        await submit(env);
        const [request] = posts(env);
        expect(must(request).request.body).toMatchObject({ periodStart: "2027-01-01T00:00:00-06:00" });
        must(request).flush(
            budget({ periodStart: "2027-01-01T06:00:00.000Z", periodEnd: "2027-02-01T06:00:00.000Z" }),
            {
                status: 201,
                statusText: "Created",
            },
        );
        await settle(env.fixture);
        expect(env.router.url).toBe("/presupuestos?mes=2027-01");
    });

    it.each([["0"], [""], ["-4"]])("el límite %j no se envía", async (amount) => {
        const env = await openForm();
        choose(env, "Categoría", ALIMENTOS_ID);
        fill(env, "Límite", amount);
        await submit(env);
        expect(posts(env)).toHaveLength(0);
        expect(text(env.el)).toContain("Escribe un límite válido");
    });

    it("la categoría es obligatoria", async () => {
        const env = await openForm();
        fill(env, "Límite", "10");
        await submit(env);
        expect(posts(env)).toHaveLength(0);
        expect(text(env.el)).toContain("Elige una categoría.");
    });

    it.each([
        ["2026-12-10", "2026-12-09", "anterior a «Desde»".replace("anterior a «Desde»", "anterior")],
        ["2028-01-01", "2029-01-01", "366 días"],
    ])("el periodo %s a %s se rechaza antes de enviar (%s)", async (from, to, fragment) => {
        const env = await openForm();
        query(env.el, "[role='radio']:not([aria-checked='true'])").click();
        env.fixture.detectChanges();
        fillValid(env);
        fill(env, "Desde", from);
        fill(env, "Hasta", to);
        await submit(env);
        expect(posts(env)).toHaveLength(0);
        expect(text(env.el)).toContain(fragment);
    });

    it("366 días exactos se envían", async () => {
        const env = await openForm();
        query(env.el, "[role='radio']:not([aria-checked='true'])").click();
        env.fixture.detectChanges();
        fillValid(env);
        fill(env, "Desde", "2028-01-01");
        fill(env, "Hasta", "2028-12-31");
        await submit(env);
        expect(posts(env)).toHaveLength(1);
    });

    it("un doble toque síncrono hace un solo POST", async () => {
        const env = await openForm();
        fillValid(env);
        const form = must(env.el.querySelector("form"));
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(env.fixture);
        expect(posts(env)).toHaveLength(1);
    });

    it("409 dice que se cruza y deja los datos intactos; sin segundo POST", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(409, "conflict");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        expect(text(env.el)).toContain("Ya existe un presupuesto de esa categoría que se cruza con ese periodo.");
        expect(selectOf(env.el).value).toBe(ALIMENTOS_ID);
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
    });

    it("422 usa la frase de causas posibles", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(422, "unprocessable_entity");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        expect(text(env.el)).toContain(
            "No se pudo registrar: revisa que la categoría exista y que el periodo no pase de 366 días.",
        );
    });

    it("400 se ve en el campo que corresponde", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        must(posts(env)[0]).flush(
            {
                error: {
                    code: "invalid_request",
                    message: "x",
                    details: [{ field: "limitAmountInCents", message: "Must be at least 1 value." }],
                },
            },
            { status: 400, statusText: "e" },
        );
        await settle(env.fixture);
        expect(text(env.el)).toContain("Escribe un límite válido");
    });

    it("429 informa el tiempo de espera", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(429, "too_many_requests", { "Retry-After": "9" });
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        expect(text(env.el)).toContain("Espera 9 segundos");
    });

    it.each([[500], [503]])("un %i queda como no confirmado, con «Revisar» y sin reintentar", async (status) => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(status, status === 503 ? "service_unavailable" : "internal_server_error");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        expect(text(byTestId(env, "unknown-panel"))).toContain(
            "No pudimos confirmar si se guardó. Revisa tus presupuestos antes de reintentar.",
        );
        expect(text(byTestId(env, "review"))).toBe("Revisar");
        expect(selectOf(env.el).value).toBe(ALIMENTOS_ID);
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
    });

    it("un error de red también queda como no confirmado", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        must(posts(env)[0]).error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(byTestId(env, "unknown-panel")?.textContent).toContain("No pudimos confirmar");
    });

    it("403 muestra el texto de permiso y conserva el hogar si todavía se puede leer", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(403, "forbidden");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        const members = env.http.match((r) => r.url === MEMBERS_URL);
        expect(members.length).toBeGreaterThan(0);
        for (const request of members) {
            request.flush({ data: trio() });
        }
        await settle(env.fixture);
        for (const request of env.http.match((r) => r.url === MEMBERS_URL)) {
            request.flush({ data: trio() });
        }
        await settle(env.fixture);
        expect(text(env.el)).toContain("Solo la administración del hogar puede registrar presupuestos.");
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
    });

    it("403 con el hogar ya ilegible lo descarta", async () => {
        const env = await openForm();
        fillValid(env);
        await submit(env);
        const { body, init } = failure(403, "forbidden");
        must(posts(env)[0]).flush(body, init);
        await settle(env.fixture);
        for (const request of env.http.match((r) => r.url === MEMBERS_URL)) {
            request.flush(body, init);
        }
        await settle(env.fixture);
        expect(TestBed.inject(ActiveGroup).activeId()).toBeNull();
    });

    it("el hogar del cuerpo se fija al enviar aunque se cambie de hogar a mitad de vuelo", async () => {
        const env = await setup({ url: "/presupuestos/nuevo" });
        await flushGroups(env, [group(), group({ id: OTHER_GROUP_ID, name: "Otra casa" })]);
        await answer(env, { ...table(), ...rosterTable() });
        fillValid(env);
        await submit(env);
        const [request] = posts(env);
        TestBed.inject(ActiveGroup).select(OTHER_GROUP_ID);
        await settle(env.fixture);
        must(request).flush(budget(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
        expect((must(request).request.body as { groupId: string }).groupId).toBe(GROUP_ID);
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
    });

    it("con cambios sin guardar la guarda de salida avisa y sin cambios no", async () => {
        const env = await openForm();
        expect(hasUnsaved(env)).toBe(false);
        fill(env, "Límite", "10");
        expect(hasUnsaved(env)).toBe(true);
    });

    it("«Cancelar» vuelve a /presupuestos", async () => {
        const env = await openForm();
        const back = [...env.el.querySelectorAll("a")].find((a) => text(a) === "Volver a presupuestos");
        expect(back?.getAttribute("href")).toBe("/presupuestos");
    });

    it("quien no administra vuelve a /presupuestos con un aviso (miembro y lector de grupo)", async () => {
        for (const me of [LUIS_ID, "cccccccc-cccc-4ccc-8ccc-cccccccce5f6"]) {
            const env = await openForm("", { me });
            await settle(env.fixture);
            expect(env.router.url).toBe("/presupuestos");
            expect(toastMessages()).toContain("Solo la administración del hogar puede registrar presupuestos.");
            resetBody();
        }
    });

    it("el lector global ni siquiera entra: la guarda lo redirige con el aviso", async () => {
        const env = await setup({ role: "READER", url: "/presupuestos/nuevo" });
        expect(env.router.url).toBe("/presupuestos");
        expect(toastMessages()).toContain("Solo la administración del hogar puede registrar presupuestos.");
    });

    it("?categoria= precarga el selector si existe y se ignora si no", async () => {
        const known = await openForm(`?categoria=${ALIMENTOS_ID}`);
        expect(selectOf(known.el).value).toBe(ALIMENTOS_ID);
        expect(hasUnsaved(known)).toBe(false);
        resetBody();
        const unknown = await openForm("?categoria=c0000000-0000-4000-8000-0000000000ff");
        expect(selectOf(unknown.el).value).toBe("");
        resetBody();
        const garbage = await openForm("?categoria=nada");
        expect(selectOf(garbage.el).value).toBe("");
    });

    it("si el catálogo falla muestra «Reintentar» y lo vuelve a pedir", async () => {
        const env = await open("/presupuestos/nuevo", table(), {}, { categories: { fail: 500 } });
        expect(text(byTestId(env, "categories-error"))).toContain("No pudimos cargar las categorías.");
        const retry = must(
            [...must(byTestId(env, "categories-error")).querySelectorAll("button")].find(
                (b) => text(b) === "Reintentar",
            ),
        );
        retry.click();
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === CATEGORIES_URL)).toHaveLength(1);
    });

    it("sin hogar activo vuelve a /presupuestos", async () => {
        const env = await setup({ url: "/presupuestos/nuevo" });
        await flushGroups(env, []);
        expect(env.router.url).toBe("/presupuestos");
    });
});
