import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router, withRouterConfig } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService, ToastService } from "@app/shared";
import { query, queryButton, queryInput } from "@app/testing/dom";
import { account, creditAccount, ID } from "./account-fixtures";
import type { Account } from "./account-model";
import { AccountFormPageComponent } from "./account-form-page.component";
import { unsavedAccountChangesGuard } from "./accounts.guards";

async function setup(mode: "create" | "edit", state?: { from: string }) {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter(
                [
                    { path: "cuentas", children: [] },
                    {
                        path: "cuentas/nueva",
                        component: AccountFormPageComponent,
                        canDeactivate: [unsavedAccountChangesGuard],
                    },
                    {
                        path: "cuentas/:id/editar",
                        component: AccountFormPageComponent,
                        canDeactivate: [unsavedAccountChangesGuard],
                    },
                    { path: "cuentas/:id", children: [] },
                ],
                withRouterConfig({}),
            ),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal("MEMBER") } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    const url = mode === "create" ? "/cuentas/nueva" : `/cuentas/${ID}/editar`;
    const navigation = TestBed.inject(Router).navigateByUrl(url, state ? { state } : undefined);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    return { harness, http, confirm, navigation, router: TestBed.inject(Router), toasts: TestBed.inject(ToastService) };
}

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

async function openCreate() {
    const env = await setup("create");
    await env.navigation;
    await settle(env.harness.fixture);
    return view(env);
}

async function openEdit(data: Account, state?: { from: string }) {
    const env = await setup("edit", state);
    await env.navigation;
    await settle(env.harness.fixture);
    env.http.expectOne(`/api/v1/accounts/${ID}`).flush(data);
    await settle(env.harness.fixture);
    return view(env);
}

function view(env: Awaited<ReturnType<typeof setup>>) {
    const { fixture } = env.harness;
    const el = fixture.nativeElement as HTMLElement;
    const field = (label: string) => {
        const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!found) {
            throw new Error(`Sin campo ${label}`);
        }
        return queryInput(el, `#${found.htmlFor}`);
    };
    const radio = (group: string, label: string) => {
        const found = [...el.querySelectorAll(`[role='radiogroup'][aria-label='${group}'] [role='radio']`)].find(
            (r) => r.textContent.trim() === label,
        );
        if (!found) {
            throw new Error(`Sin opción ${label}`);
        }
        return found as HTMLButtonElement;
    };
    return {
        ...env,
        fixture,
        el,
        field,
        radio,
        submitButton: () => queryButton(el, "button[type='submit']"),
        type(label: string, value: string) {
            const input = field(label);
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        pick(group: string, label: string) {
            radio(group, label).click();
            fixture.detectChanges();
        },
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        has: (label: string) => [...el.querySelectorAll("label")].some((l) => l.textContent.trim() === label),
        errors: (label: string) => {
            const describedBy = field(label).getAttribute("aria-describedby") ?? "";
            return [...el.querySelectorAll("ul li")]
                .filter((li) => describedBy.split(" ").includes(li.parentElement?.id ?? "-"))
                .map((li) => li.textContent.replace("error", "").trim());
        },
        alert: () => el.querySelector("zx-alert")?.textContent.trim() ?? null,
        flush(status: number, code: string, details: { field: string; message: string }[] = [], method?: string) {
            const matched = env.http.match(
                (r) => r.url.startsWith("/api/v1/accounts") && (!method || r.method === method),
            );
            expect(matched).toHaveLength(1);
            matched[0]?.flush({ error: { code, message: "x", details } }, { status, statusText: "err" });
        },
    };
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("AccountFormPageComponent: alta", () => {
    it("muestra nombre, tipo con Débito preseleccionado y sin campos de crédito", async () => {
        const v = await openCreate();
        expect(query(v.el, "h1").textContent.trim()).toBe("Agregar nueva cuenta");
        expect(v.has("Nombre de la cuenta")).toBe(true);
        expect(v.radio("Tipo de cuenta", "Débito").getAttribute("aria-checked")).toBe("true");
        expect(v.has("Límite de crédito")).toBe(false);
        expect(v.el.textContent).toContain("Toda cuenta nueva empieza con saldo cero");
        expect(v.el.textContent).not.toMatch(/saldo inicial/i);
    });

    it("al elegir Crédito aparecen límite, corte, días para pagar y ciclo; al volver a Efectivo desaparecen", async () => {
        const v = await openCreate();
        v.pick("Tipo de cuenta", "Crédito");
        expect(v.has("Límite de crédito")).toBe(true);
        expect(v.has("Día de corte")).toBe(true);
        expect(v.has("Días para pagar después del corte")).toBe(true);
        expect(v.radio("Compra hecha el día del corte", "Entra al siguiente ciclo").getAttribute("aria-checked")).toBe(
            "true",
        );
        expect(v.field("Límite de crédito").getAttribute("inputmode")).toBe("decimal");
        expect(v.field("Día de corte").getAttribute("inputmode")).toBe("numeric");
        v.pick("Tipo de cuenta", "Efectivo");
        expect(v.has("Límite de crédito")).toBe(false);
        expect(v.el.querySelector("[aria-label='Compra hecha el día del corte']")).toBeNull();
    });

    it("el indicador del tipo desliza al elegido y el panel de crédito solo anima tras un cambio", async () => {
        const v = await openCreate();
        const indicator = query(v.el, '[data-testid="segment-indicator"]');
        expect(indicator.style.translate).toMatch(/^calc\(0% \+ 0px\)/);
        v.pick("Tipo de cuenta", "Efectivo");
        expect(indicator.style.translate).toContain("calc(200% + 8px)");
        v.pick("Tipo de cuenta", "Crédito");
        expect(indicator.style.translate).toContain("calc(100% + 4px)");
        const pane = query(v.el, '[data-testid="credit-panel"] .zx-pane');
        expect(pane.classList.contains("zx-pane-in-forward")).toBe(true);
    });

    it("«Entra al ciclo que cierra» solo se puede elegir con día de corte", async () => {
        const v = await openCreate();
        v.pick("Tipo de cuenta", "Crédito");
        expect(v.radio("Compra hecha el día del corte", "Entra al ciclo que cierra").disabled).toBe(true);
        v.type("Día de corte", "18");
        expect(v.radio("Compra hecha el día del corte", "Entra al ciclo que cierra").disabled).toBe(false);
    });

    it("débito envía {name, type} recortado y sin campos de crédito", async () => {
        const v = await openCreate();
        v.type("Nombre de la cuenta", "  Nómina  ");
        await v.submit();
        const req = v.http.expectOne("/api/v1/accounts");
        expect(req.request.method).toBe("POST");
        expect(req.request.body).toEqual({ name: "Nómina", type: "DEBIT" });
        req.flush(account(), { status: 201, statusText: "Created" });
    });

    it("efectivo con restos de crédito tecleados antes no los envía", async () => {
        const v = await openCreate();
        v.pick("Tipo de cuenta", "Crédito");
        v.type("Límite de crédito", "500");
        v.type("Día de corte", "5");
        v.pick("Tipo de cuenta", "Efectivo");
        v.type("Nombre de la cuenta", "Cartera");
        await v.submit();
        const req = v.http.expectOne("/api/v1/accounts");
        expect(req.request.body).toEqual({ name: "Cartera", type: "CASH" });
        req.flush(account({ type: "CASH" }), { status: 201, statusText: "Created" });
    });

    it("crédito envía el límite en centavos enteros: «1,234.50» -> 123450", async () => {
        const v = await openCreate();
        v.pick("Tipo de cuenta", "Crédito");
        v.type("Nombre de la cuenta", "Tarjeta Oro");
        v.type("Límite de crédito", "1,234.50");
        v.type("Día de corte", "18");
        await v.submit();
        const req = v.http.expectOne("/api/v1/accounts");
        expect(req.request.body).toEqual({
            name: "Tarjeta Oro",
            type: "CREDIT",
            creditLimitInCents: 123450,
            cutOffDay: 18,
            cutOffDayPurchaseCycle: "NEXT",
        });
        req.flush(creditAccount(), { status: 201, statusText: "Created" });
    });

    it("crédito con días para pagar y ciclo que cierra los incluye", async () => {
        const v = await openCreate();
        v.pick("Tipo de cuenta", "Crédito");
        v.type("Nombre de la cuenta", "Oro");
        v.type("Límite de crédito", "40000");
        v.type("Día de corte", "18");
        v.type("Días para pagar después del corte", "20");
        v.pick("Compra hecha el día del corte", "Entra al ciclo que cierra");
        await v.submit();
        const req = v.http.expectOne("/api/v1/accounts");
        expect(req.request.body).toEqual({
            name: "Oro",
            type: "CREDIT",
            creditLimitInCents: 4_000_000,
            cutOffDay: 18,
            paymentDueDays: 20,
            cutOffDayPurchaseCycle: "CLOSING",
        });
        req.flush(creditAccount(), { status: 201, statusText: "Created" });
    });

    it("nombre de solo espacios muestra el mensaje, enfoca el campo y no llama a la API", async () => {
        const v = await openCreate();
        v.type("Nombre de la cuenta", "    ");
        await v.submit();
        v.http.expectNone("/api/v1/accounts");
        expect(v.errors("Nombre de la cuenta")).toEqual(["Escribe el nombre de la cuenta."]);
        expect(document.activeElement).toBe(v.field("Nombre de la cuenta"));
    });

    it.each([
        ["Límite de crédito", "", "Escribe un límite de crédito mayor que cero."],
        ["Límite de crédito", "0", "Escribe un límite de crédito mayor que cero."],
        ["Límite de crédito", "abc", "Escribe un límite de crédito mayor que cero."],
        ["Día de corte", "", "El día de corte debe ser un número entero del 1 al 31."],
        ["Día de corte", "0", "El día de corte debe ser un número entero del 1 al 31."],
        ["Día de corte", "32", "El día de corte debe ser un número entero del 1 al 31."],
        ["Día de corte", "1.5", "El día de corte debe ser un número entero del 1 al 31."],
        ["Días para pagar después del corte", "29", "Los días para pagar deben ser un número entero del 1 al 28."],
    ])("crédito con %s = %j muestra «%s» sin llamar a la API", async (label, value, message) => {
        const v = await openCreate();
        v.pick("Tipo de cuenta", "Crédito");
        v.type("Nombre de la cuenta", "Oro");
        v.type("Límite de crédito", "1000");
        v.type("Día de corte", "10");
        v.type(label, value);
        await v.submit();
        v.http.expectNone("/api/v1/accounts");
        expect(v.errors(label)).toEqual([message]);
        expect(document.activeElement).toBe(v.field(label));
    });

    it("dos pulsaciones seguidas envían un solo POST y el botón queda en carga", async () => {
        const v = await openCreate();
        v.type("Nombre de la cuenta", "Nómina");
        const form = v.el.querySelector("form");
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        form?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(v.fixture);
        expect(v.submitButton().getAttribute("aria-busy")).toBe("true");
        expect(v.submitButton().textContent).toContain("Creando…");
        const req = v.http.expectOne("/api/v1/accounts");
        req.flush(account(), { status: 201, statusText: "Created" });
    });

    it("201 vuelve a /cuentas con «Cuenta creada.» y no pregunta por cambios sin guardar", async () => {
        const v = await openCreate();
        v.type("Nombre de la cuenta", "Nómina");
        await v.submit();
        v.http.expectOne("/api/v1/accounts").flush(account(), { status: 201, statusText: "Created" });
        await settle(v.fixture);
        await v.harness.fixture.whenStable();
        expect(v.router.url).toBe("/cuentas");
        expect(v.confirm).not.toHaveBeenCalled();
        expect(v.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([["success", "Cuenta creada."]]);
    });

    describe("errores del servidor", () => {
        it("400 con details en creditLimitInCents: mensaje traducido en el campo del límite y foco", async () => {
            const v = await openCreate();
            v.pick("Tipo de cuenta", "Crédito");
            v.type("Nombre de la cuenta", "Oro");
            v.type("Límite de crédito", "10");
            v.type("Día de corte", "5");
            await v.submit();
            v.flush(400, "invalid_request", [
                { field: "creditLimitInCents", message: "Must be at most 9007199254740991 value." },
            ]);
            await settle(v.fixture);
            expect(v.errors("Límite de crédito")).toEqual(["El límite de crédito es demasiado grande."]);
            expect(document.activeElement).toBe(v.field("Límite de crédito"));
            expect(v.alert()).toBeNull();
        });

        it("400 con details en el nombre: lo muestra en el campo", async () => {
            const v = await openCreate();
            v.type("Nombre de la cuenta", "x");
            await v.submit();
            v.flush(400, "invalid_request", [{ field: "name", message: "Must be at most 200 characters." }]);
            await settle(v.fixture);
            expect(v.errors("Nombre de la cuenta")).toEqual(["El nombre admite hasta 200 caracteres."]);
        });

        it("400 sin campo conocido: aviso general y valores conservados", async () => {
            const v = await openCreate();
            v.type("Nombre de la cuenta", "Nómina");
            await v.submit();
            v.flush(400, "invalid_request", [{ field: "body", message: "Invalid type." }]);
            await settle(v.fixture);
            expect(v.alert()).toContain("Revisa los datos e inténtalo de nuevo.");
            expect(v.field("Nombre de la cuenta").value).toBe("Nómina");
            expect(v.submitButton().hasAttribute("aria-busy")).toBe(false);
        });

        it("400 sin details: aviso general", async () => {
            const v = await openCreate();
            v.type("Nombre de la cuenta", "Nómina");
            await v.submit();
            v.flush(400, "invalid_request");
            await settle(v.fixture);
            expect(v.alert()).toContain("Revisa los datos e inténtalo de nuevo.");
            expect(
                query(v.el, '[data-testid="form-error-panel"] .zx-pane').classList.contains("zx-pane-in-forward"),
            ).toBe(true);
        });

        it("403: «No tienes permiso para hacer esto.» y se puede reintentar", async () => {
            const v = await openCreate();
            v.type("Nombre de la cuenta", "Nómina");
            await v.submit();
            v.flush(403, "forbidden");
            await settle(v.fixture);
            expect(v.alert()).toContain("No tienes permiso para hacer esto.");
            expect(v.field("Nombre de la cuenta").value).toBe("Nómina");
            await v.submit();
            v.http.expectOne("/api/v1/accounts").flush(account(), { status: 201, statusText: "Created" });
        });

        it("409 en el alta: aviso general con el texto de conflicto", async () => {
            const v = await openCreate();
            v.type("Nombre de la cuenta", "Nómina");
            await v.submit();
            v.flush(409, "conflict");
            await settle(v.fixture);
            expect(v.alert()).toContain("La acción choca con el estado actual.");
        });

        it("error de red: aviso general, valores intactos y botón disponible", async () => {
            const v = await openCreate();
            v.type("Nombre de la cuenta", "Nómina");
            await v.submit();
            v.http.expectOne("/api/v1/accounts").error(new ProgressEvent("error"));
            await settle(v.fixture);
            expect(v.alert()).toContain("No hay conexión con el servidor. Revisa tu red.");
            expect(v.field("Nombre de la cuenta").value).toBe("Nómina");
            expect(v.submitButton().hasAttribute("aria-busy")).toBe(false);
        });
    });

    it("cancelar con datos escritos pide confirmación y al aceptar sale", async () => {
        const v = await openCreate();
        v.type("Nombre de la cuenta", "Nómina");
        await v.harness.navigateByUrl("/cuentas");
        expect(v.confirm).toHaveBeenCalledOnce();
        expect(v.router.url).toBe("/cuentas");
    });

    it("sin datos escritos se sale sin preguntar", async () => {
        const v = await openCreate();
        await v.harness.navigateByUrl("/cuentas");
        expect(v.confirm).not.toHaveBeenCalled();
    });
});

describe("AccountFormPageComponent: edición", () => {
    const CREDIT = creditAccount({ id: ID });

    it("precarga nombre, tipo bloqueado con su nota y el límite en pesos", async () => {
        const v = await openEdit(CREDIT);
        expect(query(v.el, "h1").textContent.trim()).toBe("Editar cuenta");
        expect(v.field("Nombre de la cuenta").value).toBe("Tarjeta Oro");
        expect(v.radio("Tipo de cuenta", "Crédito").getAttribute("aria-checked")).toBe("true");
        expect(v.radio("Tipo de cuenta", "Débito").disabled).toBe(true);
        expect(v.radio("Tipo de cuenta", "Crédito").disabled).toBe(true);
        expect(v.el.textContent).toContain("El tipo no se puede cambiar");
        expect(v.field("Límite de crédito").value).toBe("40000.00");
        expect(v.field("Día de corte").value).toBe("18");
        expect(v.field("Días para pagar después del corte").value).toBe("20");
    });

    it("al abrir una cuenta de crédito el panel no anima su entrada", async () => {
        const v = await openEdit(CREDIT);
        expect(query(v.el, '[data-testid="credit-panel"] .zx-pane').className).toBe("zx-pane");
    });

    it("un débito no muestra campos de crédito", async () => {
        const v = await openEdit(account({ id: ID }));
        expect(v.has("Límite de crédito")).toBe(false);
        expect(v.radio("Tipo de cuenta", "Débito").getAttribute("aria-checked")).toBe("true");
    });

    it("«Guardar cambios» está bloqueado sin cambios y enviar no llama a la API", async () => {
        const v = await openEdit(CREDIT);
        expect(v.submitButton().textContent.trim()).toBe("Guardar cambios");
        expect(v.submitButton().getAttribute("aria-disabled")).toBe("true");
        await v.submit();
        v.http.expectNone((r) => r.method === "PUT");
    });

    it("cambiar solo el nombre envía {name}", async () => {
        const v = await openEdit(CREDIT);
        v.type("Nombre de la cuenta", "Oro Plus");
        expect(v.submitButton().hasAttribute("aria-disabled")).toBe(false);
        await v.submit();
        const req = v.http.expectOne(`/api/v1/accounts/${ID}`);
        expect(req.request.method).toBe("PUT");
        expect(req.request.body).toEqual({ name: "Oro Plus" });
        req.flush({ ...CREDIT, name: "Oro Plus" });
    });

    it("cambiar el límite envía {name, creditLimitInCents}", async () => {
        const v = await openEdit(CREDIT);
        v.type("Límite de crédito", "50,000");
        await v.submit();
        const req = v.http.expectOne(`/api/v1/accounts/${ID}`);
        expect(req.request.body).toEqual({ name: "Tarjeta Oro", creditLimitInCents: 5_000_000 });
        req.flush(CREDIT);
    });

    it("vaciar los días para pagar envía paymentDueDays: null", async () => {
        const v = await openEdit(CREDIT);
        v.type("Días para pagar después del corte", "");
        await v.submit();
        const req = v.http.expectOne(`/api/v1/accounts/${ID}`);
        expect(req.request.body).toEqual({ name: "Tarjeta Oro", paymentDueDays: null });
        req.flush(CREDIT);
    });

    it("200 desde la lista vuelve a /cuentas con «Cuenta actualizada.»", async () => {
        const v = await openEdit(CREDIT, { from: "lista" });
        v.type("Nombre de la cuenta", "Oro Plus");
        await v.submit();
        v.http.expectOne(`/api/v1/accounts/${ID}`).flush({ ...CREDIT, name: "Oro Plus" });
        await settle(v.fixture);
        await v.harness.fixture.whenStable();
        expect(v.router.url).toBe("/cuentas");
        expect(v.confirm).not.toHaveBeenCalled();
        expect(v.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([["success", "Cuenta actualizada."]]);
    });

    it("200 sin origen conocido o desde el detalle vuelve al detalle de la cuenta", async () => {
        const v = await openEdit(CREDIT);
        v.type("Nombre de la cuenta", "Oro Plus");
        await v.submit();
        v.http.expectOne(`/api/v1/accounts/${ID}`).flush({ ...CREDIT, name: "Oro Plus" });
        await settle(v.fixture);
        await v.harness.fixture.whenStable();
        expect(v.router.url).toBe(`/cuentas/${ID}`);
    });

    it("409 con límite: el texto literal aparece en el campo «Límite de crédito» y el botón queda disponible", async () => {
        const v = await openEdit(CREDIT);
        v.type("Límite de crédito", "100");
        await v.submit();
        v.flush(409, "conflict", [], "PUT");
        await settle(v.fixture);
        expect(v.errors("Límite de crédito")).toEqual([
            "El límite no puede ser menor que la deuda usada más las compras a meses reservadas.",
        ]);
        expect(v.field("Límite de crédito").value).toBe("100");
        expect(v.alert()).toBeNull();
        expect(v.submitButton().hasAttribute("aria-busy")).toBe(false);
    });

    it("409 sin cambiar el límite: aviso general", async () => {
        const v = await openEdit(CREDIT);
        v.type("Nombre de la cuenta", "Otra");
        await v.submit();
        v.flush(409, "conflict", [], "PUT");
        await settle(v.fixture);
        expect(v.alert()).toContain("La acción choca con el estado actual.");
    });

    it("400 con campo en edición: mensaje en el campo y foco", async () => {
        const v = await openEdit(CREDIT);
        v.type("Día de corte", "20");
        await v.submit();
        v.flush(400, "invalid_request", [{ field: "cutOffDay", message: "Must be at most 31 value." }], "PUT");
        await settle(v.fixture);
        expect(v.errors("Día de corte")).toEqual(["El día de corte debe ser un número entero del 1 al 31."]);
        expect(document.activeElement).toBe(v.field("Día de corte"));
    });

    it("con cambios sin guardar pregunta antes de salir; si se rechaza, sigue en la pantalla", async () => {
        const v = await openEdit(CREDIT);
        v.confirm.mockResolvedValueOnce(false);
        v.type("Nombre de la cuenta", "Cambiado");
        await v.harness.navigateByUrl("/cuentas");
        expect(v.confirm).toHaveBeenCalledOnce();
        expect(v.router.url).toBe(`/cuentas/${ID}/editar`);
    });

    it("sin cambios se sale sin preguntar y revertir lo escrito deja de contar como cambio", async () => {
        const v = await openEdit(CREDIT);
        v.type("Nombre de la cuenta", "Cambiado");
        v.type("Nombre de la cuenta", "Tarjeta Oro");
        await v.harness.navigateByUrl("/cuentas");
        expect(v.confirm).not.toHaveBeenCalled();
    });

    it.each([
        [404, "not_found", "No encontramos lo que buscas"],
        [500, "internal_server_error", "No pudimos cargar la información"],
    ])("GET %i muestra zx-error-state sin formulario", async (status, code, title) => {
        const env = await setup("edit");
        await env.navigation;
        await settle(env.harness.fixture);
        env.http
            .expectOne(`/api/v1/accounts/${ID}`)
            .flush({ error: { code, message: "x" } }, { status, statusText: "err" });
        await settle(env.harness.fixture);
        const el = env.harness.fixture.nativeElement as HTMLElement;
        expect(query(el, "zx-error-state").textContent).toContain(title);
        expect(el.querySelector("form")).toBeNull();
        expect(el.textContent).toContain(status === 404 ? "No encontramos lo que buscas." : "Algo salió mal");
        expect(el.querySelector("zx-error-state button")).toBeNull();
        expect(query(el, "zx-error-state a").getAttribute("href")).toBe("/cuentas");
    });

    it("mientras carga la cuenta muestra el esqueleto y no el formulario", async () => {
        const env = await setup("edit");
        await env.navigation;
        await settle(env.harness.fixture);
        const el = env.harness.fixture.nativeElement as HTMLElement;
        expect(el.querySelector("zx-skeleton")).not.toBeNull();
        expect(el.querySelector("form")).toBeNull();
        env.http.expectOne(`/api/v1/accounts/${ID}`);
    });
});
