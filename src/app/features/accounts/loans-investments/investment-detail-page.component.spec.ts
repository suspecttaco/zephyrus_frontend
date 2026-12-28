import { ANA_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import {
    ACCOUNTS_URL,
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
    type Env,
    type Replies,
    type Table,
} from "./loans-investments-testing";
import {
    contribution,
    contributionPage,
    INVESTMENT_ID,
    investment,
    investmentReturn,
    returnPage,
    threeAccounts,
} from "./loans-investments-fixtures";

afterEach(resetBody);

async function pickAccount(env: Env, name: string): Promise<void> {
    const radio = [...env.el.querySelectorAll<HTMLElement>("[role=radio]")].find((item) => text(item).includes(name));
    if (!radio) {
        throw new Error(`Sin cuenta ${name}`);
    }
    await click(env, radio);
}

const base = `${INVESTMENTS_URL}/${INVESTMENT_ID}`;
const table = (): Table => ({
    ...membersTable(),
    investment: { url: base, fallback: investment() },
    contributions: { url: `${base}/aportes`, fallback: contributionPage([contribution()]) },
    returns: { url: `${base}/rendimientos`, fallback: returnPage([investmentReturn()]) },
    accounts: { url: ACCOUNTS_URL, fallback: threeAccounts() },
});

async function open(me: string, replies: Replies = {}, url = `/inversiones/${INVESTMENT_ID}`) {
    const env = await setup({ me, url });
    await flushGroups(env);
    await answer(env, table(), replies);
    await answer(env, table());
    return env;
}

describe("InvestmentDetailPageComponent", () => {
    it("R10: muestra lo invertido, el rendimiento con signo y el desglose por miembro", async () => {
        const env = await open(LUIS_ID);
        expect(text(query(env.el, "[data-testid=detail-invested]"))).toContain("$1,000.00");
        expect(text(query(env.el, "[data-testid=detail-returns]"))).toContain("+$1,420.00");
        expect(text(query(env.el, "[data-testid=detail-rate]"))).toContain("10.5");
        expect(env.el.querySelectorAll("[data-testid=member-row]").length).toBeGreaterThan(0);
        const line = query(env.el, "[data-testid=member-amount]").parentElement;
        expect(line?.textContent.replace(/\s+/g, " ").trim()).toBe("$600.00 100 %");
    });

    it("R1: cabecera, pestañas y filas del historial como en el mockup", async () => {
        const env = await open(LUIS_ID);
        expect(text(query(env.el, "[data-testid=investment-kicker]"))).toBe("Hogar · Familia Gómez");
        expect(query(env.el, "[role=tablist]").getAttribute("aria-label")).toBe("Historial de inversión");
        expect(query(env.el, "[data-testid=section-tab-aportes]").getAttribute("aria-selected")).toBe("true");
        expect(text(query(env.el, "[data-testid=contribution-row]"))).toContain("Aportó Tú");
        await click(env, query(env.el, "[data-testid=section-tab-rendimientos]"));
        await answer(env, table());
        expect(env.router.url).toBe(`/inversiones/${INVESTMENT_ID}?vista=rendimientos`);
        const row = query(env.el, "[data-testid=return-row]");
        expect(text(query(row, "[data-testid=return-amount]"))).toBe("+$500.00");
        expect(row.querySelector("[data-testid=return-label]")).toBeNull();
        expect(text(row)).not.toContain("Registró");
    });

    it("R13: el miembro aporta pero no registra rendimientos y se le dice por qué", async () => {
        const env = await open(LUIS_ID);
        expect(env.el.querySelector("[data-testid=open-contribute]")).not.toBeNull();
        expect(env.el.querySelector("[data-testid=open-return]")).toBeNull();
        expect(env.el.querySelector("[data-testid=return-hint]")).not.toBeNull();
    });

    it("R13: la administración registra rendimientos", async () => {
        const env = await open(ANA_ID);
        expect(env.el.querySelector("[data-testid=open-return]")).not.toBeNull();
    });

    it("R11: el aporte manda cuenta y monto en centavos sin Idempotency-Key", async () => {
        const env = await open(LUIS_ID);
        await click(env, query(env.el, "[data-testid=open-contribute]"));
        await answer(env, table());
        await pickAccount(env, "Nómina");
        fill(env, "Monto", "600");
        expect(text(query(env.el, "[data-testid=expense-note]"))).toBe("Se registrará un egreso de $600.00 en Nómina.");
        await click(env, query(env.el, "[data-testid=contribute-confirm]"));
        const post = env.http.expectOne(`${base}/aportes`);
        expect(post.request.body).toEqual({ accountId: "66666666-6666-4666-8666-666666666661", amountInCents: 60_000 });
        expect(post.request.headers.has("Idempotency-Key")).toBe(false);
        post.flush({ id: "x", investedInCents: 160_000 }, { status: 201, statusText: "Created" });
        await settle(env.fixture);
    });

    it("R11: 409 de fondos mantiene el panel abierto con el disponible del servidor", async () => {
        const env = await open(LUIS_ID);
        await click(env, query(env.el, "[data-testid=open-contribute]"));
        await answer(env, table());
        await pickAccount(env, "Nómina");
        fill(env, "Monto", "9000");
        await click(env, query(env.el, "[data-testid=contribute-confirm]"));
        env.http.expectOne(`${base}/aportes`).flush(
            {
                error: {
                    code: "insufficient_funds",
                    message: "x",
                    details: [{ field: "amountInCents", message: "m", availableInCents: 70_000 }],
                },
            },
            { status: 409, statusText: "Conflict" },
        );
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid=contribute-panel]")).not.toBeNull();
        expect(text(env.el)).toContain("disponible $700.00");
    });

    it("R11: sin cuentas ofrece crear una", async () => {
        const env = await open(LUIS_ID);
        await click(env, query(env.el, "[data-testid=open-contribute]"));
        await answer(env, table(), { accounts: { body: [] } });
        expect(env.el.querySelector("[data-testid=no-account]")).not.toBeNull();
    });

    it("R12: una pérdida pide confirmación y envía el monto negativo", async () => {
        const env = await open(ANA_ID);
        await click(env, query(env.el, "[data-testid=open-return]"));
        const sense = [...env.el.querySelectorAll("[role=radio]")].find((r) => text(r) === "Pérdida") as HTMLElement;
        await click(env, sense);
        fill(env, "Monto", "200");
        await click(env, query(env.el, "[data-testid=return-confirm]"));
        expect(env.confirmCalls).toHaveLength(1);
        const post = env.http.expectOne(`${base}/rendimientos`);
        expect(post.request.body).toEqual({ amountInCents: -20_000 });
        post.flush({ id: "r", totalReturnInCents: 122_000 }, { status: 201, statusText: "Created" });
        await settle(env.fixture);
    });

    it("R12: si se cancela la confirmación de una pérdida no se envía nada", async () => {
        const env = await setup({
            me: ANA_ID,
            url: `/inversiones/${INVESTMENT_ID}`,
            confirm: () => Promise.resolve(false),
        });
        await flushGroups(env);
        await answer(env, table());
        await answer(env, table());
        await click(env, query(env.el, "[data-testid=open-return]"));
        const sense = [...env.el.querySelectorAll("[role=radio]")].find((r) => text(r) === "Pérdida") as HTMLElement;
        await click(env, sense);
        fill(env, "Monto", "200");
        await click(env, query(env.el, "[data-testid=return-confirm]"));
        expect(writes(env)).toHaveLength(0);
    });

    it("R10: el 403 muestra sin acceso y un id inválido no pide nada", async () => {
        const forbidden = await open(LUIS_ID, { investment: { fail: 403 } });
        expect(text(forbidden.el)).toContain("No tienes acceso");
        resetBody();
        const env = await setup({ url: "/inversiones/no-es-uuid" });
        expect(env.http.match((r) => r.url.startsWith(INVESTMENTS_URL))).toHaveLength(0);
        expect(text(env.el)).toContain("No encontramos");
    });

    it("R19: Escape en el panel de aporte lo cierra y devuelve el foco al botón", async () => {
        const env = await open(LUIS_ID);
        await click(env, query(env.el, "[data-testid=open-contribute]"));
        await answer(env, table());
        const radio = query(env.el, "[data-testid=contribute-panel] [role=radio]");
        radio.focus();
        radio.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid=open-contribute]")).toBe(document.activeElement);
        expect(env.el.querySelector("[data-testid=contribute-panel]")).toBeNull();
    });
});

describe("InvestmentDetailPageComponent: administrador del sistema", () => {
    async function openAs(me: string, replies: Replies = {}) {
        const env = await setup({ role: "SYSTEM_ADMIN", me, url: `/inversiones/${INVESTMENT_ID}` });
        await flushGroups(env);
        await answer(env, table(), replies);
        await answer(env, table(), replies);
        return env;
    }
    const has = (env: Env, id: string) => env.el.querySelector(`[data-testid=${id}]`) !== null;

    it("que es miembro aporta pero no registra rendimientos", async () => {
        const env = await openAs(LUIS_ID);
        expect(has(env, "open-contribute")).toBe(true);
        expect(has(env, "open-return")).toBe(false);
        expect(has(env, "return-hint")).toBe(true);
    });

    it("que es lector del hogar no tiene ninguna escritura", async () => {
        const env = await openAs(REA_ID);
        expect(has(env, "open-contribute")).toBe(false);
        expect(has(env, "open-return")).toBe(false);
    });

    it.each([
        ["pendiente", "hold", false],
        ["fallido", { fail: 500 }, true],
    ] as const)("con el roster %s no hay acciones ni notas de rol", async (_, members, failed) => {
        const env = await openAs(ANA_ID, { members });
        expect(has(env, "open-contribute")).toBe(false);
        expect(has(env, "open-return")).toBe(false);
        expect(has(env, "contribute-hint")).toBe(false);
        expect(has(env, "roster-error")).toBe(failed);
    });
});
