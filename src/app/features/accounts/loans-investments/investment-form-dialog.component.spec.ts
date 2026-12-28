import { TestBed } from "@angular/core/testing";
import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { INVESTMENT_ID, investment } from "./loans-investments-fixtures";
import {
    answer,
    click,
    fill,
    flushGroups,
    INVESTMENTS_URL,
    membersTable,
    mountInvestmentForm,
    resetBody,
    settle,
    text,
    writes,
    type SetupOptions,
} from "./loans-investments-testing";

afterEach(resetBody);

async function open(options: SetupOptions = {}) {
    const env = mountInvestmentForm(options);
    await flushGroups(env);
    await answer(env, membersTable());
    return env;
}

const submit = (el: HTMLElement) => query(el, "[data-testid=submit]") as HTMLButtonElement;

describe("InvestmentFormDialogComponent", () => {
    it("R3: título, hogar, campos, ayuda y pie del mockup", async () => {
        const env = await open();
        expect(text(query(env.el, "h2"))).toBe("Registrar inversión");
        expect(text(query(env.el, "#d-id"))).toBe("Hogar: Familia Gómez");
        expect([...env.el.querySelectorAll("label")].map((label) => text(label))).toEqual([
            "Nombre",
            "Rendimiento esperado anual (opcional)",
        ]);
        expect(env.el.querySelector("input[placeholder='Ej. Fondo de emergencia familiar']")).not.toBeNull();
        expect(env.el.querySelector("input[placeholder='10.5']")).not.toBeNull();
        expect(text(env.el)).toContain("Es solo una referencia: no se calcula ni se abona nada automáticamente.");
        expect(text(env.el)).toContain("Volver a inversiones");
        expect(text(submit(env.el))).toBe("Registrar inversión");
    });

    it("R5: sin tasa el cuerpo no lleva expectedReturn, no hay Idempotency-Key y un doble clic envía uno", async () => {
        const env = await open();
        fill(env, "Nombre", "Fondo CETES");
        submit(env.el).click();
        submit(env.el).click();
        await settle(env.fixture);
        const posts = env.http.match(INVESTMENTS_URL);
        expect(posts).toHaveLength(1);
        expect(posts[0].request.body).toEqual({ groupId: GROUP_ID, name: "Fondo CETES" });
        expect(posts[0].request.headers.has("Idempotency-Key")).toBe(false);
        posts[0].flush(investment(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "investment-saved", id: INVESTMENT_ID });
        expect(TestBed.inject(ToastService).toasts()[0]).toMatchObject({
            message: "Inversión registrada.",
            action: { label: "Ver inversión", link: ["/inversiones", INVESTMENT_ID] },
        });
    });

    it("R5: la tasa 10.5 viaja como número y 1000.01 o 121 caracteres se rechazan sin enviar", async () => {
        const env = await open();
        fill(env, "Nombre", "a".repeat(121));
        fill(env, "Rendimiento esperado", "1000.01");
        await click(env, submit(env.el));
        expect(writes(env)).toHaveLength(0);
        expect(text(env.el)).toContain("El nombre puede tener hasta 120 caracteres.");
        expect(text(env.el)).toContain("Escribe un porcentaje entre 0 y 1,000");
        fill(env, "Nombre", "Fondo");
        fill(env, "Rendimiento esperado", "10.5");
        await click(env, submit(env.el));
        const post = env.http.expectOne(INVESTMENTS_URL);
        expect((post.request.body as { expectedReturn: number }).expectedReturn).toBe(10.5);
        post.flush(investment(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
    });

    it.each([
        ["lector global", { role: "READER", me: REA_ID }],
        ["lector del grupo", { me: REA_ID }],
        ["miembro sin administración", { me: LUIS_ID }],
    ] as const)("R3: el %s ve el aviso y ningún formulario", async (_, options) => {
        const env = await open(options);
        expect(text(query(env.el, "[data-testid=read-only]"))).toBe(
            "Solo la administración del hogar puede registrar inversiones.",
        );
        expect(env.el.querySelector("form")).toBeNull();
        expect(env.el.querySelector("[data-testid=submit]")).toBeNull();
    });

    it("R5: con algo escrito hay cambios que descartar; vacío no", async () => {
        const env = await open({ me: ANA_ID });
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        fill(env, "Nombre", "x");
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    it("R5: un resultado desconocido avisa, no reenvía y «Revisar» cierra y avisa a la lista", async () => {
        const env = await open();
        fill(env, "Nombre", "Fondo");
        await click(env, submit(env.el));
        env.http.expectOne(INVESTMENTS_URL).error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid=unknown-panel]"))).toContain("No pudimos confirmar");
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
        await click(env, query(env.el, "[data-testid=review]"));
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "investment-saved", id: "" });
        expect(env.router.url).toBe("/inversiones");
    });
});

describe("InvestmentFormDialogComponent: administrador del sistema", () => {
    it.each([
        ["miembro", LUIS_ID],
        ["lector", REA_ID],
    ] as const)("que es %s del hogar ve el aviso y ningún formulario", async (_, me) => {
        const env = await open({ role: "SYSTEM_ADMIN", me });
        expect(env.el.querySelector("[data-testid=read-only]")).not.toBeNull();
        expect(env.el.querySelector("form")).toBeNull();
    });

    it("espera el roster y muestra el error como los demás", async () => {
        const env = mountInvestmentForm({ role: "SYSTEM_ADMIN" });
        await flushGroups(env);
        expect(env.el.querySelector("form")).toBeNull();
        await answer(env, membersTable(), { members: { fail: 500 } });
        expect(env.el.querySelector("form")).toBeNull();
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
    });
});
