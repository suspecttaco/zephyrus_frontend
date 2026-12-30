import { realCategories } from "@app/testing/categories-stub";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { silenceCategories } from "@app/testing/categories-stub";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ModalSession, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { INTERNET_ID, payment, seguro, VISA_ID } from "./recurring-fixtures";
import { RecurringFormDialogComponent } from "./recurring-form-dialog.component";
import { API, failure, found, MX, TODAY_NOW } from "./recurring-testing";

const VISA = creditAccount({ id: VISA_ID, name: "Visa", availableCreditInCents: 3_300_000 });
const NOMINA = account({ id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c22", name: "Nómina", balanceInCents: 2_055_000 });

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

interface Options {
    id?: string;
    mobile?: boolean;
    accounts?: Account[] | "error" | "skip";
    found?: object | "missing";
}

async function open({ id, mobile = false, accounts = [NOMINA, VISA], found: edit }: Options = {}) {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap(id === undefined ? {} : { id }), "2xl", "t", "d", {
        requestClose,
        complete,
    });
    session.mobile.set(mobile);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            {
                provide: AuthService,
                useValue: { status: signal("authenticated"), user: () => null, role: signal("MEMBER") },
            },
            { provide: DIALOG_DATA, useValue: { session } },
            { provide: NOW, useValue: () => TODAY_NOW },
            { provide: TIME_ZONE, useValue: MX },
        ],
    });
    const fixture = TestBed.createComponent(RecurringFormDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    if (edit !== undefined) {
        const request = http.expectOne({ method: "GET", url: `${API}/pagos-recurrentes/${id ?? ""}` });
        if (edit === "missing") {
            const err = failure(404, "not_found");
            request.flush(err.body, err.init);
        } else {
            request.flush(edit);
        }
    }
    if (accounts === "error") {
        const err = failure(500, "unexpected_error");
        http.expectOne(`${API}/cuentas`).flush(err.body, err.init);
    } else if (accounts !== "skip") {
        http.expectOne(`${API}/cuentas`).flush(accounts);
    }
    await settle(fixture);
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
        text: () => spacedText(el),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        control: (label: string) => queryInput(el, `#${labelOf(label).htmlFor}`),
        select: (label: string) => query(el, `#${labelOf(label).htmlFor}`) as unknown as HTMLSelectElement,
        has: (label: string) => [...el.querySelectorAll("label")].some((l) => l.textContent.trim() === label),
        submit: () => queryButton(el, "button[type='submit']"),
        tiles: () => [...el.querySelectorAll<HTMLButtonElement>("zx-account-choice-group [role='radio']")],
        radio: (name: string) =>
            found(
                [...el.querySelectorAll<HTMLButtonElement>("zx-segmented-control [role='radio']")].find(
                    (r) => r.textContent.trim() === name,
                ),
            ),
        stepperButton: (label: string) => queryButton(el, `button[aria-label='${label}']`),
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
        choose(label: string, value: string) {
            const select = view.select(label);
            select.value = value;
            select.dispatchEvent(new Event("change"));
            fixture.detectChanges();
        },
        async pick(name: string) {
            view.tiles()
                .find((tile) => tile.textContent.includes(name))
                ?.click();
            await settle(fixture);
        },
        async send() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        async fill() {
            view.type("Nombre", "Internet");
            view.type("Monto", "599.00");
            await view.pick("Visa");
        },
        async fail(status: number, code: string, details?: unknown[]) {
            const err = failure(status, code, details);
            http.expectOne({ method: edit === undefined ? "POST" : "PUT" }).flush(err.body, err.init);
            await settle(fixture);
        },
    };
    return view;
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("RecurringFormDialogComponent: nuevo pago recurrente", () => {
    it("muestra el título y el subtítulo del diseño en el marco del modal", async () => {
        const v = await open();
        expect(query(v.el, "h2").textContent.trim()).toBe("Nuevo pago recurrente");
        expect(query(v.el, "#d").textContent.trim()).toBe("Define cada cuánto se paga y a qué cuenta se carga.");
        expect(v.el.querySelector("[data-testid='edit-note']")).toBeNull();
    });

    it("los campos van en el orden del diseño con sus textos, marcadores y ayudas", async () => {
        const v = await open();
        const order = [
            "Nombre",
            "Monto",
            "Frecuencia",
            "Día de pago",
            "Cuenta de cargo",
            "Categoría",
            "Fecha de inicio",
            "Días que tarda el banco en asentarlo",
        ].map((label) => v.text().indexOf(label));
        expect(order.every((position) => position >= 0)).toBe(true);
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect(v.control("Nombre").getAttribute("placeholder")).toBe("Ej. Internet o Renta");
        expect(v.control("Monto").getAttribute("placeholder")).toBe("0.00");
        expect(v.text()).toContain("Por ejemplo, Internet o Renta.");
        expect(v.text()).toContain(
            "0 si se asienta el mismo día. El ciclo de una tarjeta se cuenta por la fecha de asiento.",
        );
        expect([...v.select("Categoría").options].map((option) => option.textContent.trim())[0]).toBe("Sin categoría");
        expect(v.control("Fecha de inicio").value).toBe("2026-12-14");
    });

    it("arranca mensual, con el día de hoy y demora 0; el pie lleva «Cancelar» y «Crear pago recurrente» en píldoras de 44 px", async () => {
        const v = await open();
        expect(v.radio("Mensual").getAttribute("aria-checked")).toBe("true");
        expect(v.control("Día de pago").value).toBe("14");
        expect(v.control("Días que tarda el banco en asentarlo").value).toBe("0");
        const [cancel, submit] = [...query(v.el, "footer").querySelectorAll("button")];
        expect(cancel.textContent.trim()).toBe("Cancelar");
        expect(submit.textContent.trim()).toBe("Crear pago recurrente");
        for (const button of [cancel, submit]) {
            expect(button.classList.contains("min-h-11")).toBe(true);
            expect(button.classList.contains("rounded-full!")).toBe(true);
        }
        cancel.click();
        expect(v.requestClose).toHaveBeenCalledOnce();
    });

    it("el segmentado de frecuencia ofrece Semanal, Mensual y Anual", async () => {
        const v = await open();
        const group = query(v.el, "zx-segmented-control [role='radiogroup']");
        expect(group.getAttribute("aria-label")).toBe("Frecuencia");
        expect([...group.querySelectorAll("button")].map((b) => b.textContent.trim())).toEqual([
            "Semanal",
            "Mensual",
            "Anual",
        ]);
    });

    it("los steppers pintan «−» y «+» con los nombres accesibles del diseño y mueven su valor", async () => {
        const v = await open();
        const minus = v.stepperButton("Disminuir día de pago");
        const plus = v.stepperButton("Aumentar día de pago");
        expect([minus.textContent.trim(), plus.textContent.trim()]).toEqual(["−", "+"]);
        plus.click();
        v.fixture.detectChanges();
        expect(v.control("Día de pago").value).toBe("15");
        minus.click();
        minus.click();
        v.fixture.detectChanges();
        expect(v.control("Día de pago").value).toBe("13");
        v.stepperButton("Aumentar días de asiento").click();
        v.fixture.detectChanges();
        expect(v.control("Días que tarda el banco en asentarlo").value).toBe("1");
        v.stepperButton("Disminuir días de asiento").click();
        v.stepperButton("Disminuir días de asiento").click();
        v.fixture.detectChanges();
        expect(v.control("Días que tarda el banco en asentarlo").value).toBe("0");
    });

    it("la cuenta de cargo son tarjetas con tipo e importe, ordenadas por nombre, y la acción espera su elección", async () => {
        const v = await open();
        expect(v.tiles().map((tile) => spacedText(tile))).toEqual([
            "Nómina Débito · Saldo $20,550.00",
            "Visa Crédito · Disponible $33,000.00",
        ]);
        expect(v.el.querySelector("zx-account-choice-group [role='radiogroup']")?.classList).toContain(
            "sm:grid-cols-3",
        );
        expect(v.tiles().every((tile) => tile.getAttribute("aria-checked") === "false")).toBe(true);
    });

    it("semanal cambia el día por «Día de la semana» y anual añade «Mes» con el tope de días del mes", async () => {
        const v = await open();
        v.radio("Semanal").click();
        await settle(v.fixture);
        expect(v.select("Día de la semana").options).toHaveLength(7);
        expect(v.has("Día de pago")).toBe(false);
        v.radio("Anual").click();
        await settle(v.fixture);
        expect(v.select("Mes").options).toHaveLength(12);
        expect(v.has("Día de la semana")).toBe(false);
        v.choose("Mes", "2");
        await settle(v.fixture);
        expect(v.control("Día de pago").getAttribute("aria-valuemax")).toBe("29");
        v.choose("Mes", "4");
        await settle(v.fixture);
        expect(v.control("Día de pago").getAttribute("aria-valuemax")).toBe("30");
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

    it("un envío válido hace POST con el cuerpo en centavos, avisa y cierra con `recurring-saved`", async () => {
        const v = await open();
        await v.fill();
        v.choose("Categoría", "UTILITIES");
        v.stepperButton("Aumentar días de asiento").click();
        v.fixture.detectChanges();
        await v.send();
        const req = v.http.expectOne({ method: "POST", url: `${API}/pagos-recurrentes` });
        expect(req.request.body).toEqual({
            name: "Internet",
            amountInCents: 59_900,
            frequency: "MONTHLY",
            payDay: 14,
            accountId: VISA_ID,
            category: "UTILITIES",
            processingDays: 1,
            startDate: "2026-12-14",
        });
        req.flush(payment());
        await settle(v.fixture);
        expect(v.toasts()).toEqual(["Pago recurrente creado"]);
        expect(v.complete).toHaveBeenCalledExactlyOnceWith({ type: "recurring-saved", id: INTERNET_ID });
    });

    it("el alta semanal envía payDay de 1 a 7 y el anual envía payMonth", async () => {
        const v = await open();
        await v.fill();
        v.radio("Semanal").click();
        await settle(v.fixture);
        v.choose("Día de la semana", "7");
        await v.send();
        const weekly = v.http.expectOne({ method: "POST", url: `${API}/pagos-recurrentes` });
        expect(weekly.request.body).toMatchObject({ frequency: "WEEKLY", payDay: 7 });
        expect(weekly.request.body).not.toHaveProperty("payMonth");
        weekly.flush(payment());
        await settle(v.fixture);
        v.radio("Anual").click();
        await settle(v.fixture);
        v.choose("Mes", "2");
        await v.send();
        const yearly = v.http.expectOne({ method: "POST", url: `${API}/pagos-recurrentes` });
        expect(yearly.request.body).toMatchObject({ frequency: "YEARLY", payMonth: 2 });
    });

    it("un doble envío manda un solo POST", async () => {
        const v = await open();
        await v.fill();
        v.submit().click();
        v.submit().click();
        await settle(v.fixture);
        expect(v.http.match(`${API}/pagos-recurrentes`)).toHaveLength(1);
    });

    it("el 409 limit_reached al crear explica el tope y no pierde lo escrito", async () => {
        const v = await open();
        await v.fill();
        await v.send();
        await v.fail(409, "limit_reached", [
            { field: "limit", message: "m", reason: "limit_reached", resource: "recurring_payments", limit: 100 },
        ]);
        expect(v.formError()).toContain(
            "Llegaste al máximo de 100 pagos recurrentes. Da de baja alguno para crear otro.",
        );
        expect(v.control("Nombre").value).toBe("Internet");
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("400 con details por campo se muestra en su campo y uno de payDay en el día de pago", async () => {
        const v = await open();
        await v.fill();
        await v.send();
        await v.fail(400, "invalid_request", [{ field: "payDay", message: "Must be at most 31." }]);
        const field = found(v.control("Día de pago").closest("zx-numeric-stepper"));
        expect(spacedText(field)).toContain("Elige un día del 1 al 31.");
        expect(v.formError()).toBeNull();
    });

    it("404 por cuenta borrada avisa y vuelve a pedir las cuentas", async () => {
        const v = await open();
        await v.fill();
        await v.send();
        await v.fail(404, "not_found");
        v.http.expectOne(`${API}/cuentas`).flush([NOMINA]);
        await settle(v.fixture);
        expect(v.formError()).toContain("Esa cuenta o este pago ya no está disponible.");
        expect(v.tiles()).toHaveLength(1);
    });

    it("500 muestra el mensaje central y deja reintentar", async () => {
        const v = await open();
        await v.fill();
        await v.send();
        await v.fail(500, "unexpected_error");
        expect(v.formError()).not.toBeNull();
        expect(v.submit().disabled).toBe(false);
    });

    it("una sola cuenta queda preseleccionada y sin cuentas se ofrece crear una", async () => {
        const one = await open({ accounts: [VISA] });
        expect(one.tiles()[0].getAttribute("aria-checked")).toBe("true");
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        silenceCategories();
        const none = await open({ accounts: [] });
        expect(none.text()).toContain("Necesitas una cuenta para crear un pago");
        expect(none.text()).toContain("Crear cuenta");
        expect(none.el.querySelector("footer button")).toBeNull();
    });

    it("si fallan las cuentas muestra el estado de error con «Reintentar»", async () => {
        const v = await open({ accounts: "error" });
        expect(v.el.querySelector("zx-error-state")).not.toBeNull();
        queryButton(v.el, "zx-error-state button").click();
        await settle(v.fixture);
        v.http.expectOne(`${API}/cuentas`).flush([VISA]);
        await settle(v.fixture);
        expect(v.tiles()).toHaveLength(1);
    });

    it("muestra el esqueleto accesible mientras carga las cuentas", () => {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                provideHttpClient(withInterceptors([errorInterceptor])),
                provideHttpClientTesting(),
                {
                    provide: DIALOG_DATA,
                    useValue: {
                        session: new ModalSession(convertToParamMap({}), "2xl", "t", "d", {
                            requestClose: vi.fn(),
                            complete: vi.fn(),
                        }),
                    },
                },
                { provide: NOW, useValue: () => TODAY_NOW },
                { provide: TIME_ZONE, useValue: MX },
            ],
        });
        const fixture = TestBed.createComponent(RecurringFormDialogComponent);
        fixture.detectChanges();
        const skeleton = query(fixture.nativeElement as HTMLElement, "zx-recurring-form-skeleton");
        expect(skeleton.getAttribute("aria-busy")).toBe("true");
        expect(skeleton.getAttribute("role")).toBe("status");
    });

    it("hasUnsavedChanges solo es verdadero tras editar algo", async () => {
        const v = await open();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        v.type("Nombre", "Algo");
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });
});

describe("RecurringFormDialogComponent: móvil (hoja inferior)", () => {
    it("usa tarjetas de cuenta compactas con nombre e importe y el pie reparte «Cancelar» y la acción", async () => {
        const v = await open({ mobile: true });
        expect(v.tiles().map((tile) => spacedText(tile))).toEqual(["Nómina $20,550.00", "Visa $33,000.00"]);
        expect(v.el.querySelector("zx-account-choice-group [role='radiogroup']")?.classList).toContain("grid-cols-2");
        const [cancel, submit] = [...query(v.el, "footer").querySelectorAll("button")];
        expect(cancel.classList.contains("max-sm:flex-1")).toBe(true);
        expect(submit.classList.contains("max-sm:flex-1")).toBe(true);
        expect(submit.textContent.trim()).toBe("Crear pago recurrente");
    });
});

describe("RecurringFormDialogComponent: editar pago recurrente", () => {
    it("precarga los datos, el título es «Editar pago recurrente» y el aviso `info` explica el alcance", async () => {
        const v = await open({ id: INTERNET_ID, found: payment() });
        expect(query(v.el, "h2").textContent.trim()).toBe("Editar pago recurrente");
        const note = query(v.el, "[data-testid='edit-note']");
        expect(spacedText(note)).toBe(
            "Los cambios afectan solo a las ocurrencias futuras sin confirmar; lo ya confirmado no cambia.",
        );
        expect(v.control("Nombre").value).toBe("Internet");
        expect(v.control("Monto").value).toBe("599.00");
        expect(v.control("Día de pago").value).toBe("12");
        expect(v.control("Días que tarda el banco en asentarlo").value).toBe("4");
        expect(v.tiles().find((tile) => tile.getAttribute("aria-checked") === "true")?.textContent).toContain("Visa");
        expect(v.submit().textContent.trim()).toBe("Guardar cambios");
    });

    it("guardar hace PUT con el cuerpo completo, avisa y cierra con `recurring-saved`", async () => {
        const v = await open({ id: INTERNET_ID, found: payment() });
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
        await settle(v.fixture);
        expect(v.toasts()).toEqual(["Cambios guardados"]);
        expect(v.complete).toHaveBeenCalledExactlyOnceWith({ type: "recurring-saved", id: INTERNET_ID });
    });

    it("un pago anual del 29 de febrero se precarga con mes 2 y día 29", async () => {
        const v = await open({ id: INTERNET_ID, found: seguro({ id: INTERNET_ID }) });
        expect(v.radio("Anual").getAttribute("aria-checked")).toBe("true");
        expect(v.select("Mes").value).toBe("2");
        expect(v.control("Día de pago").value).toBe("29");
    });

    it("un pago que ya no existe o un id inválido muestran «No encontramos este pago» sin pie", async () => {
        const gone = await open({ id: INTERNET_ID, found: "missing" });
        expect(gone.text()).toContain("No encontramos este pago");
        expect(gone.el.querySelector("footer button")).toBeNull();
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        silenceCategories();
        const bad = await open({ id: "abc", accounts: "skip" });
        expect(bad.text()).toContain("No encontramos este pago");
    });
});

describe("RecurringFormDialogComponent: categorías personales (F69 R13, R15, R16)", () => {
    const PETS = ownCategoryId(1);
    const OLD = ownCategoryId(2);
    const URL = `${API}/categorias`;
    const ownList = () =>
        categoryList([
            ...personalCategories(),
            category(PETS, "Mascotas"),
            category(OLD, "Jardín viejo", { archived: true }),
        ]);

    async function withList(params: Parameters<typeof open>[0] = {}) {
        realCategories();
        const v = await open(params);
        v.http.expectOne(URL).flush(ownList());
        await settle(v.fixture);
        return v;
    }
    const options = (select: HTMLSelectElement) => [...select.options].map((o) => o.textContent.trim());

    it("el alta ofrece las propias activas y ninguna archivada", async () => {
        const v = await withList();
        expect(options(v.select("Categoría"))).toContain("Mascotas");
        expect(options(v.select("Categoría")).join()).not.toContain("archivada");
    });

    it("al editar muestra la archivada del pago y la conserva", async () => {
        const v = await withList({ id: INTERNET_ID, found: payment({ category: OLD }) });
        expect(v.select("Categoría").value).toBe(OLD);
        expect(options(v.select("Categoría"))).toContain("Jardín viejo (archivada)");
        await v.send();
        expect((v.http.expectOne({ method: "PUT" }).request.body as { category: string }).category).toBe(OLD);
    });

    it.each([
        ["unknown_category", "La categoría ya no existe. Elige otra."],
        ["category_archived", "Esa categoría está archivada. Elige otra."],
    ])("un 422 %s marca el campo, lo vacía y recarga", async (reason, message) => {
        const v = await withList();
        await v.fill();
        v.choose("Categoría", PETS);
        await v.send();
        await v.fail(422, "unprocessable_entity", [{ field: "category", reason, message: "x" }]);
        v.http.expectOne(URL).flush(categoryList(personalCategories()));
        await settle(v.fixture);
        expect(v.text()).toContain(message);
        expect(v.select("Categoría").value).toBe("");
        expect(v.control("Nombre").value).toBe("Internet");
    });

    it("con la lista en error muestra el aviso y deja crear sin categoría", async () => {
        realCategories();
        const v = await open();
        v.http
            .expectOne(URL)
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(v.fixture);
        expect(v.text()).toContain("No pudimos cargar las categorías.");
        await v.fill();
        await v.send();
        expect((v.http.expectOne({ method: "POST" }).request.body as { category: unknown }).category).toBeNull();
    });
});
