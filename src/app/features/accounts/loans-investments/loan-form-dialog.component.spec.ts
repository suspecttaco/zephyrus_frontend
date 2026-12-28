import { TestBed } from "@angular/core/testing";
import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID, member } from "@app/core/groups/group-fixtures";
import { ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { LOAN_ID, loan, MARIANA_ID } from "./loans-investments-fixtures";
import {
    answer,
    choose,
    click,
    fill,
    flushGroups,
    LOANS_URL,
    membersTable,
    mountLoanForm,
    resetBody,
    settle,
    text,
    writes,
    type SetupOptions,
} from "./loans-investments-testing";

afterEach(resetBody);

async function open(options: SetupOptions = {}) {
    const env = mountLoanForm(options);
    await flushGroups(env);
    await answer(env, membersTable());
    return env;
}

const admin = { role: "SYSTEM_ADMIN" } as const;
const select = (el: HTMLElement, label: string) => {
    const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
    return query(el, `#${found?.htmlFor ?? "-"}`) as HTMLSelectElement;
};
const submit = (el: HTMLElement) => query(el, "[data-testid=submit]") as HTMLButtonElement;

describe("LoanFormDialogComponent: cuentas eliminadas", () => {
    const erased = (id: string) => member(id, "MEMBER", { name: "Usuario eliminado", email: null, deleted: true });

    it("no se ofrecen en ninguno de los dos selectores", async () => {
        const env = mountLoanForm(admin);
        await flushGroups(env);
        await answer(
            env,
            membersTable(GROUP_ID, [member(ANA_ID, "GROUP_ADMIN"), erased(LUIS_ID), member(REA_ID, "MEMBER")]),
        );
        for (const label of ["Quién presta", "Quién recibe"]) {
            const options = [...select(env.el, label).options].map((option) => option.value);
            expect(options).toEqual(["", ANA_ID, REA_ID]);
        }
    });

    it("con una sola persona activa cuenta como hogar de una sola persona", async () => {
        const env = mountLoanForm(admin);
        await flushGroups(env);
        await answer(env, membersTable(GROUP_ID, [member(ANA_ID, "GROUP_ADMIN"), erased(LUIS_ID)]));
        expect(env.el.textContent).toContain("Necesitas al menos otro miembro en el hogar para registrar un préstamo.");
    });
});

describe("LoanFormDialogComponent", () => {
    it("R3: muestra título, hogar, nota de balance, textos del mockup y los dos selectores", async () => {
        const env = await open(admin);
        expect(text(query(env.el, "h2"))).toBe("Registrar préstamo");
        expect(text(query(env.el, "#d-id"))).toBe("Hogar: Familia Gómez");
        expect(text(query(env.el, "[data-testid=loan-notice]"))).toContain(
            "Este préstamo se suma al balance entre ustedes en Balances; no mueve dinero de tus cuentas.",
        );
        const lender = [...select(env.el, "Quién presta").options].map((option) => option.text.trim());
        expect(lender[0]).toBe("Elige a una persona");
        expect(lender).toContain("Ana Gómez (Tú)");
        expect([...select(env.el, "Quién recibe").options]).toHaveLength(lender.length);
        expect(env.el.querySelector("input[placeholder='Ej. Enganche de la camioneta']")).not.toBeNull();
        expect(text(env.el)).toContain("Volver a préstamos");
        expect(env.el.querySelector("[role=radio]")).toBeNull();
    });

    it("R4: con datos inválidos no envía y explica cada campo", async () => {
        const env = await open(admin);
        await click(env, submit(env.el));
        expect(writes(env)).toHaveLength(0);
        expect(text(env.el)).toContain("Elige quién presta.");
        expect(text(env.el)).toContain("Escribe una descripción.");
    });

    it("R4: la descripción de 1,001 caracteres se rechaza y la de 1,000 se acepta", async () => {
        const env = await open(admin);
        choose(env, "Quién presta", ANA_ID);
        choose(env, "Quién recibe", LUIS_ID);
        fill(env, "Monto", "10");
        fill(env, "Descripción", "a".repeat(1001));
        await click(env, submit(env.el));
        expect(writes(env)).toHaveLength(0);
        expect(text(env.el)).toContain("1,000");
        fill(env, "Descripción", "a".repeat(1000));
        await click(env, submit(env.el));
        const post = env.http.expectOne(LOANS_URL);
        expect((post.request.body as { description: string }).description).toHaveLength(1000);
        post.flush(loan(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
    });

    it("R5: crea sin Idempotency-Key, un doble clic envía uno, cierra y ofrece «Ver préstamo»", async () => {
        const env = await open(admin);
        choose(env, "Quién presta", ANA_ID);
        choose(env, "Quién recibe", LUIS_ID);
        fill(env, "Monto", "1500.50");
        fill(env, "Descripción", "Seguro");
        submit(env.el).click();
        submit(env.el).click();
        await settle(env.fixture);
        const posts = env.http.match(LOANS_URL);
        expect(posts).toHaveLength(1);
        expect(posts[0].request.body).toEqual({
            groupId: GROUP_ID,
            lenderId: ANA_ID,
            borrowerId: LUIS_ID,
            amountInCents: 150_050,
            description: "Seguro",
        });
        expect(posts[0].request.headers.has("Idempotency-Key")).toBe(false);
        posts[0].flush(loan(), { status: 201, statusText: "Created" });
        await settle(env.fixture);
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "loan-saved", id: LOAN_ID });
        expect(TestBed.inject(ToastService).toasts()[0]).toMatchObject({
            message: "Préstamo registrado.",
            action: { label: "Ver préstamo", link: ["/prestamos", LOAN_ID] },
        });
    });

    it("R5: quien no administra siempre queda en el par: elegir a otra persona pone «Tú» en el otro lado", async () => {
        const env = await open({ me: LUIS_ID, name: "Luis Gómez" });
        choose(env, "Quién recibe", MARIANA_ID);
        expect(select(env.el, "Quién presta").value).toBe(LUIS_ID);
        choose(env, "Quién presta", ANA_ID);
        expect(select(env.el, "Quién recibe").value).toBe(LUIS_ID);
        choose(env, "Quién presta", LUIS_ID);
        expect(select(env.el, "Quién recibe").value).toBe("");
        expect(env.el.querySelectorAll("option:disabled")).toHaveLength(0);
    });

    it("R5: quien administra elige dos personas cualesquiera", async () => {
        const env = await open(admin);
        choose(env, "Quién presta", LUIS_ID);
        choose(env, "Quién recibe", MARIANA_ID);
        expect(select(env.el, "Quién presta").value).toBe(LUIS_ID);
    });

    it("R5: el lector global ve el aviso y ningún formulario", async () => {
        const env = mountLoanForm({ role: "READER", me: REA_ID });
        await flushGroups(env);
        expect(text(query(env.el, "[data-testid=read-only]"))).toBe(
            "Tu rol es de solo lectura: no puedes registrar préstamos.",
        );
        expect(env.el.querySelector("form")).toBeNull();
        expect(env.el.querySelector("[data-testid=submit]")).toBeNull();
    });

    it("R5: el lector del grupo ve el aviso al llegar el roster", async () => {
        const env = await open({ me: REA_ID });
        expect(env.el.querySelector("[data-testid=read-only]")).not.toBeNull();
        expect(env.el.querySelector("form")).toBeNull();
    });

    it("R5: con escrito sin enviar hay cambios que descartar; vacío no", async () => {
        const env = await open(admin);
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        fill(env, "Descripción", "x");
        expect(env.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    it("R5: un resultado desconocido avisa, no reenvía y «Revisar» cierra y avisa a la lista", async () => {
        const env = await open(admin);
        choose(env, "Quién presta", ANA_ID);
        choose(env, "Quién recibe", LUIS_ID);
        fill(env, "Monto", "10");
        fill(env, "Descripción", "x");
        await click(env, submit(env.el));
        env.http.expectOne(LOANS_URL).error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid=unknown-panel]"))).toContain("No pudimos confirmar");
        expect(env.http.match((r) => r.method === "POST")).toHaveLength(0);
        await click(env, query(env.el, "[data-testid=review]"));
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "loan-saved", id: "" });
        expect(env.router.url).toBe("/prestamos");
    });
});

describe("LoanFormDialogComponent: homónimos", () => {
    it("distingue por correo a las personas con el mismo nombre", async () => {
        const env = mountLoanForm({ role: "MEMBER", me: REA_ID });
        await flushGroups(env);
        const members = [
            member(ANA_ID, "GROUP_ADMIN", { name: "Luis", email: "otro@example.com" }),
            member(LUIS_ID, "MEMBER"),
            member(REA_ID, "GROUP_ADMIN"),
        ];
        await answer(env, membersTable(GROUP_ID, members));
        const labels = [...select(env.el, "Quién presta").options].map((o) => o.textContent.trim());
        expect(labels.slice(1)).toEqual(["Luis (otro@example.com)", "Luis (luis@example.com)", "Ana Gómez (Tú)"]);
    });
});
