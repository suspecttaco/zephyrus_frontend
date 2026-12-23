import { TestBed } from "@angular/core/testing";
import { MARIANA_ID } from "@app/core/balances/balances-fixtures";
import { directBalances } from "@app/core/balances/balances-fixtures";
import { ANA_ID, LUIS_ID, REA_ID } from "@app/core/groups/group-fixtures";
import {
    cancelledHistory,
    completeHistory,
    createdHistory,
    instantHistory,
    MISSING_SETTLEMENT_ID,
    notifiedHistory,
    rejectedHistory,
    reviewHistory,
    settlementIn,
    settlementId,
} from "@app/core/settlements/settlements-fixtures";
import { HeaderContext } from "@app/shared";
import { query } from "@app/testing/dom";
import {
    failure,
    openDetail,
    resetBody,
    settle,
    setup,
    flushGroups,
    text,
    fill,
    toastMessages,
    type Env,
} from "./settlements-testing";

afterEach(resetBody);

const URL = "/api/v1/liquidaciones";
const mariana = { me: MARIANA_ID, name: "Mariana" };
const luis = { me: LUIS_ID, name: "Luis" };
const rea = { me: REA_ID, name: "Rea" };

const steps = (env: Pick<Env, "el">) => [...env.el.querySelectorAll<HTMLElement>("[data-testid='step']")];
const states = (env: Pick<Env, "el">) => steps(env).map((step) => step.dataset["state"]);
const actions = (env: Pick<Env, "el">) =>
    [...env.el.querySelectorAll<HTMLElement>("button[data-testid^='action-']")].map((b) => b.dataset["testid"]);
const action = (env: Pick<Env, "el">, name: string) => query(env.el, `button[data-testid='action-${name}']`);
const metas = (env: Pick<Env, "el">) =>
    [...env.el.querySelectorAll("[data-testid='step-meta']")].map((node) => text(node));
const phrases = (env: Pick<Env, "el">) => [...env.el.querySelectorAll("[data-testid='history-phrase']")].map(text);

describe("detalle (R7)", () => {
    it("muestra el kicker del hogar, el par, el estado, el resumen del mockup y el panel de acciones", async () => {
        const data = settlementIn("PAID_UNDER_REVIEW");
        const env = await openDetail(data, reviewHistory(), mariana);
        expect(text(query(env.el, "[data-testid='settlement-kicker']"))).toBe("Hogar · Familia Gómez");
        expect(text(query(env.el, "h1"))).toBe("Tú → Ana");
        expect(text(query(env.el, "zx-settlement-status"))).toBe("Pagada en revisión");
        const summary = query(env.el, "section[aria-label='Resumen de la liquidación']");
        expect(text(summary)).toBe("Monto a liquidar $40.00 Fecha de creación Creada el 1 dic 2026");
        expect(text(query(env.el, "[data-testid='detail-amount']"))).toBe("$40.00");
        expect(env.seen["get"]).toHaveLength(1);
        expect(env.seen["history"]).toHaveLength(1);
    });

    it("la nota de la liquidación va en una línea bajo el resumen, sin las fechas de pago y verificación", async () => {
        const data = settlementIn("VERIFIED_SETTLED", { notes: "Transferencia 123" });
        const env = await openDetail(data, completeHistory(), mariana);
        const summary = query(env.el, "section[aria-label='Resumen de la liquidación']");
        const note = query(summary, "[data-testid='notes']");
        expect(text(note)).toBe("Nota: Transferencia 123");
        expect(note.classList.contains("text-on-surface-variant")).toBe(true);
        expect(note.classList.contains("[overflow-wrap:anywhere]")).toBe(true);
        expect(text(summary)).toBe(
            "Monto a liquidar $40.00 Fecha de creación Creada el 1 dic 2026 Nota: Transferencia 123",
        );
        expect(env.el.textContent).not.toContain("Pago declarado el");
        expect(env.el.textContent).not.toContain("Verificada el");
    });

    it("sin nota no hay línea bajo el resumen", async () => {
        const env = await openDetail(settlementIn("NOTIFIED"), notifiedHistory(), mariana);
        for (const id of ["notes", "rejected-note", "cancelled-note"]) {
            expect(env.el.querySelector(`[data-testid='${id}']`)).toBeNull();
        }
    });

    it("calca las medidas: contenedor de 53 rem, tarjetas rounded-lg y el pie del estado en píldora secundaria", async () => {
        const env = await openDetail(settlementIn("NOTIFIED"), notifiedHistory(), mariana);
        const container = query(env.el, "zx-settlement-detail-page > div");
        expect(container.classList.contains("max-w-[53rem]")).toBe(true);
        const opening = query(env.el, "[data-testid='settlement-opening']");
        for (const name of ["rounded-lg", "border", "p-gutter-lg", "sm:p-gutter-xl", "sm:flex-row"]) {
            expect(opening.classList.contains(name)).toBe(true);
        }
        const pill = query(opening, "[data-testid='status-badge']");
        expect(pill.classList.contains("bg-secondary-container")).toBe(true);
        expect(pill.classList.contains("text-label-md")).toBe(true);
        expect(pill.querySelector(".material-symbols-outlined")).toBeNull();
        const avatars = [...opening.querySelectorAll("zx-avatar")];
        expect(avatars.map((node) => node.classList.contains("w-9"))).toEqual([true, true]);
        expect(avatars[0].classList.contains("bg-primary")).toBe(true);
        expect(avatars[1].classList.contains("bg-surface-container")).toBe(true);
        const amount = query(env.el, "[data-testid='detail-amount']");
        for (const name of ["font-mono", "text-headline-md", "font-medium"]) {
            expect(amount.classList.contains(name)).toBe(true);
        }
        expect(query(env.el, "[data-testid='created-on']").classList.contains("text-body-md")).toBe(true);
    });

    it("«Volver a liquidaciones» está solo en escritorio y la cabecera móvil lo lleva a la lista", async () => {
        const env = await openDetail(settlementIn("NOTIFIED"), notifiedHistory(), mariana);
        const back = query(env.el, "[data-testid='back-to-settlements']");
        expect(text(back)).toBe("Volver a liquidaciones");
        expect(back.getAttribute("href")).toBe("/liquidaciones");
        expect(back.parentElement?.classList.contains("max-md:hidden")).toBe(true);
        const context = TestBed.inject(HeaderContext).value();
        expect(context).toMatchObject({
            title: "Liquidación",
            backLabel: "Volver a liquidaciones",
            backLink: "/liquidaciones",
        });
    });

    it("el avance dibuja cinco pasos del mockup con fecha y autor en los alcanzados y «Pendiente» en el resto", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), mariana);
        expect(states(env)).toEqual(["reached", "reached", "current", "pending", "pending"]);
        expect(steps(env)[0].textContent).toContain("Tú");
        expect(steps(env)[1].textContent).toContain("Ana");
        expect(steps(env)[2].textContent).toContain("Tú");
        expect(metas(env)).toEqual(["1 dic · Tú", "2 dic · Ana", "3 dic · Tú", "Pendiente", "—"]);
        expect(steps(env)[0].getAttribute("aria-label")).toContain("Paso 1 de 5: Calculada, alcanzado");
        expect(steps(env)[2].getAttribute("aria-current")).toBe("step");
    });

    it("cada estado usa las clases del mockup: relleno, anillo del actual y gris del pendiente", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), mariana);
        const [reached, , current, pending] = steps(env);
        expect(reached.classList.contains("bg-surface-container-low")).toBe(true);
        expect(query(reached, "[data-testid='step-marker']").classList.contains("bg-primary")).toBe(true);
        expect(current.classList.contains("border-primary")).toBe(true);
        expect(current.classList.contains("bg-primary-container/40")).toBe(true);
        expect(query(current, "[data-testid='step-marker']").classList.contains("border-2")).toBe(true);
        expect(pending.classList.contains("bg-surface")).toBe(true);
        expect(query(pending, "[data-testid='step-marker']").classList.contains("bg-surface-container")).toBe(true);
        const list = query(env.el, "ol[aria-label='Avance de la liquidación']");
        expect(list.classList.contains("sm:grid-cols-5")).toBe(true);
        expect(list.classList.contains("grid-cols-1")).toBe(true);
    });

    it("una liquidación verificada tiene los cuatro primeros pasos alcanzados y cancelada sin alcanzar", async () => {
        const done = await openDetail(settlementIn("VERIFIED_SETTLED"), completeHistory(), luis);
        expect(states(done)).toEqual(["reached", "reached", "reached", "current", "pending"]);
        expect(metas(done)[4]).toBe("—");
        resetBody();
        const cancelled = await openDetail(settlementIn("CANCELLED"), cancelledHistory(), luis);
        expect(states(cancelled)).toEqual(["reached", "reached", "unreached", "unreached", "current"]);
        expect(metas(cancelled).slice(2, 4)).toEqual(["—", "—"]);
    });

    it("un pago instantáneo marca todo el camino previo como no alcanzado", async () => {
        const env = await openDetail(settlementIn("VERIFIED_SETTLED"), instantHistory(), luis);
        expect(states(env)).toEqual(["unreached", "unreached", "unreached", "current", "pending"]);
        expect(metas(env)[3]).toBe("3 dic · Tú");
        expect(phrases(env)).toEqual(["Saldada al instante por ti"]);
    });

    it("tras un rechazo vuelve a «Calculada» y el motivo se lee bajo el resumen", async () => {
        const env = await openDetail(settlementIn("CALCULATED_PENDING"), rejectedHistory(), mariana);
        expect(states(env)[0]).toBe("current");
        expect(env.el.querySelector("[data-testid='rejected-notice']")).toBeNull();
        const summary = query(env.el, "section[aria-label='Resumen de la liquidación']");
        expect(text(query(summary, "[data-testid='rejected-note']"))).toBe("Motivo: No llegó el dinero");
    });

    it("al notificar de nuevo el motivo del rechazo ya no se muestra bajo el resumen", async () => {
        const history = [
            ...rejectedHistory(),
            ...notifiedHistory()
                .slice(1)
                .map((item) => ({ ...item })),
        ];
        const env = await openDetail(settlementIn("NOTIFIED"), history, mariana);
        expect(env.el.querySelector("[data-testid='rejected-note']")).toBeNull();
    });

    it("una liquidación cancelada muestra el motivo de la cancelación bajo el resumen", async () => {
        const env = await openDetail(settlementIn("CANCELLED"), cancelledHistory(), mariana);
        const summary = query(env.el, "section[aria-label='Resumen de la liquidación']");
        expect(text(query(summary, "[data-testid='cancelled-note']"))).toBe(
            "Motivo de la cancelación: Ya no se necesita",
        );
        expect(env.el.querySelector("[data-testid='rejected-note']")).toBeNull();
    });

    it("sin historial el estado vigente sigue dibujándose", async () => {
        const env = await openDetail(settlementIn("NOTIFIED"), [], mariana);
        expect(states(env)[1]).toBe("current");
        expect(metas(env)[1]).toBe("—");
        expect(query(env.el, "[data-testid='history-empty']").textContent.trim()).toBe("Sin movimientos todavía");
    });

    it("mientras carga muestra el esqueleto del detalle y no el avance", async () => {
        const env = await setup({ ...mariana, url: `/liquidaciones/${settlementId("NOTIFIED")}` });
        await flushGroups(env);
        expect(query(env.el, "zx-settlements-skeleton").getAttribute("aria-busy")).toBe("true");
        expect(env.el.querySelector("zx-settlement-progress")).toBeNull();
        env.http.match(() => true);
    });

    it.each([403, 404])("un %i muestra «No encontramos esta liquidación» con enlace a la lista", async (status) => {
        const env = await setup({ ...mariana, url: `/liquidaciones/${MISSING_SETTLEMENT_ID}` });
        await flushGroups(env);
        const body = failure(status, status === 403 ? "forbidden" : "not_found");
        env.http.expectOne(`${URL}/${MISSING_SETTLEMENT_ID}`).flush(body.body, body.init);
        env.http.match(() => true);
        await settle(env.fixture);
        expect(env.el.textContent).toContain("No encontramos esta liquidación");
        expect(env.el.querySelector("a[href='/liquidaciones']")).not.toBeNull();
        expect(env.el.querySelector("zx-settlement-progress")).toBeNull();
    });

    it("un identificador que no es UUID muestra lo mismo sin pedir nada", async () => {
        const env = await setup({ ...mariana, url: "/liquidaciones/abc" });
        await flushGroups(env);
        expect(env.el.textContent).toContain("No encontramos esta liquidación");
        env.http.expectNone((r) => r.url.startsWith(`${URL}/`));
    });

    it("un 500 muestra el error con «Reintentar» que repite la consulta", async () => {
        const data = settlementIn("NOTIFIED");
        const env = await openDetail(data, notifiedHistory(), mariana, { get: { fail: 500 } });
        expect(env.el.querySelector("zx-error-state")).not.toBeNull();
        [...env.el.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
        await settle(env.fixture);
        const requests = env.http.match((r) => r.url === `${URL}/${data.id}`);
        expect(requests).toHaveLength(1);
        requests[0].flush(data);
        env.http.match(() => true);
        await settle(env.fixture);
        expect(env.el.querySelector("zx-settlement-progress")).not.toBeNull();
    });

    it("un historial fallido deja el resto del detalle y ofrece reintentar solo el historial", async () => {
        const data = settlementIn("NOTIFIED");
        const env = await openDetail(data, [], mariana, { history: { fail: 500 } });
        expect(env.el.querySelector("zx-settlement-progress")).not.toBeNull();
        const section = query(env.el, "section[aria-label='Historial']");
        expect(section.querySelector("zx-error-state")).not.toBeNull();
        [...section.querySelectorAll("button")].find((b) => text(b) === "Reintentar")?.click();
        await settle(env.fixture);
        expect(env.http.match((r) => r.url === `${URL}/${data.id}/historial`)).toHaveLength(1);
        expect(env.http.match((r) => r.url === `${URL}/${data.id}`)).toHaveLength(0);
        env.http.match(() => true);
    });
});

describe("historial (R8)", () => {
    it("lista del más reciente al más antiguo con frase, autor, fecha, hora de 24 h y la hora a la derecha", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), mariana);
        expect(phrases(env)).toEqual(["Pago declarado por ti", "Notificada por Ana", "Liquidación creada por ti"]);
        const meta = [...env.el.querySelectorAll("[data-testid='history-meta']")].map(text);
        expect(meta[1]).toMatch(/^Ana · 2 dic · \d{2}:\d{2}$/);
        const times = [...env.el.querySelectorAll("[data-testid='history-time']")].map(text);
        expect(times).toHaveLength(3);
        for (const [index, time] of times.entries()) {
            expect(time).toMatch(/^\d{2}:\d{2}$/);
            expect(meta[index].endsWith(time)).toBe(true);
        }
    });

    it("la nota de cada transición va como tercera línea tenue solo en las filas que la traen", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), mariana);
        const rows = [...env.el.querySelectorAll<HTMLElement>("[data-testid='history-row']")];
        const notes = rows.map((row) => row.querySelector("[data-testid='history-note']"));
        expect(notes.map((note) => (note === null ? null : text(note)))).toEqual(["Transferencia 123", null, null]);
        const note = notes[0] as HTMLElement;
        expect(note.classList.contains("text-on-surface-variant")).toBe(true);
        expect(note.classList.contains("text-body-md")).toBe(true);
        expect(note.classList.contains("[overflow-wrap:anywhere]")).toBe(true);
        expect(note.previousElementSibling?.getAttribute("data-testid")).toBe("history-meta");
    });

    it("la nota del rechazo también aparece en la fila de la transición", async () => {
        const env = await openDetail(settlementIn("CALCULATED_PENDING"), rejectedHistory(), mariana);
        const [first] = [...env.el.querySelectorAll<HTMLElement>("[data-testid='history-row']")];
        expect(text(query(first, "[data-testid='history-note']"))).toBe("No llegó el dinero");
    });

    it("cada fila lleva el icono y color del mockup: creada en primary-container, notificada en secondary-container", async () => {
        const env = await openDetail(settlementIn("NOTIFIED"), notifiedHistory(), mariana);
        const [notified, created] = [...env.el.querySelectorAll<HTMLElement>("[data-testid='history-row']")];
        const badge = (row: HTMLElement) => query(row, "span.rounded-full");
        expect(badge(notified).classList.contains("bg-secondary-container")).toBe(true);
        expect(badge(notified).textContent.trim()).toBe("notifications_active");
        expect(badge(created).classList.contains("bg-primary-container")).toBe(true);
        expect(badge(created).textContent.trim()).toBe("calculate");
        expect(badge(created).classList.contains("h-8")).toBe(true);
        expect(query(notified, "[data-testid='history-phrase']").classList.contains("text-label-lg")).toBe(true);
        expect(query(notified, "[data-testid='history-time']").classList.contains("font-mono")).toBe(true);
    });

    it("quien actúa sin ser parte lleva «(administración)»", async () => {
        const env = await openDetail(settlementIn("CANCELLED", { fromUserId: LUIS_ID }), cancelledHistory(), luis);
        const meta = [...env.el.querySelectorAll("[data-testid='history-meta']")].map(text);
        expect(meta.some((line) => line.includes("(administración)"))).toBe(true);
    });

    it("las filas entran escalonadas", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), mariana);
        const rows = [...env.el.querySelectorAll<HTMLElement>("[data-testid='history-row']")];
        expect(rows.map((row) => row.style.getPropertyValue("--zx-index"))).toEqual(["0", "1", "2"]);
        expect(rows.every((row) => row.classList.contains("zx-item-in"))).toBe(true);
    });

    it("la frase de la fila nombra a quien actuó", async () => {
        const env = await openDetail(settlementIn("NOTIFIED"), createdHistory(), luis, {});
        expect(phrases(env)[0]).toContain("Mariana");
    });
});

describe("acciones por rol y estado (R9)", () => {
    it("calca «Acciones»: la ayuda de declarar y los botones del mockup con icono de 18 px", async () => {
        const env = await openDetail(settlementIn("NOTIFIED"), notifiedHistory(), mariana);
        const section = query(env.el, "section[aria-label='Acciones']");
        expect(text(query(section, "h2"))).toBe("Acciones");
        expect(text(query(section, "[data-testid='actions-help']"))).toBe(
            "Declara el pago cuando hayas realizado la transferencia para pasar a revisión.",
        );
        const declare = action(env, "declare");
        for (const name of ["bg-primary", "px-gutter-lg", "min-h-11", "rounded-full", "text-label-lg"]) {
            expect(declare.classList.contains(name)).toBe(true);
        }
        expect(query(declare, ".material-symbols-outlined").textContent).toBe("payments");
        expect(query(declare, ".material-symbols-outlined").classList.contains("text-[18px]")).toBe(true);
        expect(text(declare)).toBe("Declarar pago");
    });

    it("«Cancelar liquidación» lleva el estilo de error y «Rechazar pago» con borde; la ayuda de declarar no sale sin declarar", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), {});
        const cancel = action(env, "cancel");
        expect(cancel.classList.contains("bg-error-container")).toBe(true);
        expect(cancel.classList.contains("text-on-error-container")).toBe(true);
        expect(query(cancel, ".material-symbols-outlined").textContent).toBe("cancel");
        expect(text(cancel)).toBe("Cancelar liquidación");
        expect(action(env, "reject").classList.contains("border-outline-variant")).toBe(true);
        expect(action(env, "verify").classList.contains("bg-primary")).toBe(true);
        expect(env.el.querySelector("[data-testid='actions-help']")).toBeNull();
    });

    it("la deudora en «Calculada» solo espera a que la acreedora notifique y puede eliminarla", async () => {
        const env = await openDetail(settlementIn("CALCULATED_PENDING"), createdHistory(), mariana);
        expect(actions(env)).toEqual(["action-remove"]);
        expect(text(query(env.el, "[data-testid='waiting']"))).toBe(
            "Esperando a que Ana notifique el cobro: hasta entonces no puedes declarar el pago.",
        );
    });

    it("la acreedora que administra en «Calculada» puede notificar, cancelar y eliminar, y la deudora ve «Declarar» tras notificar", async () => {
        const ana = await openDetail(settlementIn("CALCULATED_PENDING"), createdHistory(), {});
        expect(actions(ana)).toEqual(["action-cancel", "action-remove", "action-notify"]);
        resetBody();
        const deudora = await openDetail(settlementIn("NOTIFIED"), notifiedHistory(), mariana);
        expect(actions(deudora)).toEqual(["action-declare"]);
    });

    it("en revisión la acreedora puede verificar, rechazar y cancelar; la deudora espera", async () => {
        const ana = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), {});
        expect(actions(ana)).toEqual(["action-cancel", "action-reject", "action-verify"]);
        resetBody();
        const deudora = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), mariana);
        expect(actions(deudora)).toEqual([]);
        expect(text(query(deudora.el, "[data-testid='waiting']"))).toBe(
            "Esperando a que Ana verifique o rechace tu pago.",
        );
    });

    it("un tercero y la lectora no ven acciones ni sección de acciones", async () => {
        for (const who of [luis, rea]) {
            const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), who);
            expect(actions(env)).toEqual([]);
            expect(env.el.querySelector("section[aria-label='Acciones']")).toBeNull();
            resetBody();
        }
    });

    it("las liquidaciones cerradas solo ofrecen «Eliminar» a quien administra, nunca a la acreedora raso", async () => {
        const closed = await openDetail(settlementIn("CANCELLED"), cancelledHistory(), {});
        expect(actions(closed)).toEqual(["action-remove"]);
        resetBody();
        const verified = await openDetail(settlementIn("VERIFIED_SETTLED"), completeHistory(), {});
        expect(actions(verified)).toEqual([]);
    });

    it("quien administra en nombre de otros lo ve señalado", async () => {
        const env = await openDetail(
            settlementIn("NOTIFIED", { fromUserId: MARIANA_ID, toUserId: LUIS_ID }),
            notifiedHistory(),
            {},
        );
        expect(text(query(env.el, "[data-testid='acting-as-manager']"))).toBe("Actúas como administración del hogar.");
        resetBody();
        const own = await openDetail(settlementIn("CALCULATED_PENDING"), createdHistory(), {});
        expect(own.el.querySelector("[data-testid='acting-as-manager']")).toBeNull();
    });

    it("«Notificar cobro» envía el cuerpo vacío, avisa y recarga detalle e historial", async () => {
        const data = settlementIn("CALCULATED_PENDING");
        const env = await openDetail(data, createdHistory(), {});
        action(env, "notify").click();
        await settle(env.fixture);
        const request = env.http.expectOne(`${URL}/${data.id}/notificada`);
        expect(request.request.method).toBe("PATCH");
        expect(request.request.body).toEqual({});
        request.flush(settlementIn("NOTIFIED"));
        await settle(env.fixture);
        expect(toastMessages()).toContain("Cobro notificado.");
        expect(env.http.match((r) => r.url === `${URL}/${data.id}`)).toHaveLength(1);
        expect(env.http.match((r) => r.url === `${URL}/${data.id}/historial`)).toHaveLength(1);
    });

    it("«Declarar pago» abre un panel de nota y envía la referencia recortada", async () => {
        const data = settlementIn("NOTIFIED");
        const env = await openDetail(data, notifiedHistory(), mariana);
        action(env, "declare").click();
        await settle(env.fixture);
        expect(action(env, "declare").getAttribute("aria-expanded")).toBe("true");
        fill(env, "Referencia del pago", "  SPEI 99  ");
        query(env.el, "[data-testid='panel-confirm']").click();
        await settle(env.fixture);
        const request = env.http.expectOne(`${URL}/${data.id}/pagada_en_revision`);
        expect(request.request.body).toEqual({ notes: "SPEI 99" });
        request.flush(settlementIn("PAID_UNDER_REVIEW"));
        env.http.match(() => true);
        await settle(env.fixture);
        expect(toastMessages()).toContain("Pago declarado.");
    });

    it("el panel sin nota envía el cuerpo vacío y volver lo cierra sin pedir nada", async () => {
        const data = settlementIn("PAID_UNDER_REVIEW");
        const env = await openDetail(data, reviewHistory(), {});
        action(env, "reject").click();
        await settle(env.fixture);
        expect(query(env.el, "[data-testid='action-panel']").textContent).toContain("Motivo del rechazo");
        [...env.el.querySelectorAll<HTMLElement>("[data-testid='action-panel'] button")]
            .find((b) => text(b) === "Volver")
            ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await settle(env.fixture);
        expect(env.el.querySelector("[data-testid='action-panel']")).toBeNull();
        action(env, "reject").click();
        await settle(env.fixture);
        query(env.el, "[data-testid='panel-confirm']").click();
        await settle(env.fixture);
        const request = env.http.expectOne(`${URL}/${data.id}/calculada_pendiente`);
        expect(request.request.body).toEqual({});
        env.http.match(() => true);
    });

    it("una nota de más de 1000 caracteres bloquea la confirmación del panel", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), {});
        action(env, "cancel").click();
        await settle(env.fixture);
        fill(env, "Motivo de la cancelación", "x".repeat(1001));
        expect(env.el.textContent).toContain("La nota no puede pasar de 1000 caracteres.");
        query(env.el, "[data-testid='panel-confirm']").click();
        await settle(env.fixture);
        env.http.expectNone((r) => r.url.endsWith("/anulada"));
    });

    it("«Verificar y saldar» confirma, lo dice con el monto y la pareja, y envía", async () => {
        const data = settlementIn("PAID_UNDER_REVIEW");
        const env = await openDetail(data, reviewHistory(), {});
        action(env, "verify").click();
        await settle(env.fixture);
        expect(env.confirmCalls).toEqual([
            expect.objectContaining({
                title: "¿Verificar y saldar esta liquidación?",
                message:
                    "Verificar y saldar reduce el saldo directo entre Mariana y tú en $40.00 y no se puede deshacer.",
                confirmLabel: "Verificar y saldar",
            }),
        ]);
        const request = env.http.expectOne(`${URL}/${data.id}/verificada_liquidada`);
        request.flush(settlementIn("VERIFIED_SETTLED"));
        env.http.match(() => true);
        await settle(env.fixture);
        expect(toastMessages()).toContain("Liquidación verificada y saldada.");
    });

    it("si se cancela la confirmación de verificar no se envía nada", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), {
            confirm: () => Promise.resolve(false),
        });
        action(env, "verify").click();
        await settle(env.fixture);
        env.http.expectNone((r) => r.url.endsWith("/verificada_liquidada"));
        expect(action(env, "verify").getAttribute("aria-busy")).toBeNull();
    });

    it("«Eliminar» confirma como destructivo, borra y vuelve a la lista", async () => {
        const data = settlementIn("CANCELLED");
        const env = await openDetail(data, cancelledHistory(), {});
        action(env, "remove").click();
        await settle(env.fixture);
        expect(env.confirmCalls).toEqual([
            expect.objectContaining({ title: "¿Eliminar esta liquidación?", destructive: true }),
        ]);
        const request = env.http.expectOne(`${URL}/${data.id}`);
        expect(request.request.method).toBe("DELETE");
        request.flush(null, { status: 204, statusText: "No Content" });
        await settle(env.fixture);
        expect(toastMessages()).toContain("Liquidación eliminada.");
        expect(env.router.url).toBe("/liquidaciones");
        env.http.match(() => true);
    });

    it("mientras una acción está en vuelo las demás se bloquean y un segundo clic no duplica", async () => {
        const data = settlementIn("CALCULATED_PENDING");
        const env = await openDetail(data, createdHistory(), {});
        action(env, "notify").click();
        action(env, "notify").click();
        await settle(env.fixture);
        expect(env.http.match((r) => r.url.endsWith("/notificada"))).toHaveLength(1);
        expect(action(env, "notify").getAttribute("aria-busy")).toBe("true");
        expect((action(env, "cancel") as HTMLButtonElement).disabled).toBe(true);
    });
});

describe("errores de acciones (R10)", () => {
    async function conflict(
        status: ReturnType<typeof settlementIn>["status"],
        after: ReturnType<typeof settlementIn>,
        name: string,
        slug: string,
    ) {
        const data = settlementIn(status);
        const env = await openDetail(data, [], {});
        action(env, name).click();
        await settle(env.fixture);
        const request = env.http.expectOne(`${URL}/${data.id}/${slug}`);
        request.flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne(`${URL}/${data.id}`).flush(after);
        env.http.match(() => true);
        await settle(env.fixture);
        return env;
    }

    it("409 por otra persona: dice a qué estado cambió y recarga", async () => {
        const env = await conflict("CALCULATED_PENDING", settlementIn("NOTIFIED"), "notify", "notificada");
        expect(text(query(env.el, "[data-testid='notice']"))).toBe(
            "Otra persona ya cambió esta liquidación a Notificada.",
        );
    });

    it("409 al verificar con saldo agotado: explica el saldo actual y sugiere rechazar o cancelar", async () => {
        const data = settlementIn("PAID_UNDER_REVIEW");
        const env = await openDetail(data, reviewHistory(), {});
        action(env, "verify").click();
        await settle(env.fixture);
        env.http
            .expectOne(`${URL}/${data.id}/verificada_liquidada`)
            .flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne(`${URL}/${data.id}`).flush(data);
        await settle(env.fixture);
        env.http
            .match((r) => r.url.endsWith("/balance"))
            .forEach((r) => {
                r.flush({ data: [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 1000 }] });
            });
        env.http.match(() => true);
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='notice']"))).toContain("ya no cubre $40.00 (saldo actual: $10.00)");
        expect(text(query(env.el, "[data-testid='notice']"))).toContain("Puedes rechazar o cancelar esta liquidación.");
        expect(directBalances()).toHaveLength(3);
    });

    it("409 al eliminar explica que solo se eliminan pendientes o canceladas", async () => {
        const data = settlementIn("CANCELLED");
        const env = await openDetail(data, cancelledHistory(), {});
        action(env, "remove").click();
        await settle(env.fixture);
        env.http
            .expectOne((r) => r.url === `${URL}/${data.id}` && r.method === "DELETE")
            .flush(failure(409, "conflict").body, failure(409).init);
        await settle(env.fixture);
        env.http.expectOne((r) => r.url === `${URL}/${data.id}` && r.method === "GET").flush(data);
        env.http.match(() => true);
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='notice']"))).toBe(
            "Solo se pueden eliminar liquidaciones pendientes o canceladas.",
        );
    });

    it("403 muestra el aviso de rol y vuelve a pedir los miembros", async () => {
        const data = settlementIn("CALCULATED_PENDING");
        const env = await openDetail(data, createdHistory(), {});
        action(env, "notify").click();
        await settle(env.fixture);
        env.http.expectOne(`${URL}/${data.id}/notificada`).flush(failure(403, "forbidden").body, failure(403).init);
        await settle(env.fixture);
        expect(text(query(env.el, "[data-testid='notice']"))).toBe("Tu rol en este hogar no permite esta acción.");
        expect(env.http.match((r) => r.url.endsWith("/miembros"))).toHaveLength(1);
        env.http.match(() => true);
    });

    it("404 avisa que ya no existe y vuelve a la lista", async () => {
        const data = settlementIn("CALCULATED_PENDING");
        const env = await openDetail(data, createdHistory(), {});
        action(env, "notify").click();
        await settle(env.fixture);
        env.http.expectOne(`${URL}/${data.id}/notificada`).flush(failure(404, "not_found").body, failure(404).init);
        await settle(env.fixture);
        expect(toastMessages()).toContain("Esta liquidación ya no existe.");
        expect(env.router.url).toBe("/liquidaciones");
        env.http.match(() => true);
    });

    it("un 500 no repite la acción y avisa que no se sabe si se completó", async () => {
        const data = settlementIn("CALCULATED_PENDING");
        const env = await openDetail(data, createdHistory(), {});
        action(env, "notify").click();
        await settle(env.fixture);
        env.http.expectOne(`${URL}/${data.id}/notificada`).flush(failure(500).body, failure(500).init);
        await settle(env.fixture);
        env.http.expectNone((r) => r.url.endsWith("/notificada"));
        expect(text(query(env.el, "[data-testid='notice']"))).toBe(
            "No sabemos si la acción se completó. Actualiza la liquidación antes de volver a intentarlo.",
        );
        env.http.match(() => true);
    });
});

describe("pista del saldo al verificar (R9)", () => {
    it("a quien puede verificar le muestra el saldo directo, y avisa si ya no cubre el monto", async () => {
        const data = settlementIn("PAID_UNDER_REVIEW");
        const ok = await openDetail(data, reviewHistory(), {});
        expect(text(query(ok.el, "[data-testid='verify-hint']"))).toBe("Saldo directo: $40.00");
        resetBody();
        const low = await openDetail(
            data,
            reviewHistory(),
            {},
            {
                direct: { body: { data: [{ debtorId: MARIANA_ID, creditorId: ANA_ID, amountInCents: 1000 }] } },
            },
        );
        expect(text(query(low.el, "[data-testid='verify-hint']"))).toBe(
            "El saldo directo actual es $10.00 y ya no cubre esta liquidación: no se podrá verificar.",
        );
    });

    it("quien no puede verificar no dispara la consulta de saldo", async () => {
        const env = await openDetail(settlementIn("PAID_UNDER_REVIEW"), reviewHistory(), mariana);
        expect(env.seen["direct"]).toHaveLength(0);
        expect(env.el.querySelector("[data-testid='verify-hint']")).toBeNull();
    });
});
