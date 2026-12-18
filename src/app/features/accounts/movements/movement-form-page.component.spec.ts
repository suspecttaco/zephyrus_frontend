import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ConfirmDialogService, NOW, SeenValues, TIME_ZONE, ToastService, setFormat } from "@app/shared";
import { query, queryButton, queryInput } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { MovementFormPageComponent } from "./movement-form-page.component";
import { unsavedMovementChangesGuard } from "./movements.guards";

const NOMINA = account({ id: "a1", name: "Nómina", balanceInCents: 150_000 });
const AHORRO = account({ id: "a2", name: "Ahorro", balanceInCents: 500_000 });
const ORO = creditAccount({ id: "a3", name: "Oro", availableCreditInCents: 80_000 });
const CARTERA = account({ id: "a4", name: "Cartera", type: "CASH", balanceInCents: 20_000 });

const ACCOUNTS_URL = "/api/v1/accounts";

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

const later = () => new Promise((resolve) => setTimeout(resolve, 20));

async function open(url: string, accounts: Account[] | "pending" | "error" = [NOMINA, AHORRO, ORO, CARTERA]) {
    const confirm = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                {
                    path: "movimientos/nuevo",
                    component: MovementFormPageComponent,
                    canDeactivate: [unsavedMovementChangesGuard],
                },
                { path: "cuentas/:id", children: [] },
                { path: "cuentas", children: [] },
                { path: "movimientos", children: [] },
                { path: "", pathMatch: "full", children: [] },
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
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const navigation = harness.navigateByUrl(url);
    await settle(harness.fixture);
    await navigation;
    if (accounts === "error") {
        http.expectOne(ACCOUNTS_URL).flush(
            { error: { code: "internal_server_error", message: "x" } },
            { status: 500, statusText: "e" },
        );
    } else if (accounts !== "pending") {
        http.expectOne(ACCOUNTS_URL).flush(accounts);
    }
    await settle(harness.fixture);
    return view(harness, http, confirm);
}

function view(harness: RouterTestingHarness, http: HttpTestingController, confirm: ReturnType<typeof vi.fn>) {
    const { fixture } = harness;
    const el = fixture.nativeElement as HTMLElement;
    const labelOf = (label: string) => {
        const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!found) {
            throw new Error(`Sin campo ${label}`);
        }
        return found;
    };
    const control = (label: string) => query(el, `#${labelOf(label).htmlFor}`);
    const radio = (group: string, name: string) => {
        const found = [...el.querySelectorAll(`[role='radiogroup'][aria-label='${group}'] [role='radio']`)].find(
            (r) => r.textContent.trim() === name,
        );
        if (!found) {
            throw new Error(`Sin opción ${name}`);
        }
        return found as HTMLButtonElement;
    };
    const origins = () => [...el.querySelectorAll<HTMLButtonElement>("zx-account-picker [role='radio']")];
    const view = {
        harness,
        http,
        confirm,
        fixture,
        el,
        router: TestBed.inject(Router),
        toasts: TestBed.inject(ToastService),
        control,
        has: (label: string) => [...el.querySelectorAll("label")].some((l) => l.textContent.trim() === label),
        labels: () => [...el.querySelectorAll("label")].map((l) => l.textContent.trim()),
        origins,
        checkedOrigin: () =>
            origins()
                .find((r) => r.getAttribute("aria-checked") === "true")
                ?.textContent.trim() ?? null,
        origin: (name: string) => {
            const found = origins().find((r) => r.textContent.includes(name));
            if (!found) {
                throw new Error(`Sin cuenta ${name}`);
            }
            return found;
        },
        submitButton: () => queryButton(el, "button[type='submit']"),
        text: () => el.textContent.replace(/\s+/g, " ").trim(),
        type(label: string, value: string) {
            const input = control(label) as HTMLInputElement;
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        choose(label: string, value: string) {
            const select = control(label) as HTMLSelectElement;
            select.value = value;
            select.dispatchEvent(new Event("change"));
            fixture.detectChanges();
        },
        pickType(name: string) {
            radio("Tipo de movimiento", name).click();
            fixture.detectChanges();
        },
        pickOrigin(name: string) {
            view.origin(name).click();
            fixture.detectChanges();
        },
        typeChecked: () =>
            [...el.querySelectorAll("[role='radiogroup'][aria-label='Tipo de movimiento'] [role='radio']")]
                .find((r) => r.getAttribute("aria-checked") === "true")
                ?.textContent.trim(),
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        errors: (label: string) => {
            const describedBy = control(label).getAttribute("aria-describedby") ?? "";
            return [...el.querySelectorAll("ul li")]
                .filter((li) => describedBy.split(" ").includes(li.parentElement?.id ?? "-"))
                .map((li) => li.textContent.replace("error", "").trim());
        },
        alert: () => el.querySelector("zx-alert .font-label")?.textContent.trim() ?? null,
        posts: () => http.match((r) => r.method === "POST"),
        post(): TestRequest {
            return http.expectOne((r) => r.method === "POST");
        },
        async fail(
            request: TestRequest,
            status: number,
            code: string,
            details: { field: string; message: string; availableInCents?: number }[] = [],
        ) {
            request.flush({ error: { code, message: "x", details } }, { status, statusText: "err" });
            await settle(fixture);
        },
    };
    return view;
}

type View = Awaited<ReturnType<typeof open>>;

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("MovementFormPageComponent: valores iniciales", () => {
    it("muestra los campos en orden con Egreso, fecha de hoy y sin categoría por defecto", async () => {
        const v = await open("/movimientos/nuevo");
        expect(v.labels()).toEqual(["Monto", "Descripción", "Categoría", "Fecha"]);
        expect(v.typeChecked()).toBe("Egreso");
        expect((v.control("Fecha") as HTMLInputElement).value).toBe("2026-12-06");
        expect((v.control("Categoría") as HTMLSelectElement).value).toBe("");
        expect((v.control("Categoría") as HTMLSelectElement).selectedOptions[0].textContent.trim()).toBe(
            "Sin categoría",
        );
        expect(v.checkedOrigin()).toBeNull();
        expect(query(v.el, "h1").textContent.trim()).toBe("Nuevo movimiento");
        expect(v.submitButton().textContent.trim()).toBe("Registrar egreso");
        expect(v.text()).toContain("Cuenta de origen");
    });

    it("el monto es un campo decimal con «$»", async () => {
        const v = await open("/movimientos/nuevo");
        expect((v.control("Monto") as HTMLInputElement).getAttribute("inputmode")).toBe("decimal");
        expect(v.el.querySelector("zx-money-field")?.textContent).toContain("$");
    });

    it("preselecciona la cuenta de `cuenta` y el tipo de `tipo`", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a2&tipo=TRANSFERENCIA");
        expect(v.checkedOrigin()).toContain("Ahorro");
        expect(v.typeChecked()).toBe("Transferencia");
        expect(v.has("Cuenta de destino")).toBe(true);
        expect(v.has("Categoría")).toBe(false);
        expect(v.submitButton().textContent.trim()).toBe("Registrar transferencia");
    });

    it("`tipo=INGRESO` abre en Ingreso", async () => {
        const v = await open("/movimientos/nuevo?tipo=INGRESO");
        expect(v.typeChecked()).toBe("Ingreso");
        expect(v.submitButton().textContent.trim()).toBe("Registrar ingreso");
    });

    it("una `cuenta` desconocida o ajena y un `tipo` inválido se ignoran sin error", async () => {
        const v = await open("/movimientos/nuevo?cuenta=ajena&tipo=OTRO");
        expect(v.checkedOrigin()).toBeNull();
        expect(v.typeChecked()).toBe("Egreso");
        expect(v.el.querySelector("zx-error-state")).toBeNull();
    });

    it("con una sola cuenta y sin `cuenta`, la cuenta única viene elegida", async () => {
        const v = await open("/movimientos/nuevo", [NOMINA]);
        expect(v.checkedOrigin()).toContain("Nómina");
    });

    it("en el primer pintado los campos exclusivos no se animan", async () => {
        const v = await open("/movimientos/nuevo");
        expect(query(v.el, "[data-testid='category-panel'] > div").className).toBe("zx-pane");
    });
});

describe("MovementFormPageComponent: campos por tipo", () => {
    it("Transferencia muestra el destino sin la cuenta de origen y oculta la categoría; Ingreso muestra categoría y oculta el destino", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.pickType("Transferencia");
        expect(v.has("Cuenta de destino")).toBe(true);
        expect(v.has("Categoría")).toBe(false);
        const options = [...(v.control("Cuenta de destino") as HTMLSelectElement).options].map((o) =>
            o.textContent.trim(),
        );
        expect(options).toEqual(["Elige una cuenta", "Ahorro", "Oro", "Cartera"]);
        v.pickType("Ingreso");
        expect(v.has("Cuenta de destino")).toBe(false);
        expect(v.has("Categoría")).toBe(true);
    });

    it("los campos que entran después de un cambio de tipo se animan con zx-pane-in-forward", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.pickType("Transferencia");
        await settle(v.fixture);
        expect(query(v.el, "[data-testid='destination-panel'] > div").className).toContain("zx-pane-in-forward");
    });

    it("el destino se limpia si queda igual a la nueva cuenta de origen", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1&tipo=TRANSFERENCIA");
        v.choose("Cuenta de destino", "a2");
        expect((v.control("Cuenta de destino") as HTMLSelectElement).value).toBe("a2");
        v.pickOrigin("Ahorro");
        await settle(v.fixture);
        expect((v.control("Cuenta de destino") as HTMLSelectElement).value).toBe("");
        const options = [...(v.control("Cuenta de destino") as HTMLSelectElement).options].map((o) =>
            o.textContent.trim(),
        );
        expect(options).not.toContain("Ahorro");
        expect(options).toContain("Nómina");
    });
});

describe("MovementFormPageComponent: validación en cliente", () => {
    it.each([
        ["vacío", ""],
        ["cero", "0"],
        ["texto", "abc"],
        ["tres decimales", "1,234.567"],
    ])("monto %s: mensaje en «Monto» y ninguna petición", async (_name, amount) => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", amount);
        await v.submit();
        expect(v.errors("Monto")).toEqual(["Escribe un monto mayor que cero, por ejemplo 1,250.50."]);
        expect(v.control("Monto").getAttribute("aria-invalid")).toBe("true");
        expect(v.posts()).toHaveLength(0);
    });

    it("sin cuenta de origen: mensaje junto a las tarjetas y el foco va a la tarjeta", async () => {
        const v = await open("/movimientos/nuevo");
        v.type("Monto", "100");
        await v.submit();
        expect(v.text()).toContain("Elige la cuenta de origen.");
        expect(v.posts()).toHaveLength(0);
        expect(document.activeElement).toBe(v.origins()[0]);
    });

    it("transferencia sin destino: «Elige la cuenta de destino.»", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1&tipo=TRANSFERENCIA");
        v.type("Monto", "100");
        await v.submit();
        expect(v.errors("Cuenta de destino")).toEqual(["Elige la cuenta de destino."]);
        expect(v.posts()).toHaveLength(0);
    });

    it("descripción de 1001 caracteres: mensaje y ninguna petición; 1000 sí pasa", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "100");
        v.type("Descripción", "a".repeat(1001));
        await v.submit();
        expect(v.errors("Descripción")).toEqual(["La descripción admite hasta 1000 caracteres."]);
        expect(v.posts()).toHaveLength(0);
        v.type("Descripción", "a".repeat(1000));
        await v.submit();
        expect(v.posts()).toHaveLength(1);
    });

    it("fecha vacía: «Escribe una fecha válida.»", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "100");
        v.type("Fecha", "");
        await v.submit();
        expect(v.errors("Fecha")).toEqual(["Escribe una fecha válida."]);
        expect(v.posts()).toHaveLength(0);
    });

    it("el foco va al primer campo inválido, en el orden de la pantalla", async () => {
        const v = await open("/movimientos/nuevo");
        v.type("Fecha", "");
        await v.submit();
        expect(document.activeElement).toBe(v.control("Monto"));
        v.type("Monto", "100");
        await v.submit();
        expect(document.activeElement).toBe(v.origins()[0]);
        v.pickOrigin("Nómina");
        await v.submit();
        expect(document.activeElement).toBe(v.control("Fecha"));
    });

    it("no valida saldo ni límite en el cliente: un monto enorme se envía", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "999,999.99");
        await v.submit();
        expect(v.post().request.body).toMatchObject({ amountInCents: 99_999_999 });
    });
});

describe("MovementFormPageComponent: envío", () => {
    it("egreso con categoría: cuerpo exacto en centavos y sin date si es hoy", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "1,234.50");
        v.type("Descripción", "Súper");
        v.choose("Categoría", "GROCERIES");
        await v.submit();
        const request = v.post();
        expect(request.request.url).toBe("/api/v1/accounts/a1/movements");
        expect(request.request.body).toEqual({
            type: "EXPENSE",
            amountInCents: 123_450,
            description: "Súper",
            category: "GROCERIES",
        });
    });

    it("ingreso sin categoría: sin clave category y descripción vacía como cadena vacía", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1&tipo=INGRESO");
        v.type("Monto", "50");
        await v.submit();
        const body = v.post().request.body as Record<string, unknown>;
        expect(body).toEqual({ type: "INCOME", amountInCents: 5000, description: "" });
        expect("category" in body).toBe(false);
    });

    it("transferencia: destino y sin categoría, aunque antes se hubiera elegido una", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.choose("Categoría", "RENT");
        v.pickType("Transferencia");
        v.choose("Cuenta de destino", "a2");
        v.type("Monto", "25.5");
        await v.submit();
        const request = v.post();
        expect(request.request.url).toBe("/api/v1/accounts/a1/movements");
        expect(request.request.body).toEqual({
            type: "TRANSFER",
            amountInCents: 2550,
            description: "",
            destinationAccountId: "a2",
        });
    });

    it("una fecha pasada viaja como mediodía con el desfase de la zona", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        v.type("Fecha", "2026-11-01");
        await v.submit();
        expect(v.post().request.body).toMatchObject({ date: "2026-11-01T12:00:00-06:00" });
    });

    it("dos pulsaciones seguidas envían un solo POST y el botón queda en carga", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        const form = query(v.el, "form") as HTMLFormElement;
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(v.fixture);
        expect(v.posts()).toHaveLength(1);
        expect(v.submitButton().getAttribute("aria-busy")).toBe("true");
        expect(v.submitButton().textContent).toContain("Registrando…");
    });

    it("201: avisa «Movimiento registrado.», navega al detalle del origen y la guarda no pregunta", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        v.post().flush({ id: "m1" }, { status: 201, statusText: "Created" });
        await settle(v.fixture);
        await later();
        expect(v.router.url).toBe("/cuentas/a1");
        expect(v.toasts.toasts().map((toast) => toast.message)).toContain("Movimiento registrado.");
        expect(v.confirm).not.toHaveBeenCalled();
    });

    it("tras un 201, recuerda las cifras previas del origen y del destino para resaltarlas en el detalle", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1&tipo=TRANSFERENCIA");
        v.choose("Cuenta de destino", "a3");
        v.type("Monto", "10");
        await v.submit();
        v.post().flush({ id: "m1" }, { status: 201, statusText: "Created" });
        await settle(v.fixture);
        const seen = TestBed.inject(SeenValues);
        expect(seen.get("a1:balance")).toBe(150_000);
        expect(seen.get("a3:balance")).toBe(ORO.balanceInCents);
        expect(seen.get("a3:available")).toBe(80_000);
        expect(seen.has("a2:balance")).toBe(false);
    });
});

describe("MovementFormPageComponent: errores de la API", () => {
    async function submitExpense(v: View, origin: string, amount = "5,000") {
        v.pickOrigin(origin);
        v.type("Monto", amount);
        v.type("Descripción", "Compra");
        await v.submit();
        return v.post();
    }

    const funds = (available?: number) => [
        {
            field: "amountInCents",
            message: "The amount exceeds the available balance.",
            ...(available === undefined ? {} : { availableInCents: available }),
        },
    ];

    it.each([
        ["débito", "Nómina", 150_000, "Saldo insuficiente en «Nómina». Disponible: $1,500.00."],
        ["efectivo", "Cartera", 20_000, "Saldo insuficiente en «Cartera». Disponible: $200.00."],
    ])(
        "409 insufficient_funds de egreso en %s: importe de la respuesta, campo «Monto» marcado y valores conservados",
        async (_name, origin, available, notice) => {
            const v = await open("/movimientos/nuevo");
            const request = await submitExpense(v, origin);
            await v.fail(request, 409, "insufficient_funds", funds(available));
            expect(v.alert()).toBe(notice);
            expect(v.errors("Monto")).toEqual(["El monto es mayor que el saldo disponible."]);
            expect(v.control("Monto").getAttribute("aria-invalid")).toBe("true");
            expect(document.activeElement).toBe(v.control("Monto"));
            expect((v.control("Monto") as HTMLInputElement).value).toBe("5,000");
            expect((v.control("Descripción") as HTMLInputElement).value).toBe("Compra");
            expect(v.checkedOrigin()).toContain(origin);
            expect(v.submitButton().hasAttribute("aria-busy")).toBe(false);
            expect(v.el.querySelector("zx-alert")?.classList.contains("zx-error-msg")).toBe(true);
        },
    );

    it("el importe del aviso es el de la respuesta, no el de la lista cargada", async () => {
        const v = await open("/movimientos/nuevo");
        const request = await submitExpense(v, "Nómina");
        await v.fail(request, 409, "insufficient_funds", funds(20_000));
        expect(v.alert()).toBe("Saldo insuficiente en «Nómina». Disponible: $200.00.");
        expect(v.alert()).not.toContain("$1,500.00");
    });

    it("409 credit_limit_exceeded de egreso en crédito: aviso de límite con el crédito de la respuesta", async () => {
        const v = await open("/movimientos/nuevo");
        const request = await submitExpense(v, "Oro");
        await v.fail(request, 409, "credit_limit_exceeded", funds(60_000));
        expect(v.alert()).toBe("Excede el límite de crédito de «Oro». Crédito disponible: $600.00.");
        expect(v.errors("Monto")).toEqual(["El monto es mayor que el crédito disponible."]);
    });

    it("409 credit_limit_exceeded de transferencia saliente de crédito: aviso de límite", async () => {
        const v = await open("/movimientos/nuevo?tipo=TRANSFERENCIA");
        v.pickOrigin("Oro");
        v.choose("Cuenta de destino", "a1");
        v.type("Monto", "5000");
        await v.submit();
        await v.fail(v.post(), 409, "credit_limit_exceeded", funds(80_000));
        expect(v.alert()).toBe("Excede el límite de crédito de «Oro». Crédito disponible: $800.00.");
        expect(v.errors("Monto")).toEqual(["El monto es mayor que el crédito disponible."]);
    });

    it("409 insufficient_funds de transferencia saliente de débito: aviso de saldo con el importe de la respuesta", async () => {
        const v = await open("/movimientos/nuevo?tipo=TRANSFERENCIA");
        v.pickOrigin("Nómina");
        v.choose("Cuenta de destino", "a2");
        v.type("Monto", "5000");
        await v.submit();
        await v.fail(v.post(), 409, "insufficient_funds", funds(20_000));
        expect(v.alert()).toBe("Saldo insuficiente en «Nómina». Disponible: $200.00.");
    });

    it("el código manda sobre el tipo de cuenta: límite con origen de débito y saldo con origen de crédito", async () => {
        const v = await open("/movimientos/nuevo");
        const first = await submitExpense(v, "Nómina");
        await v.fail(first, 409, "credit_limit_exceeded", funds(10_000));
        expect(v.alert()).toBe("Excede el límite de crédito de «Nómina». Crédito disponible: $100.00.");
        expect(v.errors("Monto")).toEqual(["El monto es mayor que el crédito disponible."]);
        v.http.expectOne(ACCOUNTS_URL).flush([NOMINA, AHORRO, ORO, CARTERA]);
        await settle(v.fixture);
        v.pickOrigin("Oro");
        v.type("Monto", "6,000");
        await v.submit();
        await v.fail(v.post(), 409, "insufficient_funds", funds(30_000));
        expect(v.alert()).toBe("Saldo insuficiente en «Oro». Disponible: $300.00.");
        expect(v.errors("Monto")).toEqual(["El monto es mayor que el saldo disponible."]);
    });

    it("availableInCents 0 se muestra como «$0.00»", async () => {
        const v = await open("/movimientos/nuevo");
        const request = await submitExpense(v, "Nómina");
        await v.fail(request, 409, "insufficient_funds", funds(0));
        expect(v.alert()).toBe("Saldo insuficiente en «Nómina». Disponible: $0.00.");
    });

    it.each([
        ["insufficient_funds", "Nómina", "Saldo insuficiente en «Nómina»."],
        ["credit_limit_exceeded", "Oro", "Excede el límite de crédito de «Oro»."],
    ])("409 %s sin details: aviso sin importe y «Monto» con su texto", async (code, origin, notice) => {
        const v = await open("/movimientos/nuevo");
        const request = await submitExpense(v, origin);
        await v.fail(request, 409, code);
        expect(v.alert()).toBe(notice);
        expect(v.errors("Monto")).toHaveLength(1);
    });

    it("409 de fondos con el origen ya ausente de la lista: aviso genérico del código y «Monto» con su texto", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 404, "not_found");
        v.http.expectOne(ACCOUNTS_URL).flush([AHORRO]);
        await settle(v.fixture);
        await v.submit();
        await v.fail(v.post(), 409, "insufficient_funds", funds(500));
        expect(v.alert()).toBe("El saldo de la cuenta no alcanza para esta operación.");
        expect(v.errors("Monto")).toEqual(["El monto es mayor que el saldo disponible."]);
    });

    it("409 conflict de egreso en débito: aviso genérico y «Monto» sin error (ya no es saldo)", async () => {
        const v = await open("/movimientos/nuevo");
        const request = await submitExpense(v, "Nómina");
        await v.fail(request, 409, "conflict");
        expect(v.alert()).toBe("La acción choca con el estado actual. Actualiza e inténtalo de nuevo.");
        expect(v.errors("Monto")).toEqual([]);
        expect(v.control("Monto").getAttribute("aria-invalid")).not.toBe("true");
        expect((v.control("Monto") as HTMLInputElement).value).toBe("5,000");
    });

    it("409 conflict de ingreso: texto genérico de conflicto y el campo «Monto» sin error", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1&tipo=INGRESO");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 409, "conflict");
        expect(v.alert()).toBe("La acción choca con el estado actual. Actualiza e inténtalo de nuevo.");
        expect(v.errors("Monto")).toEqual([]);
    });

    it.each([
        ["insufficient_funds", funds(1_000)],
        ["credit_limit_exceeded", funds(1_000)],
        ["conflict", []],
    ])(
        "tras un 409 %s vuelve a pedir GET /accounts y las tarjetas muestran el importe vigente con resalte",
        async (code, details) => {
            const v = await open("/movimientos/nuevo");
            const request = await submitExpense(v, "Nómina");
            await v.fail(request, 409, code, details);
            v.http
                .expectOne(ACCOUNTS_URL)
                .flush([account({ id: "a1", name: "Nómina", balanceInCents: 90_000 }), AHORRO, ORO, CARTERA]);
            await settle(v.fixture);
            const card = v.origin("Nómina");
            expect(card.textContent).toContain("$900.00");
            expect(card.querySelector("span.font-mono")?.classList.contains("zx-value-flash")).toBe(true);
        },
    );

    it("400 con details en amountInCents: el mensaje queda en «Monto» con foco", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 400, "invalid_request", [
            { field: "amountInCents", message: "Must be at least 1 value." },
        ]);
        expect(v.errors("Monto")).toEqual(["Escribe un monto mayor que cero, por ejemplo 1,250.50."]);
        expect(document.activeElement).toBe(v.control("Monto"));
    });

    it.each([
        [
            "description",
            "Descripción",
            "Must be at most 1000 characters.",
            "La descripción admite hasta 1000 caracteres.",
        ],
        ["date", "Fecha", "Invalid format.", "Escribe una fecha válida."],
    ])("400 con details en %s se enlaza al campo %s", async (field, label, message, expected) => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 400, "invalid_request", [{ field, message }]);
        expect(v.errors(label)).toEqual([expected]);
    });

    it("400 con details en destinationAccountId se enlaza al destino", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1&tipo=TRANSFERENCIA");
        v.choose("Cuenta de destino", "a2");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 400, "invalid_request", [{ field: "destinationAccountId", message: "Invalid format." }]);
        expect(v.errors("Cuenta de destino")).toEqual(["Elige la cuenta de destino."]);
    });

    const DESTINATION_PHRASE = "The destination account is not valid for this movement.";
    const CATEGORY_PHRASE = "A transfer cannot have a category.";

    async function transferWith400(details: { field: string; message: string }[]) {
        const v = await open("/movimientos/nuevo?cuenta=a1&tipo=TRANSFERENCIA");
        v.choose("Cuenta de destino", "a2");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 400, "invalid_request", details);
        return v;
    }

    it("400 destinationAccountId en una transferencia: error bajo «Cuenta de destino», aria-invalid y foco", async () => {
        const v = await transferWith400([{ field: "destinationAccountId", message: DESTINATION_PHRASE }]);
        expect(v.errors("Cuenta de destino")).toEqual(["Elige una cuenta de destino distinta de la de origen."]);
        expect(v.control("Cuenta de destino").getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(v.control("Cuenta de destino"));
        expect(v.alert()).toBeNull();
        expect(v.submitButton().hasAttribute("aria-busy")).toBe(false);
        v.http.expectNone(ACCOUNTS_URL);
    });

    it("400 category en una transferencia (campo oculto): el texto traducido va al aviso sin error enlazado", async () => {
        const v = await transferWith400([{ field: "category", message: CATEGORY_PHRASE }]);
        expect(v.alert()).toBe("Una transferencia no puede llevar categoría.");
        expect(v.has("Categoría")).toBe(false);
        expect(v.el.querySelectorAll("[aria-invalid='true']")).toHaveLength(0);
        expect((v.control("Monto") as HTMLInputElement).value).toBe("10");
        expect((v.control("Cuenta de destino") as HTMLSelectElement).value).toBe("a2");
        expect(v.submitButton().hasAttribute("aria-busy")).toBe(false);
        v.http.expectNone(ACCOUNTS_URL);
    });

    it.each([["EGRESO"], ["INGRESO"]])(
        "400 destinationAccountId en %s (campo oculto): aviso con el texto traducido",
        async (type) => {
            const v = await open(`/movimientos/nuevo?cuenta=a1&tipo=${type}`);
            v.type("Monto", "10");
            await v.submit();
            await v.fail(v.post(), 400, "invalid_request", [
                { field: "destinationAccountId", message: DESTINATION_PHRASE },
            ]);
            expect(v.alert()).toBe("La cuenta de destino no es válida para este movimiento.");
            expect(v.has("Cuenta de destino")).toBe(false);
            expect(v.el.querySelectorAll("[aria-invalid='true']")).toHaveLength(0);
            expect((v.control("Monto") as HTMLInputElement).value).toBe("10");
            v.http.expectNone(ACCOUNTS_URL);
        },
    );

    it("400 con ambos campos a la vez en una transferencia: el destino visible va a su campo y la categoría al aviso", async () => {
        const v = await transferWith400([
            { field: "destinationAccountId", message: DESTINATION_PHRASE },
            { field: "category", message: CATEGORY_PHRASE },
        ]);
        expect(v.errors("Cuenta de destino")).toEqual(["Elige una cuenta de destino distinta de la de origen."]);
        expect(v.alert()).toBe("Una transferencia no puede llevar categoría.");
    });

    it("400 con un campo desconocido: aviso general y ningún error enlazado", async () => {
        const v = await transferWith400([{ field: "otroCampo", message: "Invalid value." }]);
        expect(v.alert()).toBe("Revisa los datos e inténtalo de nuevo.");
        expect(v.el.querySelectorAll("[aria-invalid='true']")).toHaveLength(0);
    });

    it("400 sin campo conocido: aviso «Revisa los datos e inténtalo de nuevo.» y valores conservados", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 400, "invalid_request");
        expect(v.alert()).toBe("Revisa los datos e inténtalo de nuevo.");
        expect((v.control("Monto") as HTMLInputElement).value).toBe("10");
    });

    it("404: «La cuenta ya no existe.» y refresca las cuentas", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 404, "not_found");
        expect(v.alert()).toBe("La cuenta ya no existe.");
        v.http.expectOne(ACCOUNTS_URL).flush([AHORRO]);
        await settle(v.fixture);
        expect(v.origins()).toHaveLength(1);
    });

    it("403: «No tienes permiso para hacer esto.»", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 403, "forbidden");
        expect(v.alert()).toBe("No tienes permiso para hacer esto.");
        expect((v.control("Monto") as HTMLInputElement).value).toBe("10");
    });

    it("red caída: mensaje de conexión, valores conservados y botón disponible", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        v.post().error(new ProgressEvent("error"));
        await settle(v.fixture);
        expect(v.alert()).toBe("No hay conexión con el servidor. Revisa tu red.");
        expect((v.control("Monto") as HTMLInputElement).value).toBe("10");
        expect(v.submitButton().hasAttribute("aria-busy")).toBe(false);
    });

    it("un error 500 muestra el mensaje general", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        await v.submit();
        await v.fail(v.post(), 500, "internal_server_error");
        expect(v.alert()).toBe("Algo salió mal de nuestro lado. Inténtalo más tarde.");
    });

    it("tras corregir el monto se puede reenviar", async () => {
        const v = await open("/movimientos/nuevo");
        const request = await submitExpense(v, "Nómina");
        await v.fail(request, 409, "conflict");
        v.http.expectOne(ACCOUNTS_URL).flush([NOMINA, AHORRO, ORO, CARTERA]);
        v.type("Monto", "100");
        await v.submit();
        expect(v.posts()).toHaveLength(1);
    });
});

describe("MovementFormPageComponent: estados de cuentas", () => {
    it("mientras cargan las cuentas muestra el esqueleto y ningún formulario", async () => {
        const v = await open("/movimientos/nuevo", "pending");
        expect(v.el.querySelector("zx-skeleton")).not.toBeNull();
        expect(v.el.querySelector("form")).toBeNull();
        v.http.expectOne(ACCOUNTS_URL);
    });

    it("con error muestra «Reintentar» sin formulario y el reintento carga las cuentas", async () => {
        const v = await open("/movimientos/nuevo", "error");
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("Reintentar");
        expect(v.el.querySelector("form")).toBeNull();
        queryButton(state, "button").click();
        await settle(v.fixture);
        v.http.expectOne(ACCOUNTS_URL).flush([NOMINA, AHORRO]);
        await settle(v.fixture);
        expect(v.el.querySelector("form")).not.toBeNull();
        expect(v.el.querySelector("zx-error-state")).toBeNull();
    });

    it("sin cuentas: «Primero crea una cuenta» con enlace a /cuentas/nueva", async () => {
        const v = await open("/movimientos/nuevo", []);
        const empty = query(v.el, "zx-empty-state");
        expect(empty.textContent).toContain("Primero crea una cuenta");
        expect(empty.querySelector("a")?.getAttribute("href")).toBe("/cuentas/nueva");
        expect(v.el.querySelector("form")).toBeNull();
    });

    it("con una sola cuenta «Transferencia» queda deshabilitada y se explica por qué", async () => {
        const v = await open("/movimientos/nuevo?tipo=TRANSFERENCIA", [NOMINA]);
        const transfer = [...v.el.querySelectorAll("[role='radiogroup'] [role='radio']")].find(
            (r) => r.textContent.trim() === "Transferencia",
        ) as HTMLButtonElement;
        expect(transfer.disabled).toBe(true);
        expect(v.text()).toContain("Necesitas al menos dos cuentas para transferir.");
        expect(v.typeChecked()).toBe("Egreso");
    });

    it("con dos o más cuentas no aparece la nota y «Transferencia» está habilitada", async () => {
        const v = await open("/movimientos/nuevo");
        expect(v.text()).not.toContain("Necesitas al menos dos cuentas");
        expect(
            (
                [...v.el.querySelectorAll("[role='radiogroup'] [role='radio']")].find(
                    (r) => r.textContent.trim() === "Transferencia",
                ) as HTMLButtonElement
            ).disabled,
        ).toBe(false);
    });
});

describe("MovementFormPageComponent: cambios sin guardar", () => {
    it("sin cambios (aunque tipo, cuenta y fecha vengan precargados) no pregunta al salir", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1&tipo=INGRESO");
        await v.harness.navigateByUrl("/cuentas");
        expect(v.confirm).not.toHaveBeenCalled();
        expect(v.router.url).toBe("/cuentas");
    });

    it("con cambios abre la confirmación con sus textos y respeta la respuesta", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        v.type("Monto", "10");
        v.confirm.mockResolvedValueOnce(false);
        await v.harness.navigateByUrl("/cuentas");
        expect(v.confirm).toHaveBeenCalledExactlyOnceWith({
            title: "¿Descartar el movimiento?",
            message: "Los datos del movimiento no se han guardado.",
            confirmLabel: "Descartar",
            cancelLabel: "Seguir editando",
            destructive: true,
        });
        expect(v.router.url).toBe("/movimientos/nuevo?cuenta=a1");
        await v.harness.navigateByUrl("/cuentas");
        expect(v.router.url).toBe("/cuentas");
    });

    it("«Cancelar» vuelve al detalle de la cuenta de `cuenta`, o a /cuentas sin ella", async () => {
        const withAccount = await open("/movimientos/nuevo?cuenta=a1");
        const cancel = [...withAccount.el.querySelectorAll("a")].find((a) => a.textContent.trim() === "Cancelar");
        expect(cancel?.getAttribute("href")).toBe("/cuentas/a1");
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        const without = await open("/movimientos/nuevo");
        const plain = [...without.el.querySelectorAll("a")].find((a) => a.textContent.trim() === "Cancelar");
        expect(plain?.getAttribute("href")).toBe("/cuentas");
    });
});

describe("MovementFormPageComponent: accesibilidad y diseño", () => {
    it("todos los controles tienen etiqueta y el botón de envío es un submit de 44 px", async () => {
        const v = await open("/movimientos/nuevo");
        for (const label of ["Monto", "Descripción", "Categoría", "Fecha"]) {
            expect(
                queryInput(
                    v.el,
                    `#${[...v.el.querySelectorAll("label")].find((l) => l.textContent.trim() === label)?.htmlFor ?? "-"}`,
                ),
            ).toBeTruthy();
        }
        expect(v.el.querySelector("[role='radiogroup'][aria-label='Tipo de movimiento']")).not.toBeNull();
        expect(v.submitButton().className).toContain("min-h-11");
    });

    it("el monto tiene el tamaño grande", async () => {
        const v = await open("/movimientos/nuevo");
        expect(v.control("Monto").className).toContain("text-title-lg!");
    });
});

describe("MovementFormPageComponent: origen del alta", () => {
    const cancelHref = (v: Awaited<ReturnType<typeof open>>) =>
        [...v.el.querySelectorAll("a")].find((a) => a.textContent.trim() === "Cancelar")?.getAttribute("href");

    it("sin `origen` el comportamiento de F5 no cambia: cancelar y éxito vuelven a la cuenta", async () => {
        const v = await open("/movimientos/nuevo?cuenta=a1");
        expect(cancelHref(v)).toBe("/cuentas/a1");
        v.type("Monto", "10");
        await v.submit();
        v.post().flush({ id: "m1" }, { status: 201, statusText: "Created" });
        await settle(v.fixture);
        await later();
        expect(v.router.url).toBe("/cuentas/a1");
    });

    it("`origen=inicio`: «Cancelar» apunta a / y el éxito navega a / con replaceUrl", async () => {
        const v = await open("/movimientos/nuevo?origen=inicio");
        expect(cancelHref(v)).toBe("/");
        v.type("Monto", "10");
        v.pickOrigin("Nómina");
        await v.submit();
        v.post().flush({ id: "m1" }, { status: 201, statusText: "Created" });
        await settle(v.fixture);
        await later();
        expect(v.router.url).toBe("/");
        expect(v.toasts.toasts().map((toast) => toast.message)).toContain("Movimiento registrado.");
        expect(v.confirm).not.toHaveBeenCalled();
    });

    it("`origen=movimientos` sin filtros vuelve a /movimientos", async () => {
        const v = await open("/movimientos/nuevo?origen=movimientos&cuenta=a1");
        expect(cancelHref(v)).toBe("/movimientos");
        v.type("Monto", "10");
        await v.submit();
        v.post().flush({ id: "m1" }, { status: 201, statusText: "Created" });
        await settle(v.fixture);
        await later();
        expect(v.router.url).toBe("/movimientos");
    });

    it("`origen=movimientos` con `volver` restaura los filtros al cancelar y al guardar", async () => {
        const volver = encodeURIComponent("tipo=EGRESO&pagina=2&q=luz");
        const v = await open(`/movimientos/nuevo?origen=movimientos&volver=${volver}&cuenta=a1`);
        expect(cancelHref(v)).toBe("/movimientos?tipo=EGRESO&pagina=2&q=luz");
        v.type("Monto", "10");
        await v.submit();
        v.post().flush({ id: "m1" }, { status: 201, statusText: "Created" });
        await settle(v.fixture);
        await later();
        expect(v.router.url).toBe("/movimientos?tipo=EGRESO&pagina=2&q=luz");
    });

    it("un `origen` desconocido o externo se ignora y se usa el comportamiento de F5", async () => {
        const v = await open("/movimientos/nuevo?origen=https://malo.example&cuenta=a1");
        expect(cancelHref(v)).toBe("/cuentas/a1");
    });

    it("el `tipo` del formulario no choca con el `tipo` de los filtros anidados", async () => {
        const volver = encodeURIComponent("tipo=EGRESO");
        const v = await open(`/movimientos/nuevo?origen=movimientos&volver=${volver}&tipo=TRANSFERENCIA&cuenta=a1`);
        expect(v.typeChecked()).toBe("Transferencia");
        expect(cancelHref(v)).toBe("/movimientos?tipo=EGRESO");
    });

    it("con cambios sin guardar, salir con «Cancelar» sigue preguntando", async () => {
        const v = await open("/movimientos/nuevo?origen=inicio&cuenta=a1");
        v.type("Monto", "10");
        v.confirm.mockResolvedValueOnce(false);
        await v.harness.navigateByUrl("/");
        expect(v.confirm).toHaveBeenCalledTimes(1);
        expect(v.router.url).toContain("/movimientos/nuevo");
    });
});

describe("MovementFormPageComponent: línea de deuda por cobrar", () => {
    it("un egreso nuevo ofrece registrarlo como deuda con enlace a origen=gasto", async () => {
        const v = await open("/movimientos/nuevo");
        const link = v.el.querySelector<HTMLAnchorElement>("[data-testid='register-debt-link']");
        expect(link?.getAttribute("href")).toBe("/personas/deudas/nueva?origen=gasto");
        expect(v.el.querySelector("[data-testid='register-debt-line']")?.textContent.replace(/\s+/g, " ")).toContain(
            "¿Lo pagaste por otra persona? Regístralo como deuda por cobrar.",
        );
    });

    it("un ingreso nuevo no muestra la línea", async () => {
        const v = await open("/movimientos/nuevo?tipo=INGRESO");
        expect(v.el.querySelector("[data-testid='register-debt-line']")).toBeNull();
    });
});

describe("MovementFormPageComponent: formato regional (R10, R13)", () => {
    it("el mismo monto envía el mismo amountInCents con es-MX/MXN y con en-US/USD", async () => {
        const mx = await open("/movimientos/nuevo?cuenta=a1");
        mx.type("Monto", "100");
        await mx.submit();
        const mxBody = mx.post().request.body as { amountInCents: number };
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        setFormat({ locale: "en-US", currency: "USD" });
        const us = await open("/movimientos/nuevo?cuenta=a1");
        us.type("Monto", "100");
        await us.submit();
        const usBody = us.post().request.body as { amountInCents: number };
        expect(mxBody.amountInCents).toBe(10_000);
        expect(usBody.amountInCents).toBe(10_000);
    });

    it("con es-ES, «1.250,50» envía 125050 y «1,250.50» muestra el error con el ejemplo del locale", async () => {
        setFormat({ locale: "es-ES", currency: "EUR" });
        const ok = await open("/movimientos/nuevo?cuenta=a1");
        ok.type("Monto", "1.250,50");
        await ok.submit();
        expect((ok.post().request.body as { amountInCents: number }).amountInCents).toBe(125_050);
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        setFormat({ locale: "es-ES", currency: "EUR" });
        const bad = await open("/movimientos/nuevo?cuenta=a1");
        bad.type("Monto", "1,250.50");
        await bad.submit();
        expect(bad.text()).toContain("por ejemplo 1.250,50.");
        expect(bad.text()).not.toContain("por ejemplo 1,250.50.");
    });

    it("el campo de monto escribe el prefijo y el marcador de la preferencia", async () => {
        setFormat({ locale: "es-ES", currency: "EUR" });
        const v = await open("/movimientos/nuevo?cuenta=a1");
        const input = v.control("Monto") as HTMLInputElement;
        expect(input.getAttribute("placeholder")).toBe("0,00");
        expect(v.el.querySelector("zx-money-field span[aria-hidden='true']")?.textContent).toBe("€");
    });
});
