import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import type { GlobalRole } from "@app/core/auth";
import {
    ANA_ID,
    group,
    GROUP_ID,
    LUIS_ID,
    member,
    OTHER_GROUP_ID,
    REA_ID,
    trio,
} from "@app/core/groups/group-fixtures";
import { HeaderContext, ModalOutcome, ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { ExpenseDetailPageComponent } from "./expense-detail-page.component";
import { expense } from "./expense-fixtures";
import {
    baseProviders,
    CATEGORIES_URL,
    EXPENSES_URL,
    failure,
    GROUPS_URL,
    resetBody,
    settle,
    testAuth,
} from "./expenses-testing";

const ID = "11111111-1111-4111-8111-111111111111";
const FAMILIA = group({ name: "Familia Gómez" });
const CASA = group({ id: OTHER_GROUP_ID, name: "Casa de playa" });

async function setup(
    url = `/gastos-grupo/${ID}`,
    me = ANA_ID,
    _groups = [FAMILIA],
    role: GlobalRole = "MEMBER",
    confirm = vi.fn().mockResolvedValue(true),
) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "gastos-grupo/:id", component: ExpenseDetailPageComponent },
                { path: "gastos-grupo", children: [] },
            ]),
            ...baseProviders(testAuth(role, me), confirm),
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    return { harness, http, confirm, fixture: harness.fixture, el: harness.fixture.nativeElement as HTMLElement };
}

type Env = Awaited<ReturnType<typeof setup>>;

async function arrive(env: Env, data = expense()) {
    TestBed.tick();
    env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(data);
    await settle(env.fixture);
}

const text = (element: Element) => element.textContent.replace(/\s+/g, " ").trim();

afterEach(() => {
    resetBody();
});

describe("ExpenseDetailPageComponent", () => {
    it("muestra folio con fecha, descripción, categoría con icono, total, pagador y «Tu parte»", async () => {
        const env = await setup();
        expect(env.el.querySelector("zx-expenses-skeleton")).not.toBeNull();
        await arrive(env, expense({ notes: "Quincena" }));
        expect(text(query(env.el, "h1"))).toBe("Despensa");
        expect(text(query(env.el, "[data-testid='expense-folio']"))).toMatch(/^GAS-000001 · 12 dic/);
        const summary = query(env.el, "section[aria-label='Resumen del gasto']");
        expect(text(query(summary, "[data-testid='expense-category']"))).toBe("Alimentos");
        expect(query(summary, ".material-symbols-outlined").textContent.trim()).toBe("shopping_bag");
        expect(text(query(summary, "[data-testid='expense-amount']"))).toBe("$1,860.00");
        expect(text(query(summary, "[data-testid='payer']"))).toBe("Miembro ·c3d4");
        expect(text(query(summary, "[data-testid='my-share']"))).toBe("$465.00");
    });

    it("el nombre de la categoría sale del gasto: el detalle no pide el catálogo y refleja el nombre vigente", async () => {
        const env = await setup();
        await arrive(env, expense({ categoryName: "Despensa y hogar" }));
        env.http.expectNone((r) => r.url === CATEGORIES_URL);
        const summary = query(env.el, "section[aria-label='Resumen del gasto']");
        expect(text(query(summary, "[data-testid='expense-category']"))).toBe("Despensa y hogar");
    });

    it.each(["Unknown", "", "   "])("la categoría %j no se pinta y el icono es el de por omisión", async (name) => {
        const env = await setup();
        await arrive(env, expense({ categoryName: name }));
        const summary = query(env.el, "section[aria-label='Resumen del gasto']");
        expect(text(query(summary, "[data-testid='expense-category']"))).toBe("");
        expect(env.el.textContent).not.toContain("Unknown");
        expect(query(summary, ".material-symbols-outlined").textContent.trim()).toBe("sell");
    });

    it("la apertura y el resumen calcan las tarjetas del mockup", async () => {
        const env = await setup();
        await arrive(env);
        const opening = query(env.el, "[data-testid='expense-opening']");
        expect(opening.classList.contains("rounded-lg")).toBe(true);
        expect(opening.classList.contains("sm:p-gutter-xl")).toBe(true);
        expect(query(opening, "h1").classList.contains("text-headline-lg")).toBe(true);
        expect(query(env.el, "[data-testid='expense-folio']").classList.contains("font-mono")).toBe(true);
        const summary = query(env.el, "section[aria-label='Resumen del gasto']");
        expect(summary.classList.contains("p-gutter-lg")).toBe(true);
        expect(query(summary, "span.rounded-full").classList.contains("h-12")).toBe(true);
        expect(query(env.el, "section[aria-label='Participaciones'] h2").textContent.trim()).toBe("Participaciones");
    });

    it("la nota del gasto ya no se muestra: el mockup no la dibuja", async () => {
        const env = await setup();
        await arrive(env, expense({ notes: "Quincena" }));
        expect(env.el.textContent).not.toContain("Quincena");
        expect(env.el.querySelector("[data-testid='notes']")).toBeNull();
    });

    it("la cabecera móvil lleva el regreso a la lista y el título del detalle, sin acciones", async () => {
        const env = await setup();
        await arrive(env);
        expect(TestBed.inject(HeaderContext).value()).toEqual({
            title: "Detalle del gasto",
            backLabel: "Volver a gastos",
            backLink: "/gastos-grupo",
        });
        expect(
            query(env.el, "[data-testid='back-to-expenses']").parentElement?.classList.contains("max-md:hidden"),
        ).toBe(true);
    });

    it("una descripción de 200 caracteres sin espacios se parte en el título y no ensancha la tarjeta", async () => {
        const env = await setup();
        await arrive(env, expense({ description: "x".repeat(200) }));
        const title = query(env.el, "h1");
        expect(title.classList.contains("[overflow-wrap:anywhere]")).toBe(true);
        expect(title.parentElement?.classList.contains("min-w-0")).toBe(true);
    });

    it("lista las participaciones en el orden del servidor con (pagó) y (tú) donde corresponde y la suma igual al total", async () => {
        const env = await setup();
        await arrive(env);
        const items = [...env.el.querySelectorAll("[data-testid='participation-row']")];
        expect(items).toHaveLength(3);
        expect(text(items[0])).toMatch(/Ana Gómez\s*\(tú\)\s*\$465\.00$/);
        expect(text(items[1])).toMatch(/Miembro ·c3d4\s*\(pagó\)\s*\$465\.00$/);
        expect(text(items[2])).toMatch(/Miembro ·e5f6\s*\$930\.00$/);
        expect(items[2]?.textContent).not.toContain("(pagó)");
        expect(items[2]?.textContent).not.toContain("(tú)");
        expect(text(query(env.el, "[data-testid='participations-total']"))).toMatch(/^Total\s*\$1,860\.00$/);
        expect(text(query(items[1] as HTMLElement, "zx-avatar"))).toBe("C3");
        expect(text(query(items[0] as HTMLElement, "zx-avatar"))).toBe("AG");
    });

    it("quien pagó es la persona de la sesión: «Tú»", async () => {
        const env = await setup();
        await arrive(env, expense({ paidBy: ANA_ID }));
        expect(text(query(env.el, "[data-testid='payer']"))).toBe("Tú");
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
        const { body, init } = failure(500, "internal_server_error");
        env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(body, init);
        await settle(env.fixture);
        query(env.el, "zx-error-state button").click();
        await settle(env.fixture);
        env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(expense());
        await settle(env.fixture);
        expect(text(query(env.el, "h1"))).toBe("Despensa");
    });

    it("un gasto de otro hogar no añade la línea «Hogar: …»: el mockup no la trae", async () => {
        const env = await setup(`/gastos-grupo/${ID}`, ANA_ID, [CASA, FAMILIA]);
        await arrive(env, expense({ groupId: GROUP_ID }));
        expect(env.el.querySelector("[data-testid='household']")).toBeNull();
        expect(env.el.textContent).not.toContain("Hogar: Familia Gómez");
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

const ROSTER_URL = `${GROUPS_URL}/${GROUP_ID}/miembros`;
const actions = (env: Env) => ({
    edit: env.el.querySelector<HTMLAnchorElement>("[data-testid='edit-expense']"),
    remove: env.el.querySelector<HTMLButtonElement>("[data-testid='delete-expense']"),
});

async function arriveWithRoster(env: Env, roster: ReturnType<typeof trio> | "failed" | "pending", data = expense()) {
    await arrive(env, data);
    if (roster === "pending") {
        return;
    }
    const request = env.http.expectOne(ROSTER_URL);
    if (roster === "failed") {
        const { body, init } = failure(500, "internal_server_error");
        request.flush(body, init);
    } else {
        request.flush({ data: roster });
    }
    await settle(env.fixture);
}

afterEach(() => {
    TestBed.inject(ToastService).clear();
});

describe("ExpenseDetailPageComponent: acciones de gasto", () => {
    it.each(["READER", null] as const)("quien pagó no ve las acciones si su rol del hogar es %s", async (role) => {
        const env = await setup(`/gastos-grupo/${ID}`, LUIS_ID);
        const others = [member(ANA_ID, "GROUP_ADMIN")];
        await arriveWithRoster(env, role === null ? others : [...others, member(LUIS_ID, role)]);
        expect(actions(env).edit).toBeNull();
        expect(actions(env).remove).toBeNull();
        expect(env.el.querySelector("[data-testid='register-debt']")).toBeNull();
    });

    it("quien pagó ve «Editar» y «Eliminar» aunque su rol de grupo sea miembro", async () => {
        const env = await setup(`/gastos-grupo/${ID}`, LUIS_ID);
        await arriveWithRoster(env, trio());
        expect(actions(env).edit?.getAttribute("href")).toBe(`/gastos-grupo/${ID}(modal:gasto-grupo/${ID}/editar)`);
        expect(actions(env).remove).not.toBeNull();
        expect(env.el.querySelector("[role='group'][aria-label='Acciones del gasto']")).not.toBeNull();
    });

    it("el administrador del hogar ve las acciones aunque no haya pagado", async () => {
        const env = await setup();
        await arriveWithRoster(env, trio());
        expect(actions(env).edit).not.toBeNull();
        expect(actions(env).remove).not.toBeNull();
    });

    it("un miembro que no pagó no ve las acciones", async () => {
        const env = await setup();
        await arriveWithRoster(env, [member(ANA_ID, "MEMBER"), member(LUIS_ID, "GROUP_ADMIN")]);
        expect(actions(env).edit).toBeNull();
        expect(actions(env).remove).toBeNull();
    });

    it("un lector global no las ve ni siendo el pagador", async () => {
        const env = await setup(`/gastos-grupo/${ID}`, LUIS_ID, [FAMILIA], "READER");
        await arriveWithRoster(env, trio());
        expect(actions(env).edit).toBeNull();
        expect(actions(env).remove).toBeNull();
    });

    it("con el roster cargando o fallido quedan ocultas, también para el pagador", async () => {
        const loading = await setup();
        await arriveWithRoster(loading, "pending");
        expect(actions(loading).edit).toBeNull();
        resetBody();

        const failed = await setup();
        await arriveWithRoster(failed, "failed");
        expect(actions(failed).edit).toBeNull();
        resetBody();

        const payer = await setup(`/gastos-grupo/${ID}`, LUIS_ID);
        await arriveWithRoster(payer, "pending");
        expect(actions(payer).edit).toBeNull();
        expect(actions(payer).remove).toBeNull();
        resetBody();

        const payerFailed = await setup(`/gastos-grupo/${ID}`, LUIS_ID);
        await arriveWithRoster(payerFailed, "failed");
        expect(actions(payerFailed).edit).toBeNull();
        expect(actions(payerFailed).remove).toBeNull();
        resetBody();

        const admin = await setup(`/gastos-grupo/${ID}`, ANA_ID, [FAMILIA], "SYSTEM_ADMIN");
        await arriveWithRoster(admin, "failed");
        expect(actions(admin).edit).toBeNull();
        expect(actions(admin).remove).toBeNull();
    });

    it.each(["MEMBER", "READER"] as const)(
        "el administrador del sistema que es %s del hogar no edita ni elimina gastos ajenos",
        async (role) => {
            const env = await setup(`/gastos-grupo/${ID}`, ANA_ID, [FAMILIA], "SYSTEM_ADMIN");
            await arriveWithRoster(env, [member(ANA_ID, role), member(LUIS_ID, "GROUP_ADMIN")]);
            expect(actions(env).edit).toBeNull();
            expect(actions(env).remove).toBeNull();
        },
    );

    it("eliminar confirma de forma destructiva, borra, avisa y vuelve a la lista", async () => {
        const env = await setup();
        await arriveWithRoster(env, trio());
        actions(env).remove?.click();
        await settle(env.fixture);
        expect(env.confirm).toHaveBeenCalledWith(
            expect.objectContaining({
                destructive: true,
                message:
                    "Se eliminará «Despensa» por $1,860.00 y sus participaciones. Es irreversible y actualiza los saldos del hogar.",
            }),
        );
        const request = env.http.expectOne(`${EXPENSES_URL}/${ID}`);
        expect(request.request.method).toBe("DELETE");
        request.flush(null, { status: 204, statusText: "No Content" });
        await settle(env.fixture);
        expect(TestBed.inject(Router).url).toBe("/gastos-grupo");
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toEqual(["Gasto eliminado."]);
    });

    it("si se cancela la confirmación no se llama a la API", async () => {
        const env = await setup(`/gastos-grupo/${ID}`, ANA_ID, [FAMILIA], "MEMBER", vi.fn().mockResolvedValue(false));
        await arriveWithRoster(env, trio());
        actions(env).remove?.click();
        await settle(env.fixture);
        env.http.expectNone(`${EXPENSES_URL}/${ID}`);
        expect(TestBed.inject(Router).url).toBe(`/gastos-grupo/${ID}`);
    });

    it("un 409 por deudas del hogar muestra el mensaje y no navega", async () => {
        const env = await setup();
        await arriveWithRoster(env, trio());
        actions(env).remove?.click();
        await settle(env.fixture);
        const { body, init } = failure(409, "conflict");
        env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(body, init);
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='action-error']"))).toContain(
            "No se puede eliminar este gasto porque tiene deudas del hogar pendientes.",
        );
        expect(TestBed.inject(Router).url).toBe(`/gastos-grupo/${ID}`);
        expect(actions(env).remove?.disabled).toBeFalsy();
    });

    it("un 403 explica quién puede eliminar y un 404 vuelve a la lista", async () => {
        const forbidden = await setup();
        await arriveWithRoster(forbidden, trio());
        actions(forbidden).remove?.click();
        await settle(forbidden.fixture);
        const denied = failure(403, "forbidden");
        forbidden.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(denied.body, denied.init);
        await settle(forbidden.fixture);
        expect(text(query(forbidden.el, "[data-testid='action-error']"))).toContain("Solo quien pagó");
        resetBody();

        const gone = await setup();
        await arriveWithRoster(gone, trio());
        actions(gone).remove?.click();
        await settle(gone.fixture);
        const missing = failure(404, "not_found");
        gone.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(missing.body, missing.init);
        await settle(gone.fixture);
        expect(TestBed.inject(Router).url).toBe("/gastos-grupo");
    });
});

describe("ExpenseDetailPageComponent: deudas del hogar", () => {
    const DEBT_ID = "44444444-4444-4444-8444-444444444401";
    const withDebts = () =>
        expense({
            debts: [
                {
                    id: DEBT_ID,
                    debtorUserId: ANA_ID,
                    amountInCents: 4000,
                    status: "ACTIVE",
                },
            ],
        });

    it("con deudas muestra la sección con enlace, monto e insignia; sin deudas no hay sección", async () => {
        const env = await setup();
        await arriveWithRoster(env, trio(), withDebts());
        const section = query(env.el, "[data-testid='expense-debts']");
        expect(query(section, "a[data-testid='expense-debt-link']").getAttribute("href")).toBe(`/deudas/${DEBT_ID}`);
        expect(text(section)).toContain("$40.00");
        expect(text(section)).toContain("Activa");
        resetBody();
        const bare = await setup();
        await arriveWithRoster(bare, trio());
        expect(bare.el.querySelector("[data-testid='expense-debts']")).toBeNull();
    });

    it("quien puede gestionar el gasto ve «Registrar deuda de este gasto» hacia el modal de deuda con el gasto; quien no, no", async () => {
        const env = await setup();
        await arriveWithRoster(env, trio());
        expect(query(env.el, "[data-testid='register-debt']").getAttribute("href")).toBe(
            `/gastos-grupo/${ID}(modal:deuda-hogar/nueva;gasto=${ID})`,
        );
        resetBody();
        const member_ = await setup();
        await arriveWithRoster(member_, [member(ANA_ID, "MEMBER"), member(LUIS_ID, "GROUP_ADMIN")]);
        expect(member_.el.querySelector("[data-testid='register-debt']")).toBeNull();
        resetBody();
        const reader = await setup(`/gastos-grupo/${ID}`, LUIS_ID, [FAMILIA], "READER");
        await arriveWithRoster(reader, trio());
        expect(reader.el.querySelector("[data-testid='register-debt']")).toBeNull();
    });
});

describe("ExpenseDetailPageComponent: refresco por el modal", () => {
    it("expense-saved del gasto abierto lo recarga en silencio y muestra la descripción nueva", async () => {
        const env = await setup();
        await arriveWithRoster(env, trio());
        TestBed.inject(ModalOutcome).emit({ type: "expense-saved", id: ID });
        await settle(env.fixture);
        expect(env.el.querySelector("zx-expense-detail-skeleton, [aria-busy='true']")).toBeNull();
        env.http.expectOne(`${EXPENSES_URL}/${ID}`).flush(expense({ description: "Renta actualizada" }));
        await settle(env.fixture);
        expect(env.el.textContent).toContain("Renta actualizada");
    });

    it("un evento de otro gasto no recarga", async () => {
        const env = await setup();
        await arriveWithRoster(env, trio());
        TestBed.inject(ModalOutcome).emit({ type: "expense-saved", id: "otro" });
        await settle(env.fixture);
        env.http.expectNone(`${EXPENSES_URL}/${ID}`);
    });
});
