import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import {
    confirmation,
    confirmedOccurrence,
    DEBITO_ID,
    INTERNET_ID,
    occurrence,
    occurrencePage,
    payment,
    posting,
    agua,
    AGUA_ID,
    VISA_ID,
} from "./recurring-fixtures";
import type { RecurringPayment } from "./recurring-model";
import { ConfirmFormPageComponent } from "./confirm-form-page.component";
import { recurringWriteGuard, unsavedRecurringChangesGuard } from "./recurring.guards";
import { API, failure, found, MX, settle, TODAY_NOW } from "./recurring-testing";

const VISA = creditAccount({ id: VISA_ID, name: "Visa", availableCreditInCents: 1_000_000 });
const NOMINA = account({ id: DEBITO_ID, name: "Nómina", balanceInCents: 100_000 });

interface Options {
    accounts?: Account[];
    role?: GlobalRole;
}

async function open(url: string, item: RecurringPayment = payment(), options: Options = {}) {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                {
                    path: "pagos-recurrentes/:id/confirmar",
                    component: ConfirmFormPageComponent,
                    canActivate: [recurringWriteGuard],
                    canDeactivate: [unsavedRecurringChangesGuard],
                },
                { path: "pagos-recurrentes/:id", children: [] },
                { path: "pagos-recurrentes", children: [] },
                { path: "cortes/:id", children: [] },
                { path: "", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), role: signal(options.role ?? "MEMBER") },
            },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const navigation = harness.navigateByUrl(url);
    await settle(harness.fixture);
    await navigation;
    const { fixture } = harness;
    const el = fixture.nativeElement as HTMLElement;
    const id = item.id;
    const labelOf = (label: string) => {
        const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!found) {
            throw new Error(`Sin campo ${label}`);
        }
        return found;
    };
    const view = {
        harness,
        http,
        el,
        confirm,
        router: TestBed.inject(Router),
        text: () => spacedText(el),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        occurrencesReqs: () =>
            http.match((r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.get("paymentId") === id),
        control: (label: string) => queryInput(el, `#${labelOf(label).htmlFor}`),
        submit: () => queryButton(el, "button[type='submit']"),
        formError: () =>
            el.querySelector("[data-testid='form-error-panel'] zx-alert")?.textContent.replace(/\s+/g, " ").trim() ??
            null,
        type(label: string, value: string) {
            const input = view.control(label);
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        async send() {
            view.submit().click();
            await settle(fixture);
        },
        async load(
            occurrences = [occurrence({ date: "2026-12-12", status: "OVERDUE" })],
            accounts = options.accounts ?? [VISA, NOMINA],
        ) {
            http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${id}` }).flush(item);
            http.expectOne(`${API}/accounts`).flush(accounts);
            for (const req of view.occurrencesReqs()) {
                req.flush(occurrencePage(occurrences));
            }
            await settle(fixture);
        },
    };
    return view;
}

const URL = `/pagos-recurrentes/${INTERNET_ID}/confirmar`;

afterEach(() => {
    document.body.replaceChildren();
});

describe("ConfirmFormPageComponent: formulario", () => {
    it("pide el pago, las cuentas y la ventana de 92 días con paymentId y límite 100", async () => {
        const v = await open(`${URL}?ocurrencia=2026-12-12`);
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
        const v = await open(`${URL}?ocurrencia=2026-06-01`);
        const reqs = v.occurrencesReqs();
        expect(reqs.map((r) => r.request.params.get("from"))).toEqual(["2026-09-13", "2026-06-01"]);
        expect(reqs[1].request.params.get("to")).toBe("2026-06-02");
        v.http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` }).flush(payment());
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        reqs.forEach((r) => {
            r.flush(occurrencePage([]));
        });
    });

    it("con la ocurrencia vencida y la próxima ofrece un selector «Vencido» y «Próximo»", async () => {
        const v = await open(`${URL}?ocurrencia=2026-12-12&origen=pagos`);
        await v.load();
        const select = query(v.el, "zx-select-field select") as HTMLSelectElement;
        expect([...select.options].map((o) => o.textContent.trim())).toEqual([
            "12 dic 2026 · Vencido",
            "12 ene 2027 · Próximo",
        ]);
        expect(select.value).toBe("2026-12-12");
    });

    it("con una sola ocurrencia la muestra como texto y la cuenta como texto no editable", async () => {
        const v = await open(URL);
        await v.load([]);
        expect(query(v.el, "[data-testid='occurrence-line']").textContent.trim()).toBe("Pago del 12 ene 2027");
        const line = spacedText(query(v.el, "[data-testid='account-line']"));
        expect(line).toContain("Visa · Crédito · Crédito disponible: $10,000.00");
        expect(line).toContain("Para cambiarla, edita el pago");
    });

    it("precarga monto, fecha de pago de hoy y asiento con la demora, y el monto del pago como referencia", async () => {
        const v = await open(URL);
        await v.load([]);
        expect(v.control("Monto").value).toBe("599.00");
        expect(v.control("Fecha en que pagaste").value).toBe("2026-12-14");
        expect(v.control("Fecha de asiento").value).toBe("2026-12-18");
        expect(v.text()).toContain("Monto del pago: $599.00");
        expect(v.el.querySelector("[data-testid='amount-note']")).toBeNull();
    });

    it("cambiar la fecha de pago arrastra el asiento hasta que se toca el asiento", async () => {
        const v = await open(URL);
        await v.load([]);
        v.type("Fecha en que pagaste", "2026-12-10");
        await settle(v.harness.fixture);
        expect(v.control("Fecha de asiento").value).toBe("2026-12-14");
        v.type("Fecha de asiento", "2026-12-20");
        await settle(v.harness.fixture);
        v.type("Fecha en que pagaste", "2026-12-11");
        await settle(v.harness.fixture);
        expect(v.control("Fecha de asiento").value).toBe("2026-12-20");
        const same = [...v.el.querySelectorAll("button")].find((b) =>
            b.textContent.includes("Igual que la fecha de pago"),
        );
        same?.click();
        await settle(v.harness.fixture);
        expect(v.control("Fecha de asiento").value).toBe("2026-12-11");
        expect(
            [...v.el.querySelectorAll("button")].some((b) => b.textContent.includes("Igual que la fecha de pago")),
        ).toBe(false);
    });

    it("la vista previa resta del crédito disponible y de la nota si el monto cambia", async () => {
        const v = await open(URL);
        await v.load([]);
        expect(query(v.el, "[data-testid='preview-after']").textContent.trim()).toBe("$9,401.00");
        v.type("Monto", "700.00");
        await settle(v.harness.fixture);
        expect(query(v.el, "[data-testid='preview-after']").textContent.trim()).toBe("$9,300.00");
        expect(query(v.el, "[data-testid='amount-note']").textContent.trim()).toBe("Este monto no cambia el del pago");
    });

    it("débito pierde saldo y puede quedar negativo sin bloquear el envío", async () => {
        const v = await open(`/pagos-recurrentes/${AGUA_ID}/confirmar`, agua());
        await v.load([]);
        expect(v.text()).toContain("Saldo de Nómina después:");
        v.type("Monto", "5000.00");
        await settle(v.harness.fixture);
        expect(query(v.el, "[data-testid='preview-after']").textContent.trim()).toBe("-$4,000.00");
        expect(v.submit().disabled).toBe(false);
    });

    it("validación local: monto inválido y asiento fuera de rango no envían nada", async () => {
        const v = await open(URL);
        await v.load([]);
        v.type("Monto", "0");
        v.type("Fecha de asiento", "2026-12-01");
        await v.send();
        v.http.expectNone(`${API}/pagos-recurrentes/${INTERNET_ID}/confirmaciones`);
        expect(v.text()).toContain("Escribe un monto mayor que cero, por ejemplo 599.00.");
        expect(v.text()).toContain("La fecha de asiento no puede ser anterior a la de pago");
        expect(document.activeElement).toBe(v.control("Monto"));
    });

    it("una fecha de la URL que ya no se puede confirmar elige la primera y lo avisa", async () => {
        const v = await open(`${URL}?ocurrencia=2026-10-01`);
        await v.load([occurrence({ date: "2026-12-12", status: "OVERDUE" })]);
        expect(v.text()).toContain("Esa fecha ya no se puede confirmar");
        expect((query(v.el, "zx-select-field select") as HTMLSelectElement).value).toBe("2026-12-12");
    });

    it("un id inválido o un 404 muestran «No encontramos este pago»", async () => {
        const bad = await open("/pagos-recurrentes/abc/confirmar");
        expect(bad.text()).toContain("No encontramos este pago");
        bad.http.expectNone(`${API}/pagos-recurrentes/abc`);
    });

    it("un error de carga da el estado de error con reintento", async () => {
        const v = await open(URL);
        const err = failure(500, "unexpected_error");
        v.http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` }).flush(err.body, err.init);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        v.occurrencesReqs().forEach((r) => {
            r.flush(occurrencePage([]));
        });
        await settle(v.harness.fixture);
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
    });

    it("un lector que abre la confirmación vuelve a la lista", async () => {
        await open(URL, payment(), { role: "READER" });
        expect(TestBed.inject(Router).url).toBe("/pagos-recurrentes");
    });
});

describe("ConfirmFormPageComponent: envío", () => {
    const CONFIRM = `${API}/pagos-recurrentes/${INTERNET_ID}/confirmaciones`;

    async function ready(url = `${URL}?ocurrencia=2026-12-12&origen=pagos`) {
        const v = await open(url);
        await v.load();
        return v;
    }

    it("201 manda el cuerpo, avisa, muestra el resultado y refresca las cuentas", async () => {
        const v = await ready();
        v.type("Fecha en que pagaste", "2026-12-12");
        await settle(v.harness.fixture);
        v.type("Fecha de asiento", "2026-12-16");
        await v.send();
        const req = v.http.expectOne(CONFIRM);
        expect(req.request.body).toEqual({
            occurrenceDate: "2026-12-12",
            amountInCents: 59_900,
            paidAt: "2026-12-12T12:00:00-06:00",
            postedDate: "2026-12-16",
        });
        req.flush(confirmation());
        await settle(v.harness.fixture);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        await settle(v.harness.fixture);
        expect(v.toasts()).toEqual(["Pago confirmado: Internet, $599.00"]);
        const result = query(v.el, "[data-testid='confirm-result']");
        expect(spacedText(result)).toContain("Pago confirmado");
        expect(query(result, "[data-testid='cycle-block']").textContent).toContain("15 ene 2027");
        expect(query(result, "[data-testid='shift-notice']").textContent).toContain("15 dic 2026");
        expect(v.el.querySelector("form")).toBeNull();
    });

    it("pago hoy no envía paidAt", async () => {
        const v = await ready();
        await v.send();
        const body = v.http.expectOne(CONFIRM).request.body as Record<string, unknown>;
        expect("paidAt" in body).toBe(false);
        expect(body["postedDate"]).toBe("2026-12-18");
    });

    it("un doble clic envía una sola confirmación", async () => {
        const v = await ready();
        v.submit().click();
        v.submit().click();
        await settle(v.harness.fixture);
        expect(v.http.match(CONFIRM)).toHaveLength(1);
    });

    it("insufficient_funds avisa con el disponible, marca el monto y conserva los datos", async () => {
        const v = await ready();
        await v.send();
        const err = failure(409, "insufficient_funds", [
            { field: "amountInCents", message: "Insufficient funds.", availableInCents: 10_000 },
        ]);
        v.http.expectOne(CONFIRM).flush(err.body, err.init);
        await settle(v.harness.fixture);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        await settle(v.harness.fixture);
        expect(v.formError()).toContain("Saldo insuficiente en «Visa». Disponible: $100.00.");
        expect(v.text()).toContain("El monto es mayor que el saldo disponible.");
        expect(v.control("Monto").value).toBe("599.00");
    });

    it("conflict recarga la lista, conserva lo escrito y avisa", async () => {
        const v = await ready();
        v.type("Descripción (opcional)", "Enero");
        await v.send();
        const err = failure(409, "conflict");
        v.http.expectOne(CONFIRM).flush(err.body, err.init);
        await settle(v.harness.fixture);
        v.http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` }).flush(payment());
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        v.occurrencesReqs().forEach((r) => {
            r.flush(occurrencePage([occurrence({ date: "2026-12-12", status: "OVERDUE" })]));
        });
        await settle(v.harness.fixture);
        expect(v.formError()).toContain("Esa ocurrencia ya no se puede confirmar. Actualizamos la lista.");
        expect(v.control("Descripción (opcional)").value).toBe("Enero");
    });

    it("404 dice que el pago o la cuenta ya no existen y ofrece volver", async () => {
        const v = await ready();
        await v.send();
        const err = failure(404, "not_found");
        v.http.expectOne(CONFIRM).flush(err.body, err.init);
        await settle(v.harness.fixture);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        await settle(v.harness.fixture);
        expect(v.formError()).toContain("Este pago o su cuenta ya no existen.");
        expect(v.formError()).toContain("Volver a pagos recurrentes");
    });

    it("400 sin details marca la fecha de asiento", async () => {
        const v = await ready();
        await v.send();
        const err = failure(400, "invalid_request");
        v.http.expectOne(CONFIRM).flush(err.body, err.init);
        await settle(v.harness.fixture);
        expect(v.text()).toContain(
            "La fecha de asiento no puede ser anterior a la de pago ni pasar de 30 días después.",
        );
    });

    it("500 consulta la ocurrencia: si quedó confirmada muestra el resultado «Tu pago sí se confirmó»", async () => {
        const v = await ready();
        await v.send();
        const err = failure(500, "unexpected_error");
        v.http.expectOne(CONFIRM).flush(err.body, err.init);
        await settle(v.harness.fixture);
        v.http
            .expectOne((r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.get("from") === "2026-12-12")
            .flush(occurrencePage([confirmedOccurrence()]));
        await settle(v.harness.fixture);
        v.http.match(`${API}/accounts`).forEach((r) => {
            r.flush([VISA]);
        });
        await settle(v.harness.fixture);
        expect(v.text()).toContain("Tu pago sí se confirmó");
        v.http.expectNone(CONFIRM);
    });

    it("500 con la ocurrencia sin confirmar avisa y deja reintentar", async () => {
        const v = await ready();
        await v.send();
        const err = failure(500, "unexpected_error");
        v.http.expectOne(CONFIRM).flush(err.body, err.init);
        await settle(v.harness.fixture);
        v.http
            .expectOne((r) => r.url === `${API}/pagos-recurrentes/ocurrencias` && r.params.get("from") === "2026-12-12")
            .flush(occurrencePage([occurrence({ date: "2026-12-12", status: "OVERDUE" })]));
        await settle(v.harness.fixture);
        expect(v.formError()).toContain("No pudimos confirmar si se registró; revisa y vuelve a intentar.");
        expect(v.submit().disabled).toBe(false);
    });

    it("«Cancelar» vuelve al origen: pagos, detalle, inicio y calendario", async () => {
        const hrefs: [string, string][] = [
            ["pagos", "/pagos-recurrentes"],
            ["detalle", `/pagos-recurrentes/${INTERNET_ID}`],
            ["inicio", "/"],
            ["calendario", "/pagos-recurrentes?vista=calendario&mes=2026-12"],
        ];
        for (const [origin, href] of hrefs) {
            TestBed.resetTestingModule();
            document.body.replaceChildren();
            const v = await ready(`${URL}?ocurrencia=2026-12-12&origen=${origin}`);
            expect(query(v.el, "form a").getAttribute("href")).toBe(href);
        }
    });
});

describe("ConfirmFormPageComponent: resultado", () => {
    it("el resultado muestra «Ver ciclo» a la tarjeta con el corte, «Ver el pago» y «Volver» al origen", async () => {
        const v = await open(`${URL}?ocurrencia=2026-12-12&origen=detalle`);
        await v.load();
        await v.send();
        v.http.expectOne(`${API}/pagos-recurrentes/${INTERNET_ID}/confirmaciones`).flush(
            confirmation({
                posting: posting({ statement: { ...found(posting().statement), shiftedToNextCycle: false } }),
            }),
        );
        await settle(v.harness.fixture);
        v.http.expectOne(`${API}/accounts`).flush([VISA]);
        await settle(v.harness.fixture);
        const links = [...v.el.querySelectorAll("[data-testid='confirm-result'] a")].map((a) => [
            spacedText(a),
            a.getAttribute("href"),
        ]);
        expect(links).toContainEqual(["Ver ciclo", `/cuentas/${VISA_ID}?corte=2027-01-15`]);
        expect(links).toContainEqual(["Ver el pago", `/pagos-recurrentes/${INTERNET_ID}`]);
        expect(links).toContainEqual(["Volver", `/pagos-recurrentes/${INTERNET_ID}`]);
        expect(v.el.querySelector("[data-testid='shift-notice']")).toBeNull();
    });
});
