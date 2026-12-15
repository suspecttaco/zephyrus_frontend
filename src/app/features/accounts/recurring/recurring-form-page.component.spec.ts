import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { INTERNET_ID, payment, seguro, VISA_ID } from "./recurring-fixtures";
import { RecurringFormPageComponent } from "./recurring-form-page.component";
import { recurringWriteGuard, unsavedRecurringChangesGuard } from "./recurring.guards";
import { API, failure, found, MX, settle, TODAY_NOW } from "./recurring-testing";

const VISA = creditAccount({ id: VISA_ID, name: "Visa" });
const NOMINA = account({ id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c22", name: "Nómina" });

async function open(
    url = "/pagos-recurrentes/nuevo",
    accounts: Account[] | "error" | "skip" = [NOMINA, VISA],
    edit?: object,
) {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                {
                    path: "pagos-recurrentes/nuevo",
                    component: RecurringFormPageComponent,
                    data: { mode: "create" },
                    canActivate: [recurringWriteGuard],
                    canDeactivate: [unsavedRecurringChangesGuard],
                },
                {
                    path: "pagos-recurrentes/:id/editar",
                    component: RecurringFormPageComponent,
                    data: { mode: "edit" },
                    canDeactivate: [unsavedRecurringChangesGuard],
                },
                { path: "pagos-recurrentes/:id", children: [] },
                { path: "pagos-recurrentes", children: [] },
                { path: "cuentas/nueva", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal("MEMBER") } },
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
    if (accounts === "skip") {
        await settle(harness.fixture);
    } else if (accounts === "error") {
        const err = failure(500, "unexpected_error");
        http.expectOne(`${API}/accounts`).flush(err.body, err.init);
    } else {
        http.expectOne(`${API}/accounts`).flush(accounts);
    }
    if (edit !== undefined) {
        http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${INTERNET_ID}` }).flush(edit);
    }
    await settle(harness.fixture);
    const { fixture } = harness;
    const el = fixture.nativeElement as HTMLElement;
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
        confirm,
        el,
        router: TestBed.inject(Router),
        text: () => spacedText(el),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        control: (label: string) => queryInput(el, `#${labelOf(label).htmlFor}`),
        select: (label: string) => query(el, `#${labelOf(label).htmlFor}`) as unknown as HTMLSelectElement,
        submit: () => queryButton(el, "button[type='submit']"),
        radio: (name: string) =>
            found(
                [...el.querySelectorAll<HTMLButtonElement>("zx-segmented-control [role='radio']")].find(
                    (r) => r.textContent.trim() === name,
                ),
            ),
        note: (testid: string) => el.querySelector(`[data-testid='${testid}']`)?.textContent.trim() ?? "",
        formError: () =>
            el.querySelector("[data-testid='form-error-panel'] zx-alert")?.textContent.replace(/\s+/g, " ").trim() ??
            null,
        type(label: string, value: string) {
            const input = view.control(label);
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        choose(label: string, value: string) {
            const select = view.select(label);
            select.value = value;
            select.dispatchEvent(new Event("change"));
            fixture.detectChanges();
        },
        async send() {
            view.submit().click();
            await settle(fixture);
        },
        fill() {
            view.type("Nombre", "Internet");
            view.type("Monto", "599.00");
            view.type("Día de pago", "12");
            (el.querySelectorAll("zx-account-picker [role='radio']")[1] as HTMLButtonElement).click();
            fixture.detectChanges();
        },
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("RecurringFormPageComponent: alta", () => {
    it("muestra los campos con frecuencia mensual, día de hoy, demora 0 y fecha de inicio de hoy", async () => {
        const v = await open();
        expect(query(v.el, "h1").textContent.trim()).toBe("Nuevo pago recurrente");
        expect(v.radio("Mensual").getAttribute("aria-checked")).toBe("true");
        expect(v.control("Día de pago").value).toBe("14");
        expect(v.control("Días que tarda el banco en asentarlo").value).toBe("0");
        expect(v.control("Fecha de inicio").value).toBe("2026-12-14");
        expect(v.submit().textContent.trim()).toBe("Crear pago recurrente");
        expect(query(v.el, "a[href='/pagos-recurrentes']").textContent.trim()).toBe("Cancelar");
        expect(v.el.querySelector("zx-alert")).toBeNull();
    });

    it("la frecuencia cambia el control del día y los límites del stepper", async () => {
        const v = await open();
        v.radio("Semanal").click();
        await settle(v.harness.fixture);
        expect(v.select("Día de la semana").options).toHaveLength(7);
        expect([...v.el.querySelectorAll("label")].some((l) => l.textContent.trim() === "Día de pago")).toBe(false);
        v.radio("Anual").click();
        await settle(v.harness.fixture);
        expect(v.select("Mes").options).toHaveLength(12);
        v.choose("Mes", "2");
        await settle(v.harness.fixture);
        expect(v.control("Día de pago").getAttribute("aria-valuemax")).toBe("29");
        v.choose("Mes", "4");
        await settle(v.harness.fixture);
        expect(v.control("Día de pago").getAttribute("aria-valuemax")).toBe("30");
    });

    it("el día 29 o más en mensual avisa del último día, y el 29 de febrero avisa del 28", async () => {
        const v = await open();
        v.type("Día de pago", "31");
        await settle(v.harness.fixture);
        expect(v.note("day-note")).toBe("En los meses más cortos se paga el último día");
        v.type("Día de pago", "10");
        await settle(v.harness.fixture);
        expect(v.note("day-note")).toBe("");
        v.radio("Anual").click();
        await settle(v.harness.fixture);
        v.choose("Mes", "2");
        v.type("Día de pago", "29");
        await settle(v.harness.fixture);
        expect(v.note("day-note")).toBe("En años no bisiestos cae el 28");
    });

    it("una fecha de inicio pasada avisa que aparecerán vencidos", async () => {
        const v = await open();
        v.type("Fecha de inicio", "2026-11-01");
        await settle(v.harness.fixture);
        expect(v.note("start-note")).toBe("Con una fecha pasada aparecerán como vencidos los pagos desde esa fecha");
    });

    it("el envío vacío no manda nada, marca los campos y enfoca el primero inválido", async () => {
        const v = await open();
        await v.send();
        v.http.expectNone(`${API}/pagos-recurrentes`);
        expect(v.text()).toContain("Escribe el nombre del pago.");
        expect(v.text()).toContain("Escribe un monto mayor que cero, por ejemplo 599.00.");
        expect(v.text()).toContain("Elige la cuenta de cargo.");
        expect(document.activeElement).toBe(v.control("Nombre"));
    });

    it("un envío válido hace POST con el cuerpo en centavos, avisa y navega al detalle", async () => {
        const v = await open();
        v.fill();
        v.choose("Categoría", "UTILITIES");
        v.type("Días que tarda el banco en asentarlo", "4");
        await v.send();
        const req = v.http.expectOne({ method: "POST", url: `${API}/pagos-recurrentes` });
        expect(req.request.body).toEqual({
            name: "Internet",
            amountInCents: 59_900,
            frequency: "MONTHLY",
            payDay: 12,
            accountId: VISA_ID,
            category: "UTILITIES",
            processingDays: 4,
            startDate: "2026-12-14",
        });
        req.flush(payment());
        await settle(v.harness.fixture);
        expect(v.toasts()).toEqual(["Pago recurrente creado"]);
        expect(v.router.url).toBe(`/pagos-recurrentes/${INTERNET_ID}`);
    });

    it("el alta semanal envía payDay de 1 a 7 y sin payMonth", async () => {
        const v = await open();
        v.fill();
        v.radio("Semanal").click();
        await settle(v.harness.fixture);
        v.choose("Día de la semana", "7");
        await v.send();
        const req = v.http.expectOne({ method: "POST", url: `${API}/pagos-recurrentes` });
        expect(req.request.body).toEqual({
            name: "Internet",
            amountInCents: 59_900,
            frequency: "WEEKLY",
            payDay: 7,
            accountId: VISA_ID,
            category: null,
            processingDays: 0,
            startDate: "2026-12-14",
        });
        req.flush(payment());
    });

    it("el alta anual envía payMonth y el día del mes", async () => {
        const v = await open();
        v.fill();
        v.radio("Anual").click();
        await settle(v.harness.fixture);
        v.choose("Mes", "2");
        v.type("Día de pago", "29");
        await v.send();
        const req = v.http.expectOne({ method: "POST", url: `${API}/pagos-recurrentes` });
        expect(req.request.body).toEqual({
            name: "Internet",
            amountInCents: 59_900,
            frequency: "YEARLY",
            payDay: 29,
            payMonth: 2,
            accountId: VISA_ID,
            category: null,
            processingDays: 0,
            startDate: "2026-12-14",
        });
        req.flush(payment());
    });

    it("un 400 por payDay en un pago mensual se muestra en el día de pago", async () => {
        const v = await open();
        v.fill();
        await v.send();
        const err = failure(400, "invalid_request", [{ field: "payDay", message: "Must be at most 31." }]);
        v.http.expectOne(`${API}/pagos-recurrentes`).flush(err.body, err.init);
        await settle(v.harness.fixture);
        const field = found(v.control("Día de pago").closest("zx-numeric-stepper"));
        expect(spacedText(field)).toContain("Elige un día del 1 al 31.");
        expect(v.formError()).toBeNull();
    });

    it("un 400 por payDay en un pago semanal se muestra en el día de la semana", async () => {
        const v = await open();
        v.fill();
        v.radio("Semanal").click();
        await settle(v.harness.fixture);
        await v.send();
        const err = failure(400, "invalid_request", [{ field: "payDay", message: "Must be at most 7." }]);
        v.http.expectOne(`${API}/pagos-recurrentes`).flush(err.body, err.init);
        await settle(v.harness.fixture);
        const field = found(v.select("Día de la semana").closest("zx-select-field"));
        expect(spacedText(field)).toContain("Elige un día del 1 al 31.");
    });

    it("un 400 por payMonth se muestra en el mes", async () => {
        const v = await open();
        v.fill();
        v.radio("Anual").click();
        await settle(v.harness.fixture);
        await v.send();
        const err = failure(400, "invalid_request", [{ field: "payMonth", message: "Must be at most 12." }]);
        v.http.expectOne(`${API}/pagos-recurrentes`).flush(err.body, err.init);
        await settle(v.harness.fixture);
        const field = found(v.select("Mes").closest("zx-select-field"));
        expect(spacedText(field)).toContain("Elige un mes.");
    });

    it("un doble clic en crear envía un solo POST", async () => {
        const v = await open();
        v.fill();
        v.submit().click();
        v.submit().click();
        await settle(v.harness.fixture);
        expect(v.http.match(`${API}/pagos-recurrentes`)).toHaveLength(1);
    });

    it("409 conflict al crear explica el tope de 100 y no pierde lo escrito", async () => {
        const v = await open();
        v.fill();
        await v.send();
        const err = failure(409, "conflict");
        v.http.expectOne(`${API}/pagos-recurrentes`).flush(err.body, err.init);
        await settle(v.harness.fixture);
        expect(v.formError()).toContain(
            "Llegaste al máximo de 100 pagos recurrentes. Da de baja alguno para crear otro.",
        );
        expect(v.control("Nombre").value).toBe("Internet");
    });

    it("400 con details por campo se muestra en su campo", async () => {
        const v = await open();
        v.fill();
        await v.send();
        const err = failure(400, "invalid_request", [{ field: "name", message: "Must be at least 1 characters." }]);
        v.http.expectOne(`${API}/pagos-recurrentes`).flush(err.body, err.init);
        await settle(v.harness.fixture);
        expect(v.text()).toContain("Escribe el nombre del pago.");
    });

    it("404 por cuenta borrada muestra el aviso con la salida a la lista", async () => {
        const v = await open();
        v.fill();
        await v.send();
        const err = failure(404, "not_found");
        v.http.expectOne(`${API}/pagos-recurrentes`).flush(err.body, err.init);
        await settle(v.harness.fixture);
        v.http.expectOne(`${API}/accounts`).flush([NOMINA]);
        await settle(v.harness.fixture);
        expect(v.formError()).toContain("Esa cuenta o este pago ya no está disponible.");
        expect(v.formError()).toContain("Volver a pagos recurrentes");
    });

    it("500 muestra el mensaje central y deja reintentar", async () => {
        const v = await open();
        v.fill();
        await v.send();
        const err = failure(500, "unexpected_error");
        v.http.expectOne(`${API}/pagos-recurrentes`).flush(err.body, err.init);
        await settle(v.harness.fixture);
        expect(v.formError()).not.toBeNull();
        expect(v.submit().disabled).toBe(false);
    });

    it("una sola cuenta queda preseleccionada y sin cuentas se ofrece crear una", async () => {
        const one = await open("/pagos-recurrentes/nuevo", [VISA]);
        expect(one.el.querySelector("zx-account-picker [aria-checked='true']")?.textContent).toContain("Visa");
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const none = await open("/pagos-recurrentes/nuevo", []);
        expect(none.text()).toContain("Necesitas una cuenta para crear un pago");
        expect(query(none.el, "a[href='/cuentas/nueva']").textContent.trim()).toBe("Crear cuenta");
    });

    it("si fallan las cuentas muestra el estado de error con reintento", async () => {
        const v = await open("/pagos-recurrentes/nuevo", "error");
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
    });

    it("con cambios sin guardar, salir pregunta antes y sin cambios no", async () => {
        const v = await open();
        await v.harness.navigateByUrl("/pagos-recurrentes");
        expect(v.confirm).not.toHaveBeenCalled();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        const dirty = await open();
        dirty.type("Nombre", "Algo");
        await dirty.harness.navigateByUrl("/pagos-recurrentes");
        expect(dirty.confirm).toHaveBeenCalledTimes(1);
    });
});

describe("RecurringFormPageComponent: edición", () => {
    const url = `/pagos-recurrentes/${INTERNET_ID}/editar`;

    it("precarga los datos, avisa que no cambia lo confirmado y cancelar vuelve al detalle", async () => {
        const v = await open(url, [NOMINA, VISA], payment());
        expect(query(v.el, "h1").textContent.trim()).toBe("Editar pago recurrente");
        expect(v.control("Nombre").value).toBe("Internet");
        expect(v.control("Monto").value).toBe("599.00");
        expect(v.control("Día de pago").value).toBe("12");
        expect(v.control("Días que tarda el banco en asentarlo").value).toBe("4");
        expect(v.text()).toContain("lo ya confirmado no cambia");
        expect(v.submit().textContent.trim()).toBe("Guardar cambios");
        expect(query(v.el, `a[href='/pagos-recurrentes/${INTERNET_ID}']`).textContent.trim()).toBe("Cancelar");
    });

    it("guardar hace PUT con el cuerpo completo y navega al detalle", async () => {
        const v = await open(url, [NOMINA, VISA], payment());
        v.type("Nombre", "Internet fibra");
        await v.send();
        const req = v.http.expectOne({ method: "PUT", url: `${API}/pagos-recurrentes/${INTERNET_ID}` });
        expect(req.request.body).toMatchObject({
            name: "Internet fibra",
            amountInCents: 59_900,
            frequency: "MONTHLY",
            payDay: 12,
            accountId: VISA_ID,
            processingDays: 4,
        });
        req.flush(payment({ name: "Internet fibra" }));
        await settle(v.harness.fixture);
        expect(v.toasts()).toEqual(["Cambios guardados"]);
        expect(v.router.url).toBe(`/pagos-recurrentes/${INTERNET_ID}`);
    });

    it("un pago anual del 29 de febrero se precarga con mes 2 y día 29", async () => {
        const v = await open(url, [VISA], seguro({ id: INTERNET_ID }));
        expect(v.radio("Anual").getAttribute("aria-checked")).toBe("true");
        expect(v.select("Mes").value).toBe("2");
        expect(v.control("Día de pago").value).toBe("29");
    });

    it("un id inválido muestran «No encontramos este pago»", async () => {
        const bad = await open("/pagos-recurrentes/abc/editar", "skip");
        expect(bad.text()).toContain("No encontramos este pago");
    });
});
