import { ANA_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import { INVESTMENT_ID, investment } from "./loans-investments-fixtures";
import {
    answer,
    click,
    fill,
    flushGroups,
    INVESTMENTS_URL,
    membersTable,
    resetBody,
    settle,
    setup,
    text,
    writes,
} from "./loans-investments-testing";

afterEach(resetBody);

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
