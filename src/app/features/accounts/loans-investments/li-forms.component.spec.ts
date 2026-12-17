import { ANA_ID, LUIS_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import { INVESTMENT_ID, investment, loan } from "./loans-investments-fixtures";
import {
    answer,
    choose,
    click,
    fill,
    flushGroups,
    INVESTMENTS_URL,
    LOANS_URL,
    membersTable,
    resetBody,
    settle,
    setup,
    text,
    writes,
} from "./loans-investments-testing";

afterEach(resetBody);

async function openLoanForm(me = ANA_ID) {
    const env = await setup({ me, url: "/prestamos/nuevo" });
    await flushGroups(env);
    await answer(env, membersTable());
    return env;
}

describe("LoanFormPageComponent", () => {
    it("R4: avisa que no mueve dinero de las cuentas y no envía con datos inválidos", async () => {
        const env = await openLoanForm();
        expect(text(query(env.el, "[data-testid=loan-notice]"))).toContain("no mueve dinero de tus cuentas");
        await click(env, query(env.el, "[data-testid=submit]"));
        expect(writes(env)).toHaveLength(0);
        expect(text(env.el)).toContain("Escribe una descripción.");
    });

    it("R4: la descripción de 1,001 caracteres se rechaza y la de 1,000 se acepta", async () => {
        const env = await openLoanForm();
        choose(env, "Quién presta", ANA_ID);
        choose(env, "Quién recibe", LUIS_ID);
        fill(env, "Monto", "10");
        fill(env, "Descripción", "a".repeat(1001));
        await click(env, query(env.el, "[data-testid=submit]"));
        expect(writes(env)).toHaveLength(0);
        expect(text(env.el)).toContain("1,000");
        fill(env, "Descripción", "a".repeat(1000));
        await click(env, query(env.el, "[data-testid=submit]"));
        const post = env.http.expectOne(LOANS_URL);
        expect((post.request.body as { description: string }).description).toHaveLength(1000);
        post.flush(loan(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
    });

    it("R4: crea con el cuerpo exacto, sin Idempotency-Key, y un doble clic envía uno solo", async () => {
        const env = await openLoanForm();
        choose(env, "Quién presta", ANA_ID);
        choose(env, "Quién recibe", LUIS_ID);
        fill(env, "Monto", "1500.50");
        fill(env, "Descripción", "Seguro");
        const submit = query(env.el, "[data-testid=submit]") as HTMLButtonElement;
        submit.click();
        submit.click();
        await settle(env.fixture);
        const posts = env.http.match(LOANS_URL);
        expect(posts).toHaveLength(1);
        expect(posts[0].request.body).toMatchObject({
            lenderId: ANA_ID,
            borrowerId: LUIS_ID,
            amountInCents: 150_050,
            description: "Seguro",
        });
        expect(posts[0].request.headers.has("Idempotency-Key")).toBe(false);
        posts[0].flush(loan(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
    });

    it("R14: un resultado desconocido avisa abajo y no reenvía", async () => {
        const env = await openLoanForm();
        choose(env, "Quién presta", ANA_ID);
        choose(env, "Quién recibe", LUIS_ID);
        fill(env, "Monto", "10");
        fill(env, "Descripción", "x");
        await click(env, query(env.el, "[data-testid=submit]"));
        env.http.expectOne(LOANS_URL).error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid=unknown-panel]"))).toContain("No pudimos confirmar");
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
    });
});

describe("InvestmentFormPageComponent", () => {
    async function open(me = ANA_ID) {
        const env = await setup({ me, url: "/inversiones/nueva" });
        await flushGroups(env);
        await answer(env, membersTable());
        return env;
    }

    it("R9: sin tasa el cuerpo no lleva expectedReturn y no hay Idempotency-Key", async () => {
        const env = await open();
        fill(env, "Nombre", "Fondo CETES");
        await click(env, query(env.el, "[data-testid=submit]"));
        const post = env.http.expectOne(INVESTMENTS_URL);
        expect(post.request.body).toEqual({ groupId: expect.any(String) as string, name: "Fondo CETES" });
        expect(post.request.headers.has("Idempotency-Key")).toBe(false);
        post.flush(investment({ id: INVESTMENT_ID }), { status: 201, statusText: "Created" });
        await settle(env.fixture);
    });

    it("R9: la tasa 10.5 viaja como número y 1000.01 se rechaza", async () => {
        const env = await open();
        fill(env, "Nombre", "Fondo");
        fill(env, "Rendimiento esperado", "1000.01");
        await click(env, query(env.el, "[data-testid=submit]"));
        expect(writes(env)).toHaveLength(0);
        fill(env, "Rendimiento esperado", "10.5");
        await click(env, query(env.el, "[data-testid=submit]"));
        const post = env.http.expectOne(INVESTMENTS_URL);
        expect((post.request.body as { expectedReturn: number }).expectedReturn).toBe(10.5);
        post.flush(investment(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
    });

    it("R9: el nombre de 121 caracteres se rechaza", async () => {
        const env = await open();
        fill(env, "Nombre", "a".repeat(121));
        await click(env, query(env.el, "[data-testid=submit]"));
        expect(writes(env)).toHaveLength(0);
        expect(text(env.el)).toContain("120");
    });
});
