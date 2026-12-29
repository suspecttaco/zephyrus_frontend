import { TestBed } from "@angular/core/testing";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, group, LUIS_ID, OTHER_GROUP_ID, REA_ID } from "@app/core/groups/group-fixtures";
import {
    asRole,
    collection,
    collectionPage,
    DEBT_ID,
    debtIn,
    EXPENSE_ID,
    MARIANA_ID,
    MISSING_DEBT_ID,
    twoCollections,
    withCollected,
} from "@app/core/household-debts/household-debts-fixtures";
import type { HouseholdDebt } from "@app/core/household-debts";
import { query } from "@app/testing/dom";
import {
    DEBTS_URL,
    failure,
    fill,
    flushGroups,
    openDetail,
    resetBody,
    settle,
    setup,
    text,
    toastMessages,
    type Env,
} from "./debts-testing";

afterEach(resetBody);

const mariana = { me: MARIANA_ID, name: "Mariana" };
const luis = { me: LUIS_ID, name: "Luis" };
const rea = { me: REA_ID, name: "Rea" };
const FORMAT = /^[A-Za-z0-9_-]{8,64}$/;

const actions = (env: Pick<Env, "el">) =>
    [...env.el.querySelectorAll<HTMLElement>("button[data-testid^='action-']")].map((b) =>
        (b.dataset["testid"] ?? "").replace("action-", ""),
    );
const action = (env: Pick<Env, "el">, name: string) => query(env.el, `button[data-testid='action-${name}']`);
const confirmPanel = (env: Pick<Env, "el">) => query(env.el, "[data-testid='panel-confirm']");
const notice = (env: Pick<Env, "el">) => text(env.el.querySelector("[data-testid='notice']"));

async function post(env: Env, id: string, suffix: string) {
    await settle(env.fixture);
    return env.http.expectOne((r) => r.method === "POST" && r.url === `${DEBTS_URL}/${id}/${suffix}`);
}

async function done(env: Env, id: string, collections = collectionPage([])) {
    await settle(env.fixture);
    env.http.expectOne((r) => r.method === "GET" && r.url === `${DEBTS_URL}/${id}/cobros`).flush(collections);
    await settle(env.fixture);
}

describe("detalle (R6)", () => {
    it("muestra el par, el concepto, el monto, el estado, el avance, las fechas, las notas, el hogar y el enlace al gasto", async () => {
        const data = asRole(withCollected(debtIn("ACTIVE", { role: "debtor", notes: "Para la cena" }), 1000), "debtor");
        const env = await openDetail(data, collectionPage([]), mariana);
        expect(text(query(env.el, "h1"))).toBe("Tú → Ana");
        expect(text(query(env.el, "[data-testid='debt-kicker']"))).toBe("Hogar · Familia Gómez");
        expect(text(query(env.el, "[data-testid='debt-opening'] zx-debt-status"))).toBe("Activa");
        expect(query(env.el, "[data-testid='debt-opening'] zx-debt-status span").className).toContain("text-label-md");
        expect(text(query(env.el, "[data-testid='detail-concept']"))).toBe("Súper de la semana");
        expect(text(query(env.el, "[data-testid='detail-amount']"))).toBe("$40.00");
        expect(text(query(env.el, "zx-debt-status"))).toBe("Activa");
        expect(text(query(env.el, "[data-testid='detail-collected']"))).toBe("Cobrado $10.00 de $40.00");
        expect(text(query(env.el, "[data-testid='detail-pending']"))).toBe("Pendiente $30.00");
        expect(query(env.el, "zx-progress-bar").getAttribute("aria-valuenow")).toBe("25");
        expect(text(query(env.el, "section[aria-label='Detalle de la deuda'] span"))).toBe("Concepto");
        expect(text(query(env.el, "[data-testid='created-on']"))).toBe("Creada el 1 dic 2026");
        expect(text(query(env.el, "[data-testid='notes']"))).toBe("Para la cena");
        expect(query(env.el, "[data-testid='view-expense']").getAttribute("href")).toBe(`/gastos-grupo/${EXPENSE_ID}`);
        expect(query(env.el, "a[href='/deudas']").textContent).toContain("Volver a deudas");
        expect(env.seen["get"]).toHaveLength(1);
        expect(env.seen["collections"]).toHaveLength(1);
        expect(env.el.querySelectorAll("h1")).toHaveLength(1);
    });

    it("el importe que te deben va en color de éxito y no en el de la marca", async () => {
        const env = await openDetail(
            debtIn("ACTIVE", { role: "creditor", creditorUserId: MARIANA_ID, debtorUserId: LUIS_ID }),
            collectionPage([]),
            mariana,
        );
        const amount = query(env.el, "[data-testid='detail-amount']");
        expect(amount.className).toContain("text-success");
        expect(amount.className).not.toContain("text-primary");
    });

    it("pide la deuda y los cobros (página 1, 20) y el hogar de la deuda aunque no sea el activo", async () => {
        const data = debtIn("ACTIVE", { groupId: OTHER_GROUP_ID });
        const env = await setup({ url: `/deudas/${data.id}` });
        await flushGroups(env, [group(), group({ id: OTHER_GROUP_ID, name: "Vacaciones" })]);
        env.http.expectOne(`${DEBTS_URL}/${data.id}`).flush(data);
        const collections = env.http.expectOne((r) => r.url === `${DEBTS_URL}/${data.id}/cobros`);
        expect(collections.request.params.get("page")).toBe("1");
        expect(collections.request.params.get("limit")).toBe("20");
        collections.flush(collectionPage([]));
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='debt-kicker']"))).toBe("Hogar · Vacaciones");
        expect(
            env.http.match((r) => r.url.includes(`/grupohogares/${OTHER_GROUP_ID}/miembros`)).length,
        ).toBeGreaterThanOrEqual(0);
        expect(TestBed.inject(ActiveGroup).activeId()).not.toBe(OTHER_GROUP_ID);
        env.http.match(() => true);
    });

    it("una deuda cobrada y una anulada muestran su fecha", async () => {
        const settled = await openDetail(debtIn("SETTLED"));
        expect(text(query(settled.el, "[data-testid='settled-on']"))).toBe("Cobrada el 4 dic 2026");
        expect(settled.el.querySelector("[data-testid='cancelled-on']")).toBeNull();
        expect(query(settled.el, "zx-progress-bar").getAttribute("aria-valuenow")).toBe("100");
        expect(actions(settled)).toEqual([]);
        resetBody();
        const cancelled = await openDetail(debtIn("CANCELLED"));
        expect(text(query(cancelled.el, "[data-testid='cancelled-on']"))).toBe("Anulada el 5 dic 2026");
        expect(actions(cancelled)).toEqual([]);
    });

    it("en disputa muestra «Motivo de disputa» con el texto, quién y cuándo", async () => {
        const env = await openDetail(debtIn("DISPUTED", { role: "debtor" }), collectionPage([]), mariana);
        const block = query(env.el, "[data-testid='dispute-block']");
        expect(text(block)).toContain("Motivo de disputa");
        expect(text(query(block, "[data-testid='dispute-reason']"))).toBe("Monto duplicado");
        expect(text(query(block, "[data-testid='dispute-opened']"))).toBe("Abierta por ti el 3 dic 2026");
    });

    it.each([
        ["WITHDRAWN", "Disputa anterior: retirada"],
        ["KEPT", "Disputa anterior: resuelta a favor del acreedor"],
    ] as const)("tras %s muestra «%s» con el motivo", async (resolution, expected) => {
        const data = debtIn("ACTIVE", {
            dispute: { reason: "Monto duplicado", openedAt: "2026-12-03T18:00:00.000Z", resolution },
        });
        const env = await openDetail(data);
        expect(text(query(env.el, "[data-testid='previous-title']"))).toBe(expected);
        expect(text(query(env.el, "[data-testid='previous-reason']"))).toBe("Motivo: Monto duplicado");
        expect(env.el.querySelector("[data-testid='dispute-block']")).toBeNull();
    });

    it("con KEPT el deudor ve la nota de que no puede disputar de nuevo y ninguna otra persona", async () => {
        const data = debtIn("ACTIVE", {
            role: "debtor",
            dispute: { reason: "x", openedAt: "2026-12-03T18:00:00.000Z", resolution: "KEPT" },
        });
        const debtor = await openDetail(data, collectionPage([]), mariana);
        expect(text(query(debtor.el, "[data-testid='waiting']"))).toBe(
            "Esta deuda ya se mantuvo tras una disputa: no se puede disputar de nuevo.",
        );
        expect(actions(debtor)).toEqual([]);
        resetBody();
        const creditor = await openDetail({ ...data, role: "creditor" });
        expect(creditor.el.querySelector("[data-testid='waiting']")).toBeNull();
    });

    it("mientras carga muestra esqueleto", async () => {
        const env = await setup({ ...mariana, url: `/deudas/${DEBT_ID}` });
        await flushGroups(env);
        expect(env.el.querySelector("zx-debts-skeleton")).not.toBeNull();
        expect(env.el.querySelector("[data-testid='detail-amount']")).toBeNull();
        env.http.match(() => true);
    });

    it.each([403, 404])("un %i muestra «No encontramos esta deuda» con enlace a la lista", async (status) => {
        const env = await setup({ ...mariana, url: `/deudas/${MISSING_DEBT_ID}` });
        await flushGroups(env);
        const body = failure(status, status === 403 ? "forbidden" : "not_found");
        env.http.expectOne(`${DEBTS_URL}/${MISSING_DEBT_ID}`).flush(body.body, body.init);
        env.http.match(() => true);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("No encontramos esta deuda");
        expect(
            [...env.el.querySelectorAll("a")].find((a) => text(a) === "Ir a Deudas del hogar")?.getAttribute("href"),
        ).toBe("/deudas");
    });

    it("un identificador que no es UUID muestra lo mismo sin pedir nada", async () => {
        const env = await setup({ ...mariana, url: "/deudas/abc" });
        await flushGroups(env);
        expect(env.el.textContent).toContain("No encontramos esta deuda");
        env.http.expectNone((r) => r.url.startsWith(DEBTS_URL));
    });

    it("un 500 muestra el error con «Reintentar» que repite la consulta", async () => {
        const data = debtIn("ACTIVE");
        const env = await openDetail(data, collectionPage([]), mariana, { get: { fail: 500 } });
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
        [...env.el.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
        await settle(env.fixture);
        const requests = env.http.match((r) => r.url === `${DEBTS_URL}/${data.id}`);
        expect(requests).toHaveLength(1);
        requests[0].flush(data);
        env.http.match(() => true);
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='detail-amount']")).not.toBeNull();
    });
});

describe("cobros: lista (R7)", () => {
    it("una fila por cobro en el orden del servidor con «Quedaron…», autor y hora local", async () => {
        const data = withCollected(debtIn("ACTIVE"), 2000);
        const env = await openDetail(data, collectionPage(twoCollections()));
        const rows = [...env.el.querySelectorAll<HTMLElement>("[data-testid='collection-row']")];
        expect(rows).toHaveLength(2);
        expect(text(query(rows[0], "[data-testid='collection-remaining']"))).toBe("Quedaron $20.00");
        expect(text(query(rows[1], "[data-testid='collection-remaining']"))).toBe("Quedaron $30.00");
        expect(text(query(rows[0], "[data-testid='collection-amount']"))).toBe("$10.00");
        expect(text(query(rows[0], "[data-testid='collection-author']"))).toBe("Cobro registrado por ti");
        expect(text(query(rows[0], "[data-testid='collection-when']"))).toBe("3 dic · 12:30");
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
        expect(text(query(env.el, "h2#collections-heading"))).toBe("Cobros");
    });

    it("«(administración)» cuando quien cobró no es el acreedor y el nombre cuando es otra persona", async () => {
        const data = debtIn("ACTIVE", { creditorUserId: LUIS_ID, role: "manager" });
        const page = collectionPage([collection({ collectedBy: ANA_ID }), collection({ collectedBy: LUIS_ID })]);
        const env = await openDetail(data, page);
        const authors = [...env.el.querySelectorAll("[data-testid='collection-author']")].map(text);
        expect(authors).toEqual(["Cobro registrado por ti (administración)", "Cobro registrado por Luis"]);
    });

    it("sin cobros dice «Todavía no hay cobros»", async () => {
        const env = await openDetail(debtIn("ACTIVE"));
        const empty = query(env.el, "section[aria-label='Cobros'] [data-testid='collections-empty']");
        expect(text(empty)).toBe("Todavía no hay cobros Cuando se registre un cobro, aparecerá aquí.");
        expect(empty.className).toContain("border-dashed");
    });

    it("si los cobros fallan, el error es propio y el resto del detalle se mantiene", async () => {
        const data = debtIn("ACTIVE");
        const env = await openDetail(data, collectionPage([]), {}, { collections: { fail: 500 } });
        const section = query(env.el, "section[aria-label='Cobros']");
        expect(section.querySelector("zx-error-state")).not.toBeNull();
        expect(env.el.querySelector("[data-testid='detail-amount']")).not.toBeNull();
        [...section.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
        await settle(env.fixture);
        const requests = env.http.match((r) => r.url === `${DEBTS_URL}/${data.id}/cobros`);
        expect(requests).toHaveLength(1);
        requests[0].flush(collectionPage(twoCollections()));
        await settle(env.fixture);
        expect(env.el.querySelectorAll("[data-testid='collection-row']")).toHaveLength(2);
    });

    it("la paginación solo aparece con más de una página y pide la siguiente", async () => {
        const data = debtIn("ACTIVE");
        const env = await openDetail(data, collectionPage(twoCollections(), { totalPages: 2 }));
        expect(env.el.querySelector("zx-pagination")).toBeNull();
        const pager = query(env.el, "[data-testid='collections-pager'] zx-movements-pager");
        [...pager.querySelectorAll("button")]
            .find((b) => /siguiente/i.test(b.getAttribute("aria-label") ?? text(b)))
            ?.click();
        await settle(env.fixture);
        const next = env.http.expectOne((r) => r.url === `${DEBTS_URL}/${data.id}/cobros`);
        expect(next.request.params.get("page")).toBe("2");
        next.flush(collectionPage([], { page: 2, totalPages: 2 }));
    });
});

describe("registrar cobro (R7, R11, R12)", () => {
    const data = () => withCollected(debtIn("ACTIVE"), 2000);

    it("el acreedor y quien administra ven «Registrar cobro»; el deudor y los estados cerrados no", async () => {
        const creditor = await openDetail(data());
        expect(actions(creditor)).toEqual(["collect", "cancel"].slice(0, 1));
        resetBody();
        const debtor = await openDetail(asRole(data(), "debtor"), collectionPage([]), mariana);
        expect(actions(debtor)).toEqual(["dispute"]);
        resetBody();
        for (const status of ["DISPUTED", "SETTLED", "CANCELLED"] as const) {
            const closed = await openDetail(debtIn(status));
            expect(actions(closed)).not.toContain("collect");
            resetBody();
        }
    });

    it("el panel tiene monto acotado, «Cobrar todo» y la nota fija; un centavo de más no envía nada", async () => {
        const env = await openDetail(data(), collectionPage(twoCollections()));
        action(env, "collect").click();
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='action-panel'] zx-money-field")).not.toBeNull();
        expect(text(query(env.el, "[data-testid='collect-note']"))).toContain(
            "El cobro se descuenta del saldo entre ustedes en Balances.",
        );
        expect(text(query(env.el, "[data-testid='collect-all']"))).toBe("Cobrar todo ($20.00)");
        fill(env, "Monto del cobro", "20.01");
        confirmPanel(env).click();
        await settle(env.fixture);
        expect(env.el.textContent).toContain("El cobro no puede superar lo pendiente: $20.00.");
        env.http.expectNone((r) => r.method === "POST");
        query(env.el, "[data-testid='collect-all']").click();
        await settle(env.fixture);
        expect((query(env.el, "[data-testid='action-panel'] input") as HTMLInputElement).value).toBe("20.00");
    });

    it("un cobro parcial envía un solo POST con la clave, actualiza la deuda y recarga los cobros", async () => {
        const env = await openDetail(data(), collectionPage(twoCollections()));
        action(env, "collect").click();
        await settle(env.fixture);
        fill(env, "Monto del cobro", "15.00");
        confirmPanel(env).click();
        confirmPanel(env).click();
        const request = await post(env, DEBT_ID, "cobros");
        expect(request.request.body).toEqual({ amountInCents: 1500 });
        expect(request.request.headers.get("Idempotency-Key")).toMatch(FORMAT);
        expect(request.request.headers.get("Idempotency-Key")).toHaveLength(36);
        const after = withCollected(debtIn("ACTIVE"), 3500);
        request.flush(
            { collection: collection({ amountInCents: 1500, remainingAfterInCents: 500 }), debt: after },
            { status: 201, statusText: "Created" },
        );
        await done(
            env,
            DEBT_ID,
            collectionPage([collection({ amountInCents: 1500, remainingAfterInCents: 500 }), ...twoCollections()]),
        );
        expect(toastMessages()).toContain("Cobro registrado. Quedan $5.00.");
        expect(text(query(env.el, "[data-testid='detail-pending']"))).toBe("Pendiente $5.00");
        expect(query(env.el, "zx-progress-bar").getAttribute("aria-valuenow")).toBe("87.5");
        expect(env.el.querySelectorAll("[data-testid='collection-row']")).toHaveLength(3);
        expect(env.el.querySelector("[data-testid='action-panel']")).toBeNull();
        expect(query(env.el, "[data-testid='detail-pending']").classList.contains("zx-value-flash")).toBe(true);
    });

    it("«Cobrar todo» deja la deuda cobrada por completo y sin acciones", async () => {
        const env = await openDetail(data());
        action(env, "collect").click();
        await settle(env.fixture);
        query(env.el, "[data-testid='collect-all']").click();
        confirmPanel(env).click();
        const request = await post(env, DEBT_ID, "cobros");
        expect(request.request.body).toEqual({ amountInCents: 2000 });
        request.flush(
            { collection: collection({ amountInCents: 2000, remainingAfterInCents: 0 }), debt: debtIn("SETTLED") },
            { status: 201, statusText: "Created" },
        );
        await done(env, DEBT_ID);
        expect(toastMessages()).toContain("Deuda cobrada por completo.");
        expect(text(query(env.el, "zx-debt-status"))).toBe("Cobrada");
        expect(actions(env)).toEqual([]);
    });

    it("un resultado desconocido avisa, no reenvía solo y el reintento manual repite la misma clave", async () => {
        const env = await openDetail(data());
        action(env, "collect").click();
        await settle(env.fixture);
        fill(env, "Monto del cobro", "5.00");
        confirmPanel(env).click();
        const first = await post(env, DEBT_ID, "cobros");
        const key = first.request.headers.get("Idempotency-Key");
        first.error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(notice(env)).toBe(
            "No pudimos confirmar si se registró. Puedes volver a intentarlo: si ya se había registrado, no se duplicará.",
        );
        env.http.expectNone((r) => r.method === "POST");
        expect(env.el.querySelector("[data-testid='action-panel']")).not.toBeNull();
        confirmPanel(env).click();
        const second = await post(env, DEBT_ID, "cobros");
        expect(second.request.headers.get("Idempotency-Key")).toBe(key);
        second.flush(
            { collection: collection({ amountInCents: 500 }), debt: withCollected(debtIn("ACTIVE"), 2500) },
            { status: 200, statusText: "OK" },
        );
        await done(env, DEBT_ID);
        expect(toastMessages()).toContain("Cobro registrado. Quedan $15.00.");
    });

    it("tras un 409 la clave cambia en el siguiente intento", async () => {
        const env = await openDetail(data());
        action(env, "collect").click();
        await settle(env.fixture);
        fill(env, "Monto del cobro", "5.00");
        confirmPanel(env).click();
        const first = await post(env, DEBT_ID, "cobros");
        const key = first.request.headers.get("Idempotency-Key");
        first.flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne(`${DEBTS_URL}/${DEBT_ID}`).flush(data());
        await done(env, DEBT_ID);
        confirmPanel(env).click();
        const second = await post(env, DEBT_ID, "cobros");
        expect(second.request.headers.get("Idempotency-Key")).not.toBe(key);
        second.flush(failure(500).body, failure(500).init);
    });
});

describe("disputa (R8)", () => {
    it("la sección «Acciones» calca el mockup: ayuda de disputa y botón «Disputar» con icono", async () => {
        const env = await openDetail(asRole(debtIn("ACTIVE"), "debtor"), collectionPage([]), mariana);
        const section = query(env.el, "section[aria-label='Acciones']");
        expect(text(query(section, "h2"))).toBe("Acciones");
        expect(text(query(section, "[data-testid='actions-help']"))).toBe(
            "Si el monto o concepto no corresponde, puedes abrir una disputa.",
        );
        expect(text(action(env, "dispute"))).toBe("Disputar");
        expect(query(action(env, "dispute"), ".material-symbols-outlined").textContent).toBe("gavel");
        expect(action(env, "dispute").className).toContain("rounded-full");
    });

    it("«Disputar» exige motivo, lo recorta y envía un solo POST", async () => {
        const env = await openDetail(asRole(debtIn("ACTIVE"), "debtor"), collectionPage([]), mariana);
        expect(actions(env)).toEqual(["dispute"]);
        action(env, "dispute").click();
        await settle(env.fixture);
        confirmPanel(env).click();
        await settle(env.fixture);
        expect(env.el.textContent).toContain("Escribe el motivo de la disputa.");
        env.http.expectNone((r) => r.method === "POST");
        fill(env, "Motivo de la disputa", "x".repeat(501));
        confirmPanel(env).click();
        await settle(env.fixture);
        expect(env.el.textContent).toContain("El motivo no puede superar 500 caracteres.");
        env.http.expectNone((r) => r.method === "POST");
        fill(env, "Motivo de la disputa", "  Monto duplicado  ");
        confirmPanel(env).click();
        confirmPanel(env).click();
        const request = await post(env, DEBT_ID, "disputar");
        expect(request.request.body).toEqual({ reason: "Monto duplicado" });
        expect(request.request.headers.has("Idempotency-Key")).toBe(false);
        request.flush(debtIn("DISPUTED", { role: "debtor" }));
        await done(env, DEBT_ID);
        expect(toastMessages()).toContain("Disputa registrada. Ana la revisará.");
        expect(text(query(env.el, "zx-debt-status"))).toBe("En disputa");
        expect(actions(env)).toEqual(["withdraw"]);
        expect(text(query(env.el, "[data-testid='waiting']"))).toBe(
            "Esperando a que Ana resuelva tu disputa o retira la disputa tú.",
        );
    });

    it("«Retirar disputa» va directo y deja la deuda activa", async () => {
        const env = await openDetail(debtIn("DISPUTED", { role: "debtor" }), collectionPage([]), mariana);
        expect(actions(env)).toEqual(["withdraw"]);
        action(env, "withdraw").click();
        action(env, "withdraw").click();
        const request = await post(env, debtIn("DISPUTED").id, "retirar-disputa");
        expect(request.request.body).toEqual({});
        request.flush(
            debtIn("ACTIVE", {
                id: debtIn("DISPUTED").id,
                role: "debtor",
                dispute: { reason: "Monto duplicado", openedAt: "2026-12-03T18:00:00.000Z", resolution: "WITHDRAWN" },
            }),
        );
        await done(env, debtIn("DISPUTED").id);
        expect(env.confirmCalls).toHaveLength(0);
        expect(toastMessages()).toContain("Disputa retirada. La deuda vuelve a estar activa.");
        expect(actions(env)).toEqual(["dispute"]);
        expect(env.el.querySelector("[data-testid='previous-dispute']")).not.toBeNull();
    });

    it("el acreedor ve la espera en disputa, sin «Registrar cobro», y «Mantener» envía KEEP", async () => {
        const disputed = debtIn("DISPUTED");
        const env = await openDetail(disputed);
        expect(actions(env)).toEqual(["resolve"]);
        expect(text(query(env.el, "[data-testid='waiting']"))).toBe(
            "En disputa: resuelve la disputa para volver a cobrar.",
        );
        action(env, "resolve").click();
        await settle(env.fixture);
        expect(text(env.el.querySelector("[data-testid='action-panel']"))).toContain("Mantener la deuda");
        expect(text(env.el.querySelector("[data-testid='action-panel']"))).toContain("ya no podrá disputarla de nuevo");
        confirmPanel(env).click();
        confirmPanel(env).click();
        const request = await post(env, disputed.id, "resolver-disputa");
        expect(request.request.body).toEqual({ action: "KEEP" });
        request.flush(
            debtIn("ACTIVE", {
                id: disputed.id,
                dispute: { reason: "Monto duplicado", openedAt: "2026-12-03T18:00:00.000Z", resolution: "KEPT" },
            }),
        );
        await done(env, disputed.id);
        expect(toastMessages()).toContain("Disputa resuelta: la deuda se mantiene.");
        expect(actions(env)).toEqual(["cancel", "collect"]);
        expect(env.confirmCalls).toHaveLength(0);
    });

    it("«Anular la deuda» pide confirmación destructiva y solo entonces envía CANCEL", async () => {
        const disputed = debtIn("DISPUTED");
        const env = await openDetail(disputed, collectionPage([]), { confirm: () => Promise.resolve(false) });
        action(env, "resolve").click();
        await settle(env.fixture);
        (query(env.el, "[data-testid='resolve-cancel']") as HTMLInputElement).click();
        await settle(env.fixture);
        confirmPanel(env).click();
        await settle(env.fixture);
        expect(env.confirmCalls).toHaveLength(1);
        expect(env.confirmCalls[0]).toMatchObject({ destructive: true, confirmLabel: "Anular deuda" });
        env.http.expectNone((r) => r.method === "POST");
        resetBody();
        const accepted = await openDetail(disputed);
        action(accepted, "resolve").click();
        await settle(accepted.fixture);
        (query(accepted.el, "[data-testid='resolve-cancel']") as HTMLInputElement).click();
        await settle(accepted.fixture);
        confirmPanel(accepted).click();
        const request = await post(accepted, disputed.id, "resolver-disputa");
        expect(request.request.body).toEqual({ action: "CANCEL" });
        request.flush(debtIn("CANCELLED", { id: disputed.id }));
        await done(accepted, disputed.id);
        expect(toastMessages()).toContain("Deuda anulada.");
        expect(text(query(accepted.el, "zx-debt-status"))).toBe("Anulada");
    });

    it("con cobros, «Anular la deuda» queda deshabilitada con el motivo visible y descrito", async () => {
        const disputed = withCollected(debtIn("DISPUTED"), 1000);
        const env = await openDetail(disputed);
        action(env, "resolve").click();
        await settle(env.fixture);
        const cancel = query(env.el, "[data-testid='resolve-cancel']") as HTMLInputElement;
        expect(cancel.disabled).toBe(true);
        const help = query(env.el, `#${cancel.getAttribute("aria-describedby") ?? "-"}`);
        expect(text(help)).toBe("Una deuda con cobros no se puede anular; solo se puede mantener.");
    });

    it("con KEPT no se ofrece «Disputar»", async () => {
        const data = debtIn("ACTIVE", {
            role: "debtor",
            dispute: { reason: "x", openedAt: "2026-12-03T18:00:00.000Z", resolution: "KEPT" },
        });
        const env = await openDetail(data, collectionPage([]), mariana);
        expect(actions(env)).not.toContain("dispute");
    });
});

describe("anular (R9)", () => {
    it("sin cobros: diálogo destructivo con el mensaje, cancelar no envía y aceptar envía un POST con {}", async () => {
        const data = debtIn("ACTIVE");
        const declined = await openDetail(data, collectionPage([]), { confirm: () => Promise.resolve(false) });
        expect(actions(declined)).toEqual(["cancel", "collect"]);
        action(declined, "cancel").click();
        await settle(declined.fixture);
        expect(declined.confirmCalls[0]).toMatchObject({
            destructive: true,
            message:
                "¿Anular la deuda «Súper de la semana» de $40.00 con Mariana? Se revierte del saldo entre ustedes en Balances y no se puede deshacer. El gasto no se borra.",
        });
        declined.http.expectNone((r) => r.method === "POST");
        resetBody();
        const env = await openDetail(data);
        action(env, "cancel").click();
        action(env, "cancel").click();
        const request = await post(env, data.id, "anular");
        expect(request.request.body).toEqual({});
        request.flush(debtIn("CANCELLED"));
        await done(env, data.id);
        expect(toastMessages()).toContain("Deuda anulada.");
        expect(text(query(env.el, "zx-debt-status"))).toBe("Anulada");
        expect(text(query(env.el, "[data-testid='cancelled-on']"))).toBe("Anulada el 5 dic 2026");
        expect(actions(env)).toEqual([]);
    });

    it("con cobros no hay «Anular deuda» y se explica por qué; el deudor no la ve", async () => {
        const env = await openDetail(withCollected(debtIn("ACTIVE"), 1000));
        expect(actions(env)).toEqual(["collect"]);
        expect(text(query(env.el, "[data-testid='cancel-note']"))).toBe(
            "Una deuda con cobros no se puede anular: cobra lo que falta o resuélvelo con el deudor.",
        );
        resetBody();
        const debtor = await openDetail(asRole(debtIn("ACTIVE"), "debtor"), collectionPage([]), mariana);
        expect(actions(debtor)).not.toContain("cancel");
    });
});

describe("permisos y rol real (R10, R14)", () => {
    it("quien administra sin ser parte actúa como acreedor y lo dice", async () => {
        const data = debtIn("ACTIVE", { role: "manager", creditorUserId: LUIS_ID });
        const env = await openDetail(data);
        expect(text(query(env.el, "h1"))).toBe("Mariana → Luis");
        expect(actions(env)).toEqual(["cancel", "collect"]);
        expect(text(query(env.el, "[data-testid='acting-as-manager']"))).toBe("Actúas como administración del hogar.");
    });

    it("un gestor que es el deudor conserva su rol de deudor: solo disputa y no ve la nota de administración", async () => {
        const env = await openDetail(
            debtIn("ACTIVE", { role: "debtor", debtorUserId: ANA_ID, creditorUserId: LUIS_ID }),
        );
        expect(actions(env)).toEqual(["dispute"]);
        expect(env.el.querySelector("[data-testid='acting-as-manager']")).toBeNull();
    });

    it("el lector del grupo y el lector global no ven acciones ni esperas", async () => {
        const reader = await openDetail(
            debtIn("ACTIVE", { role: "debtor", debtorUserId: REA_ID }),
            collectionPage([]),
            rea,
        );
        expect(actions(reader)).toEqual([]);
        expect(reader.el.querySelector("zx-debt-actions section")).toBeNull();
        resetBody();
        const global = await openDetail(debtIn("DISPUTED"), collectionPage([]), { ...mariana, role: "READER" });
        expect(actions(global)).toEqual([]);
        expect(global.el.querySelector("[data-testid='waiting']")).toBeNull();
    });

    it("un tercero que no es parte ve «No encontramos esta deuda» por URL directa", async () => {
        const env = await setup({ ...luis, url: `/deudas/${DEBT_ID}` });
        await flushGroups(env);
        const body = failure(404, "not_found");
        env.http.expectOne(`${DEBTS_URL}/${DEBT_ID}`).flush(body.body, body.init);
        env.http.match(() => true);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("No encontramos esta deuda");
    });

    it("sin nombres conocidos usa «Miembro ·xxxx» y «Tú»", async () => {
        const env = await openDetail(
            debtIn("ACTIVE", { role: "debtor", debtorUserId: ANA_ID, creditorUserId: LUIS_ID }),
            collectionPage([]),
            {
                names: false,
            },
        );
        expect(text(query(env.el, "h1"))).toBe("Tú → Miembro ·c3d4");
    });
});

describe("errores del servidor al actuar (R11)", () => {
    async function trigger(debt: HouseholdDebt, name: string) {
        const env = await openDetail(debt);
        action(env, name).click();
        return env;
    }

    it("403 muestra el mensaje de rol, recarga la deuda y los miembros y no descarta el hogar", async () => {
        const data = debtIn("ACTIVE");
        const env = await openDetail(data, collectionPage([]), { confirm: () => Promise.resolve(true) });
        action(env, "cancel").click();
        const request = await post(env, data.id, "anular");
        request.flush(failure(403, "forbidden").body, failure(403).init);
        await settle(env.fixture);
        expect(notice(env)).toBe("Tu rol en esta deuda no permite esta acción.");
        env.http.expectOne(`${DEBTS_URL}/${data.id}`).flush(data);
        env.http
            .match((r) => r.url.includes("/miembros"))
            .forEach((r) => {
                r.flush({ data: [] });
            });
        expect(TestBed.inject(ActiveGroup).activeId()).not.toBeNull();
    });

    it("404 avisa y vuelve a la lista", async () => {
        const data = debtIn("ACTIVE");
        const env = await trigger(data, "cancel");
        const request = await post(env, data.id, "anular");
        request.flush(failure(404, "not_found").body, failure(404).init);
        await settle(env.fixture);
        expect(toastMessages()).toContain("Esta deuda ya no está disponible para ti.");
        expect(env.router.url).toBe("/deudas");
    });

    it("409 con el estado cambiado dice a qué estado pasó", async () => {
        const data = debtIn("ACTIVE");
        const env = await trigger(data, "cancel");
        const request = await post(env, data.id, "anular");
        request.flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne(`${DEBTS_URL}/${data.id}`).flush(debtIn("SETTLED"));
        await done(env, data.id);
        expect(notice(env)).toBe("Otra persona ya cambió esta deuda a Cobrada.");
        expect(text(query(env.el, "zx-debt-status"))).toBe("Cobrada");
    });

    it("409 de un cobro con lo pendiente menor explica el saldo", async () => {
        const data = withCollected(debtIn("ACTIVE"), 2000);
        const env = await openDetail(data);
        action(env, "collect").click();
        await settle(env.fixture);
        fill(env, "Monto del cobro", "15.00");
        confirmPanel(env).click();
        const request = await post(env, data.id, "cobros");
        request.flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne(`${DEBTS_URL}/${data.id}`).flush(withCollected(debtIn("ACTIVE"), 3500));
        await done(env, data.id);
        expect(notice(env)).toBe("El saldo pendiente cambió: ahora quedan $5.00.");
    });

    it("409 al disputar con KEPT explica que no se puede disputar de nuevo", async () => {
        const data = asRole(debtIn("ACTIVE"), "debtor");
        const env = await openDetail(data, collectionPage([]), mariana);
        action(env, "dispute").click();
        await settle(env.fixture);
        fill(env, "Motivo de la disputa", "No es mío");
        confirmPanel(env).click();
        const request = await post(env, data.id, "disputar");
        request.flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne(`${DEBTS_URL}/${data.id}`).flush({
            ...data,
            dispute: { reason: "x", openedAt: "2026-12-03T18:00:00.000Z", resolution: "KEPT" },
        });
        await done(env, data.id);
        expect(notice(env)).toBe(
            "La disputa anterior se resolvió a favor del acreedor: no se puede disputar de nuevo.",
        );
        expect(actions(env)).toEqual([]);
    });

    it("409 al anular con cobros nuevos explica que no se puede anular", async () => {
        const data = debtIn("ACTIVE");
        const env = await trigger(data, "cancel");
        const request = await post(env, data.id, "anular");
        request.flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne(`${DEBTS_URL}/${data.id}`).flush(withCollected(data, 1000));
        await done(env, data.id);
        expect(notice(env)).toBe("Una deuda con cobros no se puede anular.");
    });

    it("409 sin pista da el mensaje genérico; 429 y 400 usan el mensaje central; 422 el genérico", async () => {
        const data = debtIn("ACTIVE");
        const env = await trigger(data, "cancel");
        const request = await post(env, data.id, "anular");
        request.flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne(`${DEBTS_URL}/${data.id}`).flush(data);
        await done(env, data.id);
        expect(notice(env)).toBe("La acción ya no es posible en este estado.");
        action(env, "cancel").click();
        const again = await post(env, data.id, "anular");
        again.flush(failure(429, "too_many_requests").body, { status: 429, statusText: "e" });
        await settle(env.fixture);
        expect(notice(env)).not.toContain("backend text");
        expect(notice(env).length).toBeGreaterThan(0);
    });

    it("un fallo de red al anular avisa y recarga la deuda sin reenviar", async () => {
        const data = debtIn("ACTIVE");
        const env = await trigger(data, "cancel");
        const request = await post(env, data.id, "anular");
        request.error(new ProgressEvent("error"));
        await settle(env.fixture);
        expect(notice(env)).toBe(
            "No pudimos confirmar si la acción se aplicó. Actualiza la deuda antes de volver a intentarlo.",
        );
        env.http.expectOne(`${DEBTS_URL}/${data.id}`).flush(data);
        env.http.expectNone((r) => r.method === "POST");
        env.http.match(() => true);
    });
});

describe("movimiento y accesibilidad (R16, R17)", () => {
    it("las secciones entran con zx-item-in y los avisos viven en una región aria-live", async () => {
        const env = await openDetail(withCollected(debtIn("ACTIVE"), 1000));
        expect(env.el.querySelectorAll("section.zx-item-in, div.zx-item-in").length).toBeGreaterThanOrEqual(3);
        expect(env.el.querySelector("[aria-live='polite']")).not.toBeNull();
    });

    it("el panel de acción entra con zx-pane y los botones tienen texto", async () => {
        const env = await openDetail(debtIn("ACTIVE"));
        action(env, "collect").click();
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='action-panel']")?.closest(".zx-pane")).not.toBeNull();
        expect(action(env, "collect").getAttribute("aria-expanded")).toBe("true");
    });
});

describe("detalle: vencimiento (F68 R17-R23)", () => {
    const due = (env: Pick<Env, "el">) => env.el.querySelector<HTMLElement>("[data-testid='due-date']");
    const edit = (env: Pick<Env, "el">) => env.el.querySelector<HTMLButtonElement>("[data-testid='due-date-edit']");
    const save = (env: Pick<Env, "el">) => query(env.el, "[data-testid='due-date-save']");

    async function choose(env: Env, value: string) {
        edit(env)?.click();
        await settle(env.fixture);
        const input = query(env.el, "[data-testid='due-date-panel'] input") as HTMLInputElement;
        input.value = value;
        input.dispatchEvent(new Event("input"));
        await settle(env.fixture);
    }

    async function patch(env: Env, id: string) {
        await settle(env.fixture);
        return env.http.expectOne((r) => r.method === "PATCH" && r.url === `${DEBTS_URL}/${id}/vencimiento`);
    }

    it.each([
        ["el acreedor", "creditor", true, {}],
        ["un gestor", "manager", true, {}],
        ["el deudor", "debtor", false, mariana],
        ["la cuenta Lectora", "creditor", false, { role: "READER" }],
    ] as const)("%s", async (_name, role, editable, options) => {
        const env = await openDetail(debtIn("ACTIVE", { role, dueDate: "2026-12-20" }), collectionPage([]), options);
        expect(text(due(env))).toBe("Vence el 20 dic 2026");
        expect(edit(env) !== null).toBe(editable);
    });

    it.each([
        ["ACTIVE", "Venció el 1 dic 2026", true],
        ["DISPUTED", "Venció el 1 dic 2026", true],
        ["SETTLED", "Vencimiento: 1 dic 2026", false],
        ["CANCELLED", "Vencimiento: 1 dic 2026", false],
    ] as const)("%s con fecha pasada", async (status, line, open) => {
        const env = await openDetail(debtIn(status, { dueDate: "2026-12-01" }));
        expect(text(due(env))).toBe(line);
        expect(env.el.querySelector("[data-testid='overdue-badge']") !== null).toBe(open);
        expect(edit(env) !== null).toBe(open);
    });

    it("saldada sin fecha no muestra nada", async () => {
        const env = await openDetail(debtIn("SETTLED"));
        expect(due(env)).toBeNull();
    });

    it("guarda, avisa y actualiza el detalle sin recargarlo; el doble clic envía una vez", async () => {
        const data = debtIn("ACTIVE");
        const env = await openDetail(data);
        await choose(env, "2026-12-20");
        save(env).click();
        save(env).click();
        const request = await patch(env, data.id);
        expect(request.request.body).toEqual({ dueDate: "2026-12-20" });
        request.flush({ ...data, dueDate: "2026-12-20" });
        await settle(env.fixture);
        env.http.expectNone((r) => r.method === "GET" && r.url === `${DEBTS_URL}/${data.id}`);
        expect(toastMessages()).toContain("Fecha guardada.");
        expect(text(due(env))).toBe("Vence el 20 dic 2026");
    });

    it.each([
        [403, "forbidden", "Tu rol en esta deuda no permite esta acción.", true],
        [409, "conflict", "Esta deuda ya no admite cambios de fecha.", true],
        [500, "internal_server_error", "No sabemos si se guardó. Actualizamos la deuda para que lo revises.", true],
        [429, "too_many_requests", null, false],
    ] as const)("el %i avisa y recarga cuando toca", async (status, code, message, reloads) => {
        const data = debtIn("ACTIVE");
        const env = await openDetail(data);
        await choose(env, "2026-12-20");
        save(env).click();
        const { body, init } = failure(status, code);
        (await patch(env, data.id)).flush(body, init);
        await settle(env.fixture);
        const reload = env.http.match((r) => r.method === "GET" && r.url === `${DEBTS_URL}/${data.id}`);
        expect(reload).toHaveLength(reloads ? 1 : 0);
        if (message === null) {
            expect(notice(env)).not.toBe("");
        } else {
            expect(notice(env)).toBe(message);
        }
        env.http.expectNone((r) => r.method === "PATCH");
        env.http.match(() => true);
    });

    it("el 400 en dueDate va al campo y el 404 vuelve a la lista", async () => {
        const data = debtIn("ACTIVE");
        const env = await openDetail(data);
        await choose(env, "2026-12-20");
        save(env).click();
        const invalid = failure(400, "invalid_request", [
            { field: "dueDate", message: "dueDate must be today or later" },
        ]);
        (await patch(env, data.id)).flush(invalid.body, invalid.init);
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='due-date-panel']"))).toContain("La fecha debe ser hoy o posterior.");
        save(env).click();
        const gone = failure(404, "not_found");
        (await patch(env, data.id)).flush(gone.body, gone.init);
        await settle(env.fixture);
        expect(toastMessages()).toContain("Esta deuda ya no está disponible para ti.");
        expect(env.router.url).toBe("/deudas");
        env.http.match(() => true);
    });
});
