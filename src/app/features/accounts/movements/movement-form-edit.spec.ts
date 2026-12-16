import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router, UrlTree, type ActivatedRouteSnapshot, type RouterStateSnapshot } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { account } from "../account-fixtures";
import { writeAccessGuard } from "../accounts.guards";
import { movement, movementPage, MOVEMENT_ID, OTHER_ID } from "./movement-fixtures";
import type { Movement } from "./movement-model";
import { MovementFormPageComponent } from "./movement-form-page.component";
import { unsavedMovementChangesGuard } from "./movements.guards";
import routes from "./movements.routes";

const NOMINA = account({ id: "a1", name: "Nómina", balanceInCents: 150_000 });
const AHORRO = account({ id: "a2", name: "Ahorro", balanceInCents: 500_000 });
const CARTERA = account({ id: "a3", name: "Cartera", type: "CASH", balanceInCents: 20_000 });
const ACCOUNTS_URL = "/api/v1/accounts";
const EDIT_URL = `/movimientos/${MOVEMENT_ID}/editar?cuenta=a1`;
const PUT_URL = `/api/v1/accounts/a1/movements/${MOVEMENT_ID}`;

const base = (patch: Partial<Movement> = {}) =>
    movement({
        accountId: "a1",
        description: "Súper",
        amountInCents: 125_050,
        category: "GROCERIES",
        date: "2026-12-06T21:30:00.000Z",
        ...patch,
    });

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

async function open(options: { url?: string; state?: Movement | null } = {}) {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                {
                    path: "movimientos/:movementId/editar",
                    component: MovementFormPageComponent,
                    canDeactivate: [unsavedMovementChangesGuard],
                },
                { path: "cuentas/:id", children: [] },
                { path: "cuentas", children: [] },
                { path: "movimientos", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role: signal("MEMBER") } },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const state = options.state === undefined ? base() : options.state;
    void router.navigateByUrl(options.url ?? EDIT_URL, state === null ? undefined : { state: { movement: state } });
    await settle(harness.fixture);
    http.expectOne(ACCOUNTS_URL).flush([NOMINA, AHORRO, CARTERA]);
    await settle(harness.fixture);
    const { fixture } = harness;
    const el = fixture.nativeElement as HTMLElement;
    const control = (label: string) => {
        const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!found) {
            throw new Error(`Sin campo ${label}`);
        }
        return query(el, `#${found.htmlFor}`) as HTMLInputElement & HTMLSelectElement;
    };
    return {
        http,
        router,
        confirm,
        fixture,
        el,
        control,
        toasts: TestBed.inject(ToastService),
        text: () => el.textContent.replace(/\s+/g, " ").trim(),
        submitButton: () => queryButton(el, "button[type='submit']"),
        types: () =>
            [
                ...el.querySelectorAll<HTMLButtonElement>(
                    "[role='radiogroup'][aria-label='Tipo de movimiento'] button",
                ),
            ].map((b) => ({
                name: b.textContent.trim(),
                disabled: b.disabled,
                checked: b.getAttribute("aria-checked"),
            })),
        origins: () => [...el.querySelectorAll<HTMLButtonElement>("zx-account-picker [role='radio']")],
        type(label: string, value: string) {
            const input = control(label);
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        async pickOrigin(name: string) {
            [...el.querySelectorAll<HTMLButtonElement>("zx-account-picker [role='radio']")]
                .find((r) => r.textContent.includes(name))
                ?.click();
            await settle(fixture);
        },
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        put: (): TestRequest => http.expectOne((r) => r.method === "PUT"),
        async flush(request: TestRequest, body: unknown) {
            request.flush(body as object);
            await settle(fixture);
            await new Promise((resolve) => setTimeout(resolve, 0));
        },
        async fail(request: TestRequest, status: number, code: string, details: object[] = []) {
            request.flush({ error: { code, message: "x", details } }, { status, statusText: "err" });
            await settle(fixture);
        },
    };
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("MovementFormPageComponent: edición, precarga", () => {
    it("precarga desde el estado de navegación sin pedir la lista y cambia título y botón", async () => {
        const v = await open();
        v.http.expectNone((r) => r.url.endsWith("/movements"));
        expect(query(v.el, "h1").textContent.trim()).toBe("Editar movimiento");
        expect(v.submitButton().textContent.trim()).toBe("Guardar cambios");
        expect(v.control("Monto").value).toBe("1250.50");
        expect(v.control("Descripción").value).toBe("Súper");
        expect(v.control("Categoría").value).toBe("GROCERIES");
        expect(v.control("Fecha").value).toBe("2026-12-06");
        expect(v.origins().find((r) => r.getAttribute("aria-checked") === "true")?.textContent).toContain("Nómina");
    });

    it("tras recargar (sin estado) busca el movimiento en la primera página de la cuenta", async () => {
        const v = await open({ state: null });
        const list = v.http.expectOne(
            (r) => r.url === "/api/v1/accounts/a1/movements" && r.params.get("limit") === "100",
        );
        expect(list.request.params.get("page")).toBe("1");
        list.flush(movementPage([base({ id: OTHER_ID, description: "Otro" }), base()]));
        await settle(v.fixture);
        expect(v.control("Descripción").value).toBe("Súper");
    });

    it("sin estado y fuera de la primera página muestra el estado de recuperación con enlace de retorno", async () => {
        const v = await open({ state: null });
        v.http.expectOne((r) => r.url === "/api/v1/accounts/a1/movements").flush(movementPage([]));
        await settle(v.fixture);
        expect(v.text()).toContain("No encontramos este movimiento");
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.text()).toContain("Volver a movimientos");
    });

    it("un estado de otra cuenta o de otro movimiento se ignora y se consulta la lista", async () => {
        const v = await open({ state: base({ id: OTHER_ID }) });
        v.http.expectOne((r) => r.url === "/api/v1/accounts/a1/movements").flush(movementPage([base()]));
        await settle(v.fixture);
        expect(v.control("Descripción").value).toBe("Súper");
    });

    it("sin `cuenta` en la URL no hay forma de ubicar el movimiento", async () => {
        const v = await open({ url: `/movimientos/${MOVEMENT_ID}/editar`, state: null });
        expect(v.text()).toContain("No encontramos este movimiento");
    });
});

describe("MovementFormPageComponent: edición, guardado", () => {
    it("envía PUT a la cuenta original con el cuerpo editado, avisa y vuelve a la cuenta", async () => {
        const v = await open();
        v.type("Monto", "900.00");
        await v.submit();
        const request = v.put();
        expect(request.request.url).toBe(PUT_URL);
        expect(request.request.body).toEqual({
            type: "EXPENSE",
            amountInCents: 90_000,
            accountId: "a1",
            description: "Súper",
            date: "2026-12-06T21:30:00.000Z",
            category: "GROCERIES",
            destinationAccountId: null,
            postedDate: null,
        });
        await v.flush(request, base({ amountInCents: 90_000 }));
        expect(v.toasts.toasts().map((toast) => toast.message)).toEqual(["Movimiento actualizado."]);
        expect(v.router.url).toBe("/cuentas/a1");
    });

    it("cambiar la cuenta de origen manda la nueva en `accountId` y la original en la ruta", async () => {
        const v = await open();
        await v.pickOrigin("Ahorro");
        await v.submit();
        const request = v.put();
        expect(request.request.url).toBe(PUT_URL);
        expect((request.request.body as { accountId: string }).accountId).toBe("a2");
        await v.flush(request, base({ accountId: "a2" }));
        expect(v.router.url).toBe("/cuentas/a1");
    });

    it("un 409 de fondos muestra el disponible, marca el monto y conserva lo capturado", async () => {
        const v = await open();
        v.type("Monto", "9000.00");
        await v.submit();
        await v.fail(v.put(), 409, "insufficient_funds", [
            { field: "amountInCents", message: "x", availableInCents: 150_000 },
        ]);
        expect(v.text()).toContain("Saldo insuficiente en «Nómina». Disponible: $1,500.00.");
        expect(v.control("Monto").value).toBe("9000.00");
        expect(v.router.url).toContain("/editar");
    });

    it("un 409 de regla de negocio explica que no es modificable y no pierde los datos", async () => {
        const v = await open();
        v.type("Descripción", "Nueva");
        await v.submit();
        await v.fail(v.put(), 409, "conflict");
        expect(v.text()).toContain("no se puede modificar por una regla del negocio");
        expect(v.control("Descripción").value).toBe("Nueva");
        expect(v.toasts.toasts()).toHaveLength(0);
    });

    it("un 404 avisa que el movimiento ya no existe", async () => {
        const v = await open();
        await v.submit();
        await v.fail(v.put(), 404, "not_found");
        expect(v.text()).toContain("El movimiento ya no existe.");
    });

    it("un monto inválido no envía nada", async () => {
        const v = await open();
        v.type("Monto", "");
        await v.submit();
        v.http.expectNone((r) => r.method === "PUT");
        expect(v.text()).toContain("Escribe un monto mayor que cero");
    });

    it("el botón evita doble envío mientras la petición está en vuelo", async () => {
        const v = await open();
        await v.submit();
        await v.submit();
        expect(v.http.match((r) => r.method === "PUT")).toHaveLength(1);
    });
});

describe("MovementFormPageComponent: edición, reglas del backend", () => {
    it("transferencia: conserva tipo y destino precargados y los envía", async () => {
        const v = await open({ state: base({ type: "TRANSFER", destinationAccountId: "a2", category: null }) });
        expect(v.types().find((t) => t.checked === "true")?.name).toBe("Transferencia");
        expect(v.control("Cuenta de destino").value).toBe("a2");
        await v.submit();
        const body = v.put().request.body as Record<string, unknown>;
        expect(body["type"]).toBe("TRANSFER");
        expect(body["destinationAccountId"]).toBe("a2");
        expect(body["category"]).toBeNull();
    });

    it("préstamo en efectivo: solo la descripción es editable, con la nota y el cuerpo intacto", async () => {
        const v = await open({ state: base({ cashLoan: { debtId: OTHER_ID } }) });
        expect(v.text()).toContain("Solo la descripción de un préstamo en efectivo se puede editar.");
        expect(v.control("Monto").disabled).toBe(true);
        expect(v.control("Fecha").disabled).toBe(true);
        expect(v.control("Descripción").disabled).toBe(false);
        expect(v.origins().every((r) => r.disabled)).toBe(true);
        expect(v.types().every((t) => t.disabled)).toBe(true);
        v.type("Descripción", "Préstamo a Rea");
        await v.submit();
        expect(v.put().request.body).toEqual({
            type: "EXPENSE",
            amountInCents: 125_050,
            accountId: "a1",
            description: "Préstamo a Rea",
            date: "2026-12-06T21:30:00.000Z",
            category: "GROCERIES",
            destinationAccountId: null,
            postedDate: null,
        });
    });

    it("con deudas por cobrar fija cuenta y tipo y advierte del monto mínimo", async () => {
        const v = await open({
            state: base({
                receivable: [
                    {
                        debtId: OTHER_ID,
                        contactName: "Rea",
                        amountInCents: 50_000,
                        remainingInCents: 50_000,
                        status: "ACTIVE",
                    },
                ],
            }),
        });
        expect(v.text()).toContain("un monto menor al ligado se rechaza");
        expect(v.origins().every((r) => r.disabled)).toBe(true);
        expect(
            v
                .types()
                .filter((t) => !t.disabled)
                .map((t) => t.name),
        ).toEqual(["Egreso"]);
        expect(v.control("Monto").disabled).toBe(false);
    });

    it("con pago recurrente el tipo se queda en Egreso pero la cuenta se puede cambiar", async () => {
        const v = await open({ state: base({ recurringPaymentId: OTHER_ID }) });
        expect(
            v
                .types()
                .filter((t) => !t.disabled)
                .map((t) => t.name),
        ).toEqual(["Egreso"]);
        expect(v.origins().some((r) => r.disabled)).toBe(false);
        expect(v.text()).toContain("El tipo se queda en egreso");
    });

    it("un cobro de deuda no se edita: pantalla de bloqueo con enlace y sin formulario", async () => {
        const v = await open({
            state: base({
                type: "INCOME",
                reimbursement: { debtId: OTHER_ID, collectionId: MOVEMENT_ID, kind: "EXPENSE" },
            }),
        });
        expect(v.text()).toContain("Este movimiento no se puede editar");
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.text()).toContain("Volver a movimientos");
    });

    it("con cambios sin guardar pide confirmación al salir", async () => {
        const v = await open();
        v.type("Descripción", "Distinto");
        await v.router.navigateByUrl("/movimientos");
        expect(v.confirm).toHaveBeenCalledOnce();
    });
});

describe("rutas de edición de movimientos", () => {
    it("la ruta de edición exige permiso de escritura y protege los cambios sin guardar", () => {
        const edit = routes.find((route) => route.path === ":movementId/editar");
        expect(edit?.canActivate).toEqual([writeAccessGuard]);
        expect(edit?.canDeactivate).toEqual([unsavedMovementChangesGuard]);
        expect(edit?.title).toBe("Editar movimiento · Zephyrus");
    });

    it("un lector que abre la edición vuelve a /cuentas", () => {
        TestBed.configureTestingModule({
            providers: [provideRouter([]), { provide: AuthService, useValue: { role: signal("READER") } }],
        });
        const result = TestBed.runInInjectionContext(() =>
            writeAccessGuard({} as unknown as ActivatedRouteSnapshot, {} as unknown as RouterStateSnapshot),
        );
        expect(result).toBeInstanceOf(UrlTree);
        expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe("/cuentas");
    });
});
