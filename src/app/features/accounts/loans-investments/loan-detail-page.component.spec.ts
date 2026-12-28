import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { query } from "@app/testing/dom";
import { LOAN_ID, loan, MARIANA_ID, paidLoan, paymentPage, payment } from "./loans-investments-fixtures";
import {
    answer,
    buttons,
    byText,
    click,
    fill,
    flushGroups,
    LOANS_URL,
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

afterEach(resetBody);

const table = (current = loan()): Table => ({
    ...membersTable(),
    loan: { url: `${LOANS_URL}/${current.id}`, fallback: current },
    payments: { url: `${LOANS_URL}/${current.id}/abonos`, fallback: paymentPage([payment()]) },
});

async function open(me: string, replies: Replies = {}, current = loan()) {
    const env = await setup({ me, url: `/prestamos/${current.id}` });
    await flushGroups(env);
    await answer(env, table(current), replies);
    await answer(env, table(current));
    return env;
}

const payButton = (env: Env) => env.el.querySelector<HTMLButtonElement>("[data-testid=open-pay]");

describe("LoanDetailPageComponent", () => {
    it("R3: muestra monto inicial, pagado, saldo y la fila del abono", async () => {
        const env = await open(LUIS_ID);
        expect(text(query(env.el, "[data-testid=detail-initial]"))).toContain("$3,000.00");
        expect(text(query(env.el, "[data-testid=detail-remaining]"))).toContain("$2,000.00");
        expect(env.el.querySelectorAll("[data-testid=payment-row]")).toHaveLength(1);
    });

    it("R1: muestra el hogar del préstamo, el par y el regreso a la lista", async () => {
        const env = await open(LUIS_ID);
        expect(text(query(env.el, "[data-testid=loan-kicker]"))).toBe("Hogar · Familia Gómez");
        expect(text(query(env.el, "h1"))).toBe("Ana → Tú");
        expect(query(env.el, "a").getAttribute("href")).toBe("/prestamos");
    });

    it("R1: sin los hogares cargados todavía, el detalle no falla ni muestra el hogar", async () => {
        const env = await setup({ me: LUIS_ID, url: `/prestamos/${LOAN_ID}` });
        await answer(env, table());
        expect(text(query(env.el, "[data-testid=detail-remaining]"))).toContain("$2,000.00");
        expect(env.el.querySelector("[data-testid=loan-kicker]")).toBeNull();
    });

    it("R14: el prestatario ve «Registrar abono» y no «Liquidar», con la razón", async () => {
        const env = await open(LUIS_ID);
        expect(payButton(env)).not.toBeNull();
        expect(env.el.querySelector("[data-testid=liquidate]")).toBeNull();
        expect(text(query(env.el, "[data-testid=action-hint]"))).toBe(
            "Libera el préstamo quien lo otorgó: tú puedes registrar abonos.",
        );
    });

    it("R14: quien prestó ve «Liquidar» y no «Registrar abono»", async () => {
        const env = await open(MARIANA_ID, {}, loan({ lenderId: MARIANA_ID, createdBy: MARIANA_ID }));
        expect(payButton(env)).toBeNull();
        expect(env.el.querySelector("[data-testid=liquidate]")).not.toBeNull();
    });

    it("R6: el abono mayor al saldo no se envía y muestra el límite", async () => {
        const env = await open(LUIS_ID);
        await click(env, payButton(env) as Element);
        fill(env, "Monto del abono", "2000.01");
        await click(env, query(env.el, "[data-testid=pay-confirm]"));
        expect(writes(env)).toHaveLength(0);
        expect(text(env.el)).toContain("El abono no puede superar el saldo pendiente ($2,000.00).");
    });

    it("R6: el abono válido manda { amountInCents } sin Idempotency-Key y refresca saldo", async () => {
        const env = await open(LUIS_ID);
        await click(env, payButton(env) as Element);
        fill(env, "Monto del abono", "2000.00");
        await click(env, query(env.el, "[data-testid=pay-confirm]"));
        const post = env.http.expectOne(`${LOANS_URL}/${LOAN_ID}/abonos`);
        expect(post.request.method).toBe("POST");
        expect(post.request.body).toEqual({ amountInCents: 200_000 });
        expect(post.request.headers.has("Idempotency-Key")).toBe(false);
        post.flush({ id: "n", remainingInCents: 0, loanStatus: "PAID" }, { status: 201, statusText: "Created" });
        await settle(env.fixture);
        await answer(env, table(), { loan: { body: paidLoan({ id: LOAN_ID }) } });
        expect(text(query(env.el, "[data-testid=detail-remaining]"))).toContain("$0.00");
    });

    it("R6: un doble clic en confirmar envía una sola petición", async () => {
        const env = await open(LUIS_ID);
        await click(env, payButton(env) as Element);
        fill(env, "Monto del abono", "10");
        const confirm = query(env.el, "[data-testid=pay-confirm]") as HTMLButtonElement;
        confirm.click();
        confirm.click();
        await settle(env.fixture);
        expect(env.http.match(`${LOANS_URL}/${LOAN_ID}/abonos`)).toHaveLength(1);
    });

    it("R14: una respuesta desconocida avisa, no reenvía y «Revisar» recarga sin POST", async () => {
        const env = await open(LUIS_ID);
        await click(env, payButton(env) as Element);
        fill(env, "Monto del abono", "10");
        await click(env, query(env.el, "[data-testid=pay-confirm]"));
        env.http.expectOne(`${LOANS_URL}/${LOAN_ID}/abonos`).error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid=notice]"))).toContain("No pudimos confirmar");
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
        await click(env, query(env.el, "[data-testid=review]"));
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
        expect(env.http.match(`${LOANS_URL}/${LOAN_ID}`).length).toBeGreaterThan(0);
    });

    it("R7: liquidar pide confirmación con el aviso de dinero y envía {} al aceptar", async () => {
        const env = await open(ANA_ID);
        await click(env, query(env.el, "[data-testid=liquidate]"));
        expect(env.confirmCalls[0].message).toContain("no mueve dinero de tus cuentas");
        const post = env.http.expectOne(`${LOANS_URL}/${LOAN_ID}/liquidar`);
        expect(post.request.body).toEqual({});
        post.flush(paidLoan({ id: LOAN_ID }));
        await settle(env.fixture);
    });

    it("R7: si se cancela la confirmación no se envía nada", async () => {
        const env = await setup({ me: ANA_ID, url: `/prestamos/${LOAN_ID}`, confirm: () => Promise.resolve(false) });
        await flushGroups(env);
        await answer(env, table());
        await answer(env, table());
        await click(env, query(env.el, "[data-testid=liquidate]"));
        expect(writes(env)).toHaveLength(0);
    });

    it("R3: 403 muestra el aviso de sin acceso, no el de inexistente", async () => {
        const env = await open(LUIS_ID, { loan: { fail: 403 } });
        expect(text(env.el)).toContain("No tienes acceso a este préstamo o ya no existe");
    });

    it("R3: un préstamo pagado muestra quién lo liquidó y ninguna acción", async () => {
        const env = await open(LUIS_ID, {}, paidLoan({ settledBy: ANA_ID }));
        expect(payButton(env)).toBeNull();
        expect(text(query(env.el, "[data-testid=action-hint]"))).toBe("Este préstamo ya está pagado.");
        expect(text(query(env.el, "[data-testid=settled-by]"))).toContain("Ana");
        expect(buttons(env).length).toBeGreaterThan(0);
        expect(byText(buttons(env), "Actualizar")).toBeDefined();
        expect(GROUP_ID).toBeDefined();
    });

    it("R19: Escape en el panel de abono lo cierra y devuelve el foco al botón", async () => {
        const env = await open(LUIS_ID);
        await click(env, payButton(env) as Element);
        const input = query(env.el, "[data-testid=pay-panel] input") as HTMLInputElement;
        input.focus();
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid=open-pay]")).toBe(document.activeElement);
    });
});

describe("LoanDetailPageComponent: administrador del sistema", () => {
    async function openAs(me: string, replies: Replies = {}) {
        const env = await setup({ role: "SYSTEM_ADMIN", me, url: `/prestamos/${LOAN_ID}` });
        await flushGroups(env);
        await answer(env, table(), replies);
        await answer(env, table(), replies);
        return env;
    }
    const hint = (env: Env) => env.el.querySelector("[data-testid=action-hint]");

    it.each([
        ["miembro ajeno al préstamo", MARIANA_ID],
        ["lector del hogar", REA_ID],
    ] as const)("%s no registra ni liquida", async (_, me) => {
        const env = await openAs(me);
        expect(payButton(env)).toBeNull();
        expect(env.el.querySelector("[data-testid=liquidate]")).toBeNull();
        expect(hint(env)).not.toBeNull();
    });

    it.each([
        ["pendiente", "hold"],
        ["fallido", { fail: 500 }],
    ] as const)("con el roster %s no hay acciones ni se afirma su rol", async (_, members) => {
        const env = await openAs(MARIANA_ID, { members });
        expect(payButton(env)).toBeNull();
        expect(env.el.querySelector("[data-testid=liquidate]")).toBeNull();
        expect(hint(env)).toBeNull();
    });
});
