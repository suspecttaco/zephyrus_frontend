import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { ANA_ID, group, GROUP_ID, LUIS_ID, OTHER_GROUP_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import { ExpenseDetailPageComponent } from "./expense-detail-page.component";
import { expense } from "./expense-fixtures";
import {
    baseProviders,
    CATEGORIES_URL,
    EXPENSES_URL,
    failure,
    flushActive,
    resetBody,
    settle,
    testAuth,
} from "./expenses-testing";

const ID = "11111111-1111-4111-8111-111111111111";
const FAMILIA = group({ name: "Familia Gómez" });
const CASA = group({ id: OTHER_GROUP_ID, name: "Casa de playa" });

async function setup(url = `/gastos-grupo/${ID}`, me = ANA_ID, groups = [FAMILIA]) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "gastos-grupo/:id", component: ExpenseDetailPageComponent },
                { path: "gastos-grupo", children: [] },
            ]),
            ...baseProviders(testAuth("MEMBER", me), vi.fn()),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(url);
    await flushActive(http, groups);
    await settle(harness.fixture);
    return { harness, http, fixture: harness.fixture, el: harness.fixture.nativeElement as HTMLElement };
}

type Env = Awaited<ReturnType<typeof setup>>;

async function arrive(env: Env, data = expense()) {
    TestBed.tick();
    env.http
        .match((r) => r.url === CATEGORIES_URL)
        .forEach((r) => {
            r.flush(categoryBody());
        });
    env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(data);
    await settle(env.fixture);
}

function categoryBody() {
    return {
        data: [{ id: expense().categoryId, name: "Alimentos", createdAt: "x", updatedAt: "x" }],
        page: 1,
        limit: 100,
        total: 1,
        totalPages: 1,
    };
}

const text = (element: Element) => element.textContent.replace(/\s+/g, " ").trim();

afterEach(() => {
    resetBody();
});

describe("ExpenseDetailPageComponent", () => {
    it("muestra descripción, folio, fecha, categoría con icono, total, pagador y «Tu parte»", async () => {
        const env = await setup();
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        await arrive(env, expense({ notes: "Quincena" }));
        expect(text(query(env.el, "h1"))).toBe("Despensa");
        expect(env.el.textContent).toContain("GAS-000001");
        expect(env.el.textContent).toContain("12 dic");
        expect(env.el.textContent).toContain("Alimentos");
        expect(env.el.querySelector("section .material-symbols-outlined")?.textContent.trim()).toBe("shopping_bag");
        expect(env.el.textContent).toContain("$1,860.00");
        expect(text(query(env.el, "dl"))).toContain("Pagó Miembro ·c3d4");
        expect(text(query(env.el, "[data-testid='my-share']"))).toBe("$465.00");
        expect(text(query(env.el, "[data-testid='notes']"))).toBe("Quincena");
    });

    it("sin nota no hay bloque de nota", async () => {
        const env = await setup();
        await arrive(env);
        expect(env.el.querySelector("[data-testid='notes']")).toBeNull();
    });

    it("lista las participaciones en el orden del servidor con (pagó) y (tú) donde corresponde y la suma igual al total", async () => {
        const env = await setup();
        await arrive(env);
        const items = [...env.el.querySelectorAll("ul[aria-label='Participaciones del gasto'] > li")];
        expect(text(items[0])).toMatch(/Ana Gómez\s*\(tú\)\s*\$465\.00$/);
        expect(text(items[1])).toMatch(/Miembro ·c3d4\s*\(pagó\)\s*\$465\.00$/);
        expect(text(items[2])).toMatch(/Miembro ·e5f6\s*\$930\.00$/);
        expect(items[2]?.textContent).not.toContain("(pagó)");
        expect(items[2]?.textContent).not.toContain("(tú)");
        expect(text(query(env.el, "[data-testid='participations-total']"))).toMatch(/^Total\s*\$1,860\.00$/);
        expect(env.el.querySelectorAll("[data-testid='neutral-avatar']")).toHaveLength(2);
    });

    it("quien pagó es la persona de la sesión: «Tú»", async () => {
        const env = await setup();
        await arrive(env, expense({ paidBy: ANA_ID }));
        expect(text(query(env.el, "dl"))).toContain("Tú");
        expect(env.el.textContent).toMatch(/Ana Gómez\s*\(pagó\)\s*\(tú\)/);
    });

    it("si la persona no participa dice «No participas en este gasto»", async () => {
        const env = await setup();
        await arrive(
            env,
            expense({
                shares: [
                    [LUIS_ID, 100],
                    [REA_ID, 100],
                ],
                amountInCents: 200,
            }),
        );
        expect(text(query(env.el, "[data-testid='my-share']"))).toBe("No participas en este gasto");
    });

    it("un id que no es UUID muestra «No encontramos este gasto» sin petición", async () => {
        const env = await setup("/gastos-grupo/abc");
        expect(env.el.textContent).toContain("No encontramos este gasto");
        env.http.expectNone((r) => r.url.startsWith(EXPENSES_URL));
    });

    it.each([403, 404])("un %i muestra el mismo estado «No encontramos este gasto»", async (status) => {
        const env = await setup();
        TestBed.tick();
        env.http
            .match((r) => r.url === CATEGORIES_URL)
            .forEach((r) => {
                r.flush(categoryBody());
            });
        const { body, init } = failure(status, status === 403 ? "forbidden" : "not_found");
        env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(body, init);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("No encontramos este gasto");
        expect(env.el.textContent).toContain("Puede que ya no exista o que no tengas acceso a él.");
        expect(env.el.querySelector("zx-error-state button")).toBeNull();
    });

    it("un 500 muestra el error con «Reintentar», que repite la petición", async () => {
        const env = await setup();
        TestBed.tick();
        env.http
            .match((r) => r.url === CATEGORIES_URL)
            .forEach((r) => {
                r.flush(categoryBody());
            });
        const { body, init } = failure(500, "internal_server_error");
        env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(body, init);
        await settle(env.fixture);
        query(env.el, "zx-error-state button").click();
        await settle(env.fixture);
        env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(expense());
        await settle(env.fixture);
        expect(text(query(env.el, "h1"))).toBe("Despensa");
    });

    it("un gasto de otro hogar se muestra con el nombre de su hogar", async () => {
        const env = await setup(`/gastos-grupo/${ID}`, ANA_ID, [CASA, FAMILIA]);
        await arrive(env, expense({ groupId: GROUP_ID }));
        expect(text(query(env.el, "[data-testid='household']"))).toBe("Hogar: Familia Gómez");
    });

    it("sin acciones de escritura ni consulta de usuarios; con enlace «Volver a gastos»", async () => {
        const env = await setup();
        await arrive(env);
        const labels = [...env.el.querySelectorAll("button, a")].map((e) => e.textContent.trim());
        expect(labels.join("|")).not.toMatch(/Editar|Eliminar|Borrar/);
        expect(query(env.el, "a[href='/gastos-grupo']").textContent).toContain("Volver a gastos");
        env.http.expectNone((r) => r.url.includes("/usuarios"));
    });
});
