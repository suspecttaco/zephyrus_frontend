import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ModalSession, NOW, SeenValues, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import {
    agua,
    confirmation,
    confirmedOccurrence,
    DEBITO_ID,
    INTERNET_ID,
    occurrence,
    occurrencePage,
    payment,
    posting,
    VISA_ID,
} from "./recurring-fixtures";
import type { Occurrence, RecurringPayment } from "./recurring-model";
import { RecurringConfirmDialogComponent } from "./recurring-confirm-dialog.component";
import { API, failure, found, MX, TODAY_NOW } from "./recurring-testing";

const VISA = creditAccount({ id: VISA_ID, name: "Visa Oro", availableCreditInCents: 1_000_000 });
const NOMINA = account({ id: DEBITO_ID, name: "Nómina", balanceInCents: 100_000 });
const CONFIRM = (id = INTERNET_ID) => `${API}/pagos-recurrentes/${id}/confirmaciones`;

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
}

interface Options {
    item?: RecurringPayment;
    params?: Record<string, string>;
    accounts?: Account[];
    occurrences?: Occurrence[];
    load?: boolean;
}

async function open({
    item = payment(),
    params,
    accounts = [VISA, NOMINA],
    occurrences = [],
    load = true,
}: Options = {}) {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap({ id: item.id, ...params }), "2xl", "t", "d", {
        requestClose,
        complete,
    });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal("MEMBER") } },
            { provide: DIALOG_DATA, useValue: { session } },
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const fixture = TestBed.createComponent(RecurringConfirmDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    const occurrencesReqs = () =>
        http.match((r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.get("paymentId") === item.id);
    const labelOf = (label: string) => {
        const labelEl = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!labelEl) {
            throw new Error(`Sin campo ${label}`);
        }
        return labelEl;
    };
    const view = {
        fixture,
        http,
        el,
        session,
        requestClose,
        complete,
        occurrencesReqs,
        text: () => spacedText(el),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        control: (label: string) => queryInput(el, `#${labelOf(label).htmlFor}`),
        submit: () => queryButton(el, "button[type='submit']"),
        formError: () => {
            const alert = el.querySelector("[data-testid='form-error-panel'] zx-alert");
            return alert === null ? null : spacedText(alert);
        },
        type(label: string, value: string) {
            const input = view.control(label);
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        async send() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        async respond(
            list: Occurrence[] = occurrences,
            accountList: Account[] = accounts,
            current: RecurringPayment = item,
        ) {
            http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${item.id}` }).flush(current);
            http.expectOne(`${API}/accounts`).flush(accountList);
            for (const req of occurrencesReqs()) {
                req.flush(occurrencePage(list));
            }
            await settle(fixture);
        },
    };
    if (load) {
        await view.respond();
    }
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("RecurringConfirmDialogComponent: formulario", () => {
    it("muestra «Confirmar pago» con «{nombre} · Pago del {fecha}» en el marco del modal", async () => {
        const v = await open();
        expect(query(v.el, "h2").textContent.trim()).toBe("Confirmar pago");
        expect(query(v.el, "#d").textContent.trim()).toBe("Internet · Pago del 12 ene 2027");
    });

    it("pide el pago, las cuentas y la ventana de 92 días con paymentId y límite 100", async () => {
        const v = await open({ params: { ocurrencia: "2026-12-12" }, load: false });
        const reqs = v.occurrencesReqs();
        expect(reqs).toHaveLength(1);
        expect(reqs[0].request.params.get("from")).toBe("2026-09-13");
        expect(reqs[0].request.params.get("to")).toBe("2026-12-15");
        expect(reqs[0].request.params.get("limit")).toBe("100");
        v.http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` }).flush(payment());
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        reqs[0].flush(occurrencePage([]));
    });

    it("una ocurrencia más antigua que la ventana añade una segunda consulta de ese día", async () => {
        const v = await open({ params: { ocurrencia: "2026-06-01" }, load: false });
        const reqs = v.occurrencesReqs();
        expect(reqs.map((r) => r.request.params.get("from"))).toEqual(["2026-09-13", "2026-06-01"]);
        v.http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` }).flush(payment());
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        reqs.forEach((r) => {
            r.flush(occurrencePage([]));
        });
    });

    it("la ocurrencia de la ruta fija la fecha del subtítulo y no hay selector de ocurrencia", async () => {
        const v = await open({
            params: { ocurrencia: "2026-12-12" },
            occurrences: [occurrence({ date: "2026-12-12", status: "OVERDUE" })],
        });
        expect(query(v.el, "#d").textContent.trim()).toBe("Internet · Pago del 12 dic 2026");
        expect(v.el.querySelector("zx-select-field")).toBeNull();
        expect(v.el.querySelector("[data-testid='stale-note']")).toBeNull();
    });

    it("la cuenta de cargo es un bloque de texto de solo lectura con el crédito disponible y «Para cambiarla, edita el pago.»", async () => {
        const v = await open();
        const block = query(v.el, "[data-testid='account-line']");
        expect(spacedText(block)).toBe(
            "Cuenta de cargo Visa Oro · Crédito · Crédito disponible: $10,000.00 Para cambiarla, edita el pago.",
        );
        expect(block.querySelector("input, button, select")).toBeNull();
    });

    it("precarga monto, fecha de pago de hoy y asiento con la demora, y el monto del pago como referencia", async () => {
        const v = await open();
        expect(v.control("Monto").value).toBe("599.00");
        expect(v.control("Fecha en que pagaste").value).toBe("2026-12-14");
        expect(v.control("Fecha de asiento").value).toBe("2026-12-18");
        expect(v.control("Descripción (opcional)").getAttribute("placeholder")).toBe("Internet");
        expect(v.text()).toContain("Monto del pago: $599.00");
        expect(v.text()).toContain("Si la dejas vacía se usa el nombre del pago.");
        expect(v.text()).toContain(
            "El banco puede asentar el pago días después; el ciclo de tu tarjeta se cuenta por esta fecha.",
        );
        expect(v.el.querySelector("[data-testid='amount-note']")).toBeNull();
    });

    it("la línea de efecto resta del crédito disponible y se actualiza con el monto", async () => {
        const v = await open();
        const line = query(v.el, "[data-testid='preview-line']");
        expect(spacedText(line)).toBe("Crédito disponible de Visa Oro después: $9,401.00");
        expect(line.textContent).toContain("check_circle");
        v.type("Monto", "700.00");
        await settle(v.fixture);
        expect(query(v.el, "[data-testid='preview-after']").textContent.trim()).toBe("$9,300.00");
    });

    it("en débito la línea dice «Saldo de …» y puede quedar negativa sin bloquear el envío", async () => {
        const v = await open({ item: agua() });
        expect(v.text()).toContain("Saldo de Nómina después:");
        v.type("Monto", "5000.00");
        await settle(v.fixture);
        expect(query(v.el, "[data-testid='preview-after']").textContent.trim()).toBe("-$4,000.00");
        expect(v.submit().disabled).toBe(false);
    });

    it("cambiar la fecha de pago arrastra el asiento hasta que se toca el asiento o se pulsa «Igual que la fecha de pago»", async () => {
        const v = await open();
        v.type("Fecha en que pagaste", "2026-12-10");
        await settle(v.fixture);
        expect(v.control("Fecha de asiento").value).toBe("2026-12-14");
        v.type("Fecha de asiento", "2026-12-20");
        await settle(v.fixture);
        v.type("Fecha en que pagaste", "2026-12-11");
        await settle(v.fixture);
        expect(v.control("Fecha de asiento").value).toBe("2026-12-20");
        queryButton(v.el, "[data-testid='same-posted']").click();
        await settle(v.fixture);
        expect(v.control("Fecha de asiento").value).toBe("2026-12-11");
    });

    it("validación local: monto inválido y asiento fuera de rango no envían nada", async () => {
        const v = await open();
        v.type("Monto", "0");
        v.type("Fecha de asiento", "2026-12-01");
        await v.send();
        v.http.expectNone(CONFIRM());
        expect(v.text()).toContain("Escribe un monto mayor que cero, por ejemplo 599.00.");
        expect(v.text()).toContain("La fecha de asiento no puede ser anterior a la de pago");
        expect(document.activeElement).toBe(v.control("Monto"));
    });

    it("una fecha de la ruta que ya no se puede confirmar elige la primera y lo avisa", async () => {
        const v = await open({
            params: { ocurrencia: "2026-10-01" },
            occurrences: [occurrence({ date: "2026-12-12", status: "OVERDUE" })],
        });
        expect(query(v.el, "[data-testid='stale-note']").textContent).toContain("Esa fecha ya no se puede confirmar");
        expect(query(v.el, "#d").textContent.trim()).toBe("Internet · Pago del 12 dic 2026");
    });

    it("el pie lleva «Cancelar» y «Confirmar pago» en píldoras de 44 px", async () => {
        const v = await open();
        const [cancel, submit] = [...query(v.el, "footer").querySelectorAll("button")];
        expect(cancel.textContent.trim()).toBe("Cancelar");
        expect(submit.textContent.trim()).toBe("Confirmar pago");
        for (const button of [cancel, submit]) {
            expect(button.classList.contains("min-h-11")).toBe(true);
            expect(button.classList.contains("rounded-full!")).toBe(true);
        }
        cancel.click();
        expect(v.requestClose).toHaveBeenCalledOnce();
    });

    it("un id inválido o un 404 muestran «No encontramos este pago» sin pie", async () => {
        const bad = await open({ item: payment({ id: "abc" }), load: false });
        expect(bad.text()).toContain("No encontramos este pago");
        bad.http.expectNone(`${API}/pagos-recurrentes/abc`);
        expect(bad.el.querySelector("footer button")).toBeNull();
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const gone = await open({ load: false });
        const err = failure(404, "not_found");
        gone.http
            .expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` })
            .flush(err.body, err.init);
        gone.http.expectOne(`${API}/accounts`).flush([VISA]);
        gone.occurrencesReqs().forEach((r) => {
            r.flush(occurrencePage([]));
        });
        await settle(gone.fixture);
        expect(gone.text()).toContain("No encontramos este pago");
    });

    it("un error de carga da el estado de error con «Reintentar»", async () => {
        const v = await open({ load: false });
        const err = failure(500, "unexpected_error");
        v.http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` }).flush(err.body, err.init);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        v.occurrencesReqs().forEach((r) => {
            r.flush(occurrencePage([]));
        });
        await settle(v.fixture);
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
        queryButton(v.el, "zx-error-state button").click();
        await settle(v.fixture);
        await v.respond();
        expect(v.control("Monto").value).toBe("599.00");
    });

    it("muestra el esqueleto accesible mientras carga", async () => {
        const v = await open({ load: false });
        const skeleton = query(v.el, "zx-recurring-form-skeleton");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
        v.http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` });
        v.http.expectOne(`${API}/accounts`);
        v.occurrencesReqs();
    });

    it("hasUnsavedChanges solo es verdadero tras editar algo", async () => {
        const v = await open();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        v.type("Descripción (opcional)", "Enero");
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });
});

describe("RecurringConfirmDialogComponent: envío", () => {
    const ready = () =>
        open({
            params: { ocurrencia: "2026-12-12" },
            occurrences: [occurrence({ date: "2026-12-12", status: "OVERDUE" })],
        });

    it("201 manda el cuerpo, avisa con el nombre y cierra con `recurring-confirmed`", async () => {
        const v = await ready();
        v.type("Fecha en que pagaste", "2026-12-12");
        await settle(v.fixture);
        v.type("Fecha de asiento", "2026-12-16");
        await v.send();
        const req = v.http.expectOne(CONFIRM());
        expect(req.request.body).toEqual({
            occurrenceDate: "2026-12-12",
            amountInCents: 59_900,
            paidAt: "2026-12-12T12:00:00-06:00",
            postedDate: "2026-12-16",
        });
        req.flush(
            confirmation({
                posting: posting({ statement: { ...found(posting().statement), shiftedToNextCycle: false } }),
            }),
        );
        await settle(v.fixture);
        expect(v.toasts()).toEqual(["Pago de Internet confirmado"]);
        expect(v.complete).toHaveBeenCalledExactlyOnceWith({ type: "recurring-confirmed", id: INTERNET_ID });
    });

    it("si el cargo pasa al ciclo siguiente el aviso añade el texto del ciclo", async () => {
        const v = await ready();
        await v.send();
        v.http.expectOne(CONFIRM()).flush(confirmation());
        await settle(v.fixture);
        expect(v.toasts()).toEqual([
            "Pago de Internet confirmado. Pasa al ciclo siguiente: cuenta en el corte del 15 ene 2027.",
        ]);
        expect(v.complete).toHaveBeenCalledExactlyOnceWith({ type: "recurring-confirmed", id: INTERNET_ID });
    });

    it("recuerda la cifra previa de la cuenta para que el origen la anime", async () => {
        const v = await ready();
        await v.send();
        v.http.expectOne(CONFIRM()).flush(confirmation());
        await settle(v.fixture);
        expect(TestBed.inject(SeenValues).get(`${VISA_ID}:available`)).toBe(1_000_000);
    });

    it("pago hoy no envía paidAt y la descripción vacía no viaja", async () => {
        const v = await ready();
        await v.send();
        const body = v.http.expectOne(CONFIRM()).request.body as Record<string, unknown>;
        expect("paidAt" in body).toBe(false);
        expect("description" in body).toBe(false);
        expect(body["postedDate"]).toBe("2026-12-18");
    });

    it("un doble envío manda una sola confirmación", async () => {
        const v = await ready();
        v.submit().click();
        v.submit().click();
        await settle(v.fixture);
        expect(v.http.match(CONFIRM())).toHaveLength(1);
    });

    it("insufficient_funds avisa con el disponible, marca el monto y conserva los datos", async () => {
        const v = await ready();
        await v.send();
        const err = failure(409, "insufficient_funds", [
            { field: "amountInCents", message: "Insufficient funds.", availableInCents: 10_000 },
        ]);
        v.http.expectOne(CONFIRM()).flush(err.body, err.init);
        await settle(v.fixture);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        await settle(v.fixture);
        expect(v.formError()).toContain("Saldo insuficiente en «Visa Oro». Disponible: $100.00.");
        expect(v.text()).toContain("El monto es mayor que el saldo disponible.");
        expect(v.control("Monto").value).toBe("599.00");
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("credit_limit_exceeded también marca el monto", async () => {
        const v = await ready();
        await v.send();
        const err = failure(409, "credit_limit_exceeded", [
            { field: "amountInCents", message: "Limit.", availableInCents: 5_000 },
        ]);
        v.http.expectOne(CONFIRM()).flush(err.body, err.init);
        await settle(v.fixture);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        await settle(v.fixture);
        expect(v.formError()).not.toBeNull();
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("conflict recarga la lista, conserva lo escrito y avisa que la ocurrencia ya no se puede confirmar", async () => {
        const v = await ready();
        v.type("Descripción (opcional)", "Enero");
        await v.send();
        const err = failure(409, "conflict");
        v.http.expectOne(CONFIRM()).flush(err.body, err.init);
        await settle(v.fixture);
        await v.respond([occurrence({ date: "2026-12-12", status: "OVERDUE" })]);
        expect(v.formError()).toContain("Esa ocurrencia ya no se puede confirmar. Actualizamos la lista.");
        expect(v.control("Descripción (opcional)").value).toBe("Enero");
    });

    it("404 dice que el pago o la cuenta ya no existen", async () => {
        const v = await ready();
        await v.send();
        const err = failure(404, "not_found");
        v.http.expectOne(CONFIRM()).flush(err.body, err.init);
        await settle(v.fixture);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        await settle(v.fixture);
        expect(v.formError()).toContain("Este pago o su cuenta ya no existen.");
    });

    it("400 sin details marca la fecha de asiento", async () => {
        const v = await ready();
        await v.send();
        const err = failure(400, "invalid_request");
        v.http.expectOne(CONFIRM()).flush(err.body, err.init);
        await settle(v.fixture);
        expect(v.text()).toContain(
            "La fecha de asiento no puede ser anterior a la de pago ni pasar de 30 días después.",
        );
    });

    it("500 consulta la ocurrencia: si quedó confirmada avisa y cierra como si hubiera respondido", async () => {
        const v = await ready();
        await v.send();
        const err = failure(500, "unexpected_error");
        v.http.expectOne(CONFIRM()).flush(err.body, err.init);
        await settle(v.fixture);
        v.http
            .expectOne((r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.get("from") === "2026-12-12")
            .flush(occurrencePage([confirmedOccurrence()]));
        await settle(v.fixture);
        expect(v.toasts()[0]).toContain("Pago de Internet confirmado");
        expect(v.complete).toHaveBeenCalledExactlyOnceWith({ type: "recurring-confirmed", id: INTERNET_ID });
        v.http.expectNone(CONFIRM());
    });

    it("500 con la ocurrencia sin confirmar avisa y deja reintentar", async () => {
        const v = await ready();
        await v.send();
        const err = failure(500, "unexpected_error");
        v.http.expectOne(CONFIRM()).flush(err.body, err.init);
        await settle(v.fixture);
        v.http
            .expectOne((r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.get("from") === "2026-12-12")
            .flush(occurrencePage([occurrence({ date: "2026-12-12", status: "OVERDUE" })]));
        await settle(v.fixture);
        expect(v.formError()).toContain("No pudimos confirmar si se registró; revisa y vuelve a intentar.");
        expect(v.submit().disabled).toBe(false);
        expect(v.complete).not.toHaveBeenCalled();
    });
});
