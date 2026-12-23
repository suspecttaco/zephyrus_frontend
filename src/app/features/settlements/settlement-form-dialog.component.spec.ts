import { ToastService } from "@app/shared";
import { TestBed } from "@angular/core/testing";
import { MARIANA_ID } from "@app/core/balances/balances-fixtures";
import { ActiveGroup } from "@app/core/groups";
import { ANA_ID, GROUP_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import { settlementIn } from "@app/core/settlements/settlements-fixtures";
import { query } from "@app/testing/dom";
import {
    answer,
    buttons,
    failure,
    fill,
    formTable,
    openForm,
    pick,
    resetBody,
    settle,
    text,
    toastMessages,
    valueOf,
    type Env,
    type Mounted,
} from "./settlements-testing";

afterEach(resetBody);

const LIST = "/api/v1/liquidaciones";
const mariana = { me: MARIANA_ID, name: "Mariana" };
const toAna = `de=${MARIANA_ID}&a=${ANA_ID}`;

const submit = async (env: Mounted) => {
    query(env.el, "form").dispatchEvent(new Event("submit", { cancelable: true }));
    await settle(env.fixture);
};
const radio = (env: Pick<Env, "el">, label: string) =>
    pick([...env.el.querySelectorAll<HTMLElement>("[role='radio']")], (node) => text(node) === label);
const submitButton = (env: Pick<Env, "el">) => query(env.el, "button[type='submit']") as HTMLButtonElement;
const alerts = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("zx-alert")].map(text);

describe("diálogo de pago (R5)", () => {
    it("muestra el par, el saldo directo del servidor y rellena el monto con ese saldo", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        expect(text(query(env.el, "h2"))).toBe("Registrar pago");
        expect(text(query(env.el, "[data-testid='form-pair']"))).toBe("Tú → Ana");
        expect(text(query(env.el, "[data-testid='direct-balance']"))).toBe("Saldo directo: $40.00");
        expect(valueOf(env, "Monto")).toBe("40.00");
        expect(submitButton(env).textContent.trim()).toBe("Saldar ahora");
        expect(env.urls.some((url) => url.includes("/balance"))).toBe(true);
    });

    it("el monto de la URL precarga el campo y se acota al saldo directo", async () => {
        const low = await openForm({ ...mariana, query: `${toAna}&monto=2500` });
        expect(valueOf(low, "Monto")).toBe("25.00");
        resetBody();
        const high = await openForm({ ...mariana, query: `${toAna}&monto=999999` });
        expect(valueOf(high, "Monto")).toBe("40.00");
    });

    it("explica cada camino y cambia el botón al elegir «Crear liquidación»", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        expect(text(query(env.el, "[data-testid='mode-help']"))).toContain(
            "Queda verificado y reduce el saldo al instante",
        );
        radio(env, "Crear liquidación").click();
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='mode-help']"))).toContain("El saldo solo cambia al verificarse");
        expect(submitButton(env).textContent.trim()).toBe("Crear liquidación");
        expect(radio(env, "Crear liquidación").getAttribute("aria-checked")).toBe("true");
    });

    it("el modo de la URL se respeta", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        expect(submitButton(env).textContent.trim()).toBe("Crear liquidación");
    });

    it("«Saldar ahora» pide confirmación con el monto y la persona, y envía el cuerpo exacto", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&monto=2500` });
        fill(env, "Nota", "  Transferencia 1  ");
        await submit(env);
        expect(env.confirmCalls).toEqual([
            expect.objectContaining({
                title: "¿Saldar $25.00 con Ana?",
                confirmLabel: "Saldar",
                cancelLabel: "Volver",
            }),
        ]);
        const request = env.http.expectOne(`${LIST}/saldar`);
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({
            groupId: GROUP_ID,
            fromUserId: MARIANA_ID,
            toUserId: ANA_ID,
            amountInCents: 2500,
            notes: "Transferencia 1",
        });
        request.flush(
            { ...settlementIn("VERIFIED_SETTLED"), remainingInCents: 1500 },
            { status: 201, statusText: "Created" },
        );
        await settle(env.fixture);
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({
            type: "settlement-saved",
            id: settlementIn("VERIFIED_SETTLED").id,
        });
        env.http.match(() => true);
    });

    it("el aviso de éxito dice cuánto queda por saldar o que el saldo quedó saldado", async () => {
        const partial = await openForm({ ...mariana, query: `${toAna}&monto=2500` });
        await submit(partial);
        partial.http
            .expectOne(`${LIST}/saldar`)
            .flush({ ...settlementIn("VERIFIED_SETTLED"), remainingInCents: 1500 }, { status: 201, statusText: "c" });
        await settle(partial.fixture);
        expect(toastMessages()).toContain("Pago registrado. Quedan $15.00 por saldar con Ana.");
        partial.http.match(() => true);
        resetBody();
        const full = await openForm({ ...mariana, query: toAna });
        await submit(full);
        full.http
            .expectOne(`${LIST}/saldar`)
            .flush({ ...settlementIn("VERIFIED_SETTLED"), remainingInCents: 0 }, { status: 201, statusText: "c" });
        await settle(full.fixture);
        expect(toastMessages()).toContain("Saldo con Ana saldado.");
        full.http.match(() => true);
    });

    it("si se cancela la confirmación no se envía nada y el formulario queda intacto", async () => {
        const env = await openForm({ ...mariana, query: toAna, confirm: () => Promise.resolve(false) });
        await submit(env);
        expect(env.confirmCalls).toHaveLength(1);
        env.http.expectNone(`${LIST}/saldar`);
        expect(valueOf(env, "Monto")).toBe("40.00");
        expect(submitButton(env).disabled).toBe(false);
    });

    it("«Crear liquidación» no pide confirmación y envía a /liquidaciones sin nota si está vacía", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        await submit(env);
        expect(env.confirmCalls).toHaveLength(0);
        const request = env.http.expectOne((r) => r.url === LIST && r.method === "POST");
        expect(request.request.body).toEqual({
            groupId: GROUP_ID,
            fromUserId: MARIANA_ID,
            toUserId: ANA_ID,
            amountInCents: 4000,
        });
        const created = settlementIn("CALCULATED_PENDING");
        request.flush(created, { status: 201, statusText: "Created" });
        await settle(env.fixture);
        expect(toastMessages()).toContain("Liquidación creada.");
        expect(TestBed.inject(ToastService).toasts()[0]?.action).toEqual({
            label: "Ver liquidación",
            link: ["/liquidaciones", created.id],
        });
        expect(env.complete).toHaveBeenCalledExactlyOnceWith({ type: "settlement-saved", id: created.id });
        env.http.match(() => true);
    });

    it("un monto mayor al saldo directo o vacío no se envía y se explica", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        fill(env, "Monto", "50.00");
        await submit(env);
        expect(env.el.textContent).toContain("El monto no puede superar el saldo directo de $40.00.");
        env.http.expectNone(`${LIST}/saldar`);
        fill(env, "Monto", "");
        await submit(env);
        expect(env.el.textContent).toContain("Escribe un monto mayor a cero.");
        env.http.expectNone(`${LIST}/saldar`);
        expect(env.confirmCalls).toHaveLength(0);
    });

    it("una nota de más de 1000 caracteres no se envía", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        fill(env, "Nota", "x".repeat(1001));
        await submit(env);
        expect(env.el.textContent).toContain("La nota no puede pasar de 1000 caracteres.");
        env.http.expectNone(`${LIST}/saldar`);
    });

    it("un doble envío seguido produce una sola petición", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        void submit(env);
        void submit(env);
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === LIST && r.method === "POST")).toHaveLength(1);
    });

    it("un doble envío seguido en «Saldar ahora» abre una confirmación y envía un solo pago", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        void submit(env);
        void submit(env);
        await settle(env.fixture);
        expect(env.confirmCalls).toHaveLength(1);
        expect(env.http.match(`${LIST}/saldar`)).toHaveLength(1);
    });

    it("cuando quien administra es la acreedora el texto va en segunda persona", async () => {
        const env = await openForm({ query: toAna });
        expect(text(query(env.el, "[data-testid='mode-help']"))).toBe(
            "Queda verificado y reduce el saldo al instante. No tienes que confirmarlo y no se puede deshacer.",
        );
        radio(env, "Crear liquidación").click();
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='mode-help']"))).toContain("La verás como pendiente y la notificarás");
        radio(env, "Saldar ahora").click();
        await settle(env.fixture);
        await submit(env);
        expect(env.confirmCalls).toEqual([expect.objectContaining({ title: "¿Saldar $40.00 contigo?" })]);
        env.http.match(() => true);
    });

    it("sin saldo directo avisa, bloquea el envío y no pide nada", async () => {
        const env = await openForm({ ...mariana, query: toAna }, { direct: { body: { data: [] } } });
        expect(text(query(env.el, "[data-testid='no-direct']"))).toBe(
            "No hay saldo directo de Tú a Ana: no se puede registrar este pago.",
        );
        expect(submitButton(env).getAttribute("aria-disabled")).toBe("true");
        await submit(env);
        env.http.expectNone(`${LIST}/saldar`);
        expect(valueOf(env, "Monto")).toBe("");
    });

    it.each([[409, "conflict", "cambió: ahora es $15.00"]])(
        "un %i recarga el saldo directo y muestra el actual",
        async (status, code, expected) => {
            const env = await openForm({ ...mariana, query: toAna });
            await submit(env);
            env.http.expectOne(`${LIST}/saldar`).flush(failure(status, code).body, failure(status, code).init);
            await settle(env.fixture);
            await answer(env, formTable(), {
                direct: { body: { data: [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 1500 }] } },
                members: "hold",
            });
            expect(alerts(env).join(" ")).toContain(expected);
            expect(valueOf(env, "Monto")).toBe("15.00");
            expect(submitButton(env).disabled).toBe(false);
        },
    );

    it("un 409 con el saldo ya en cero dice que ya no hay saldo directo", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        await submit(env);
        env.http.expectOne(`${LIST}/saldar`).flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        await answer(env, formTable(), { direct: { body: { data: [] } }, members: "hold" });
        expect(alerts(env).join(" ")).toContain("ya no hay saldo directo");
    });

    it("un 403 muestra el aviso de rol y vuelve a pedir los miembros", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        await submit(env);
        env.http.expectOne(`${LIST}/saldar`).flush(failure(403, "forbidden").body, failure(403).init);
        await settle(env.fixture);
        const seen = await answer(env, formTable(), { direct: "hold" });
        expect(seen["members"]).toHaveLength(1);
        expect(alerts(env)).toContain("Tu rol en este hogar no permite esta acción.");
    });

    it("un 422 dice que alguien ya no pertenece al hogar", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        await submit(env);
        env.http
            .expectOne((r) => r.url === LIST && r.method === "POST")
            .flush(failure(422, "unprocessable_entity").body, failure(422).init);
        await settle(env.fixture);
        await answer(env, formTable(), { direct: "hold" });
        expect(alerts(env)).toContain("Alguna de las dos personas ya no pertenece al hogar.");
    });

    it("un 404 avisa que el hogar ya no existe y cierra el modal", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        await submit(env);
        env.http.expectOne(`${LIST}/saldar`).flush(failure(404, "not_found").body, failure(404).init);
        await settle(env.fixture);
        expect(toastMessages()).toContain("Este hogar ya no existe o ya no tienes acceso.");
        expect(env.requestClose).toHaveBeenCalledOnce();
        expect(env.complete).not.toHaveBeenCalled();
        env.http.match(() => true);
    });

    it("un 400 con detalle de monto lo muestra en el campo con el catálogo", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        await submit(env);
        const body = failure(400, "invalid_request", [{ field: "amountInCents", message: "Too small" }]);
        env.http.expectOne((r) => r.url === LIST && r.method === "POST").flush(body.body, body.init);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("Escribe un monto válido mayor a cero.");
        env.http.match(() => true);
    });

    it("un 500 o un fallo de red no repite el envío y avisa que no se sabe si se registró", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        await submit(env);
        env.http.expectOne((r) => r.url === LIST && r.method === "POST").flush(failure(500).body, failure(500).init);
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='unknown-panel']"))).toContain("No sabemos si el pago se registró");
        const link = query(env.el, "[data-testid='unknown-panel'] a");
        expect(link.getAttribute("href")).toBe("/liquidaciones");
        env.http.expectNone((r) => r.url === LIST && r.method === "POST");
        env.http.match(() => true);
    });

    it("si tras un resultado desconocido la recarga del saldo también falla, el aviso sigue visible", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        await submit(env);
        env.http.expectOne((r) => r.url === LIST && r.method === "POST").flush(failure(500).body, failure(500).init);
        await settle(env.fixture);
        await answer(env, formTable(), { direct: { fail: 500 }, members: "hold" });
        expect(env.el.querySelector("form")).toBeNull();
        expect(text(query(env.el, "[data-testid='unknown-result-kept']"))).toContain(
            "No sabemos si el pago se registró",
        );
        expect(query(env.el, "[data-testid='unknown-result-kept'] a").getAttribute("href")).toBe("/liquidaciones");
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
    });

    it("un 429 muestra el mensaje de espera del catálogo", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        await submit(env);
        env.http
            .expectOne((r) => r.url === LIST && r.method === "POST")
            .flush(failure(429, "too_many_requests").body, failure(429).init);
        await settle(env.fixture);
        expect(query(env.el, "[data-testid='form-error-panel']").textContent.trim()).not.toBe("");
        env.http.match(() => true);
    });
});

describe("diálogo: permisos, par y estados (R5, R11, R12)", () => {
    it("quien administra registra en nombre de otra persona con el aviso", async () => {
        const env = await openForm({ query: toAna });
        expect(text(query(env.el, "[data-testid='on-behalf']"))).toBe("Registras este pago en nombre de Mariana.");
        expect(text(query(env.el, "[data-testid='form-pair']"))).toBe("Mariana → Tú");
    });

    it("quien no es la deudora ni administra ve que no puede registrarlo y no hay formulario", async () => {
        const env = await openForm({ me: LUIS_ID, name: "Luis", query: toAna });
        expect(text(query(env.el, "[data-testid='not-allowed']"))).toBe(
            "Solo Mariana o quien administra el hogar puede registrar este pago.",
        );
        expect(env.el.querySelector("form")).toBeNull();
    });

    it("un par repetido o con identificadores inválidos muestra «pareja no válida»", async () => {
        const same = await openForm({ ...mariana, query: `de=${MARIANA_ID}&a=${MARIANA_ID}` });
        expect(text(query(same.el, "[data-testid='invalid-pair']"))).toBe(
            "Esta pareja no pertenece a este hogar o no es válida.",
        );
        expect(same.el.querySelector("form")).toBeNull();
    });

    it("sin de y a válidos muestra «pareja no válida» y no hay formulario", async () => {
        const env = await openForm({ ...mariana, query: "de=abc" });
        expect(text(query(env.el, "[data-testid='invalid-pair']"))).toBe(
            "Esta pareja no pertenece a este hogar o no es válida.",
        );
        expect(env.el.querySelector("form")).toBeNull();
        env.http.match(() => true);
    });

    it("el lector del grupo ve el aviso de solo lectura y un botón para cerrar", async () => {
        const env = await openForm({ me: REA_ID, name: "Rea", query: `de=${REA_ID}&a=${ANA_ID}` });
        expect(text(query(env.el, "[data-testid='read-only']"))).toBe(
            "Tu rol en este hogar es de solo lectura: no puedes registrar pagos.",
        );
        expect(env.el.querySelector("form")).toBeNull();
        pick(buttons(env), (button) => text(button) === "Cerrar").click();
        expect(env.requestClose).toHaveBeenCalledOnce();
        env.http.match(() => true);
    });

    it("mientras carga muestra el esqueleto y «balance» fallido ofrece reintentar solo ese pedido", async () => {
        const loading = await openForm({ ...mariana, query: toAna }, { direct: "hold" });
        expect(loading.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(loading.el.querySelector("form")).toBeNull();
        resetBody();
        const env = await openForm({ ...mariana, query: toAna }, { direct: { fail: 500 } });
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
        [...env.el.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
        await settle(env.fixture);
        const seen = await answer(env, formTable());
        expect(seen["direct"]).toHaveLength(1);
        expect(seen["members"]).toHaveLength(0);
        expect(env.el.querySelector("form")).not.toBeNull();
    });

    it("un 403 de «balance» descarta el hogar", async () => {
        const env = await openForm({ ...mariana, query: toAna }, { direct: { fail: 403, code: "forbidden" } });
        expect(
            TestBed.inject(ActiveGroup)
                .groups()
                ?.some((g) => g.id === GROUP_ID),
        ).toBe(false);
        expect(env.el.querySelector("form")).toBeNull();
    });

    it("pide solo balance y miembros: nada de cuentas ni movimientos", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        for (const url of env.urls) {
            expect(url).not.toMatch(/\/(cuentas|movimientos|tablero)/);
        }
    });

    it("hasUnsavedChanges es falso al abrir y verdadero tras editar la nota", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        const dialog = env.fixture.componentInstance as { hasUnsavedChanges(): boolean };
        expect(dialog.hasUnsavedChanges()).toBe(false);
        fill(env, "Nota", "algo");
        expect(dialog.hasUnsavedChanges()).toBe(true);
    });

    it("el pie dice «Volver a liquidaciones» en escritorio y «Volver» en móvil, y cierra el modal", async () => {
        const env = await openForm({ ...mariana, query: toAna });
        const cancel = pick(buttons(env), (button) => text(button).startsWith("Volver"));
        expect(text(cancel)).toBe(env.session.mobile() ? "Volver" : "Volver a liquidaciones");
        cancel.click();
        expect(env.requestClose).toHaveBeenCalledOnce();
    });

    it("tras guardar ya no pide descartar", async () => {
        const env = await openForm({ ...mariana, query: `${toAna}&modo=liquidacion` });
        fill(env, "Nota", "x");
        await submit(env);
        env.http
            .expectOne((r) => r.url === LIST && r.method === "POST")
            .flush(settlementIn("CALCULATED_PENDING"), { status: 201, statusText: "c" });
        await settle(env.fixture);
        expect((env.fixture.componentInstance as { hasUnsavedChanges(): boolean }).hasUnsavedChanges()).toBe(false);
        env.http.match(() => true);
    });
});
