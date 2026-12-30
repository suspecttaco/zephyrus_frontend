import { realCategories } from "@app/testing/categories-stub";
import { category, categoryList, ownCategoryId, personalCategories } from "@app/core/categories/categories-testing";
import { silenceCategories } from "@app/testing/categories-stub";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { convertToParamMap, provideRouter, Router } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ModalSession, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton, spacedText } from "@app/testing/dom";
import { account, creditAccount } from "../account-fixtures";
import type { Account } from "../account-model";
import { movement, MOVEMENT_ID, OTHER_ID } from "./movement-fixtures";
import type { Movement } from "./movement-model";
import { MovementFormDialogComponent } from "./movement-form-dialog.component";

const NOMINA = account({ id: "a1", name: "Nómina", balanceInCents: 150_000 });
const AHORRO = account({ id: "a2", name: "Ahorro", balanceInCents: 500_000 });
const ORO = creditAccount({ id: "a3", name: "Oro", availableCreditInCents: 80_000 });
const CARTERA = account({ id: "a4", name: "Cartera", type: "CASH", balanceInCents: 20_000 });
const ALL = [NOMINA, AHORRO, ORO, CARTERA];

const API = "/api/v1";
const ACCOUNTS_URL = `${API}/cuentas`;
const MOVEMENT_URL = `${API}/cuentas/a1/movimientos/${MOVEMENT_ID}`;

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
    for (let i = 0; i < 14; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

interface Options {
    params?: Record<string, string>;
    mobile?: boolean;
    accounts?: Account[] | "error" | "pending";
    found?: Movement | "missing" | "error";
}

async function open({ params = {}, mobile = false, accounts = ALL, found }: Options = {}) {
    const requestClose = vi.fn().mockResolvedValue(undefined);
    const complete = vi.fn().mockResolvedValue(undefined);
    const session = new ModalSession(convertToParamMap(params), "2xl", "t", "d", { requestClose, complete });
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
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const fixture = TestBed.createComponent(MovementFormDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const el = fixture.nativeElement as HTMLElement;
    const fail = (status: number, code: string, details: unknown[] = []) => ({
        body: { error: { code, message: "x", details } },
        init: { status, statusText: "err" },
    });
    if (found !== undefined) {
        const request = http.expectOne({ method: "GET", url: MOVEMENT_URL });
        if (found === "missing") {
            request.flush(fail(404, "not_found").body, fail(404, "not_found").init);
        } else if (found === "error") {
            request.flush(fail(500, "internal_server_error").body, fail(500, "internal_server_error").init);
        } else {
            request.flush(found);
        }
    }
    if (accounts === "error") {
        const err = fail(500, "internal_server_error");
        http.expectOne({ method: "GET", url: ACCOUNTS_URL }).flush(err.body, err.init);
    } else if (accounts !== "pending") {
        http.expectOne({ method: "GET", url: ACCOUNTS_URL }).flush(accounts);
    }
    await settle(fixture);

    const labelOf = (label: string) => {
        const found = [...el.querySelectorAll("label")].find((l) => l.textContent.trim() === label);
        if (!found) {
            throw new Error(`Sin campo ${label}`);
        }
        return found;
    };
    const control = (label: string) => query(el, `#${labelOf(label).htmlFor}`) as HTMLInputElement & HTMLSelectElement;
    const types = () =>
        [...el.querySelectorAll<HTMLButtonElement>("[role='radiogroup'][aria-label='Tipo de movimiento'] button")].map(
            (b) => ({
                name: b.textContent.trim(),
                disabled: b.disabled,
                checked: b.getAttribute("aria-checked") === "true",
            }),
        );
    const groupOf = (label: string) =>
        [...el.querySelectorAll("zx-account-choice-group")].find(
            (g) => g.querySelector("span")?.textContent.trim() === label,
        );
    const radiosOf = (label: string) => [
        ...(groupOf(label)?.querySelectorAll<HTMLButtonElement>("[role='radio']") ?? []),
    ];
    const originLabel = () => (mobile ? "Cuenta" : "Cuenta de origen");
    const origins = () => radiosOf(originLabel());
    const destinations = () => radiosOf("Cuenta de destino");
    const view = {
        fixture,
        http,
        el,
        session,
        requestClose,
        complete,
        control,
        types,
        origins,
        destinations,
        lockedOrigin: () => groupOf(originLabel())?.querySelector("[data-testid='locked-account']") ?? null,
        lockedText: () => {
            const locked = groupOf(originLabel())?.querySelector("[data-testid='locked-account']");
            return locked ? spacedText(locked) : null;
        },
        pickDestination(name: string) {
            destinations()
                .find((r) => r.textContent.includes(name))
                ?.click();
            fixture.detectChanges();
        },
        checkedDestination: () =>
            destinations().find((r) => r.getAttribute("aria-checked") === "true")?.textContent ?? null,
        destinationErrors: () =>
            [...(groupOf("Cuenta de destino")?.querySelectorAll("ul li") ?? [])].map((li) =>
                li.textContent.replace("error", "").trim(),
            ),
        has: (label: string) => [...el.querySelectorAll("label, span")].some((l) => l.textContent.trim() === label),
        text: () => el.textContent.replace(/\s+/g, " ").trim(),
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        submitButton: () => queryButton(el, "button[type='submit']"),
        checkedOrigin: () => origins().find((r) => r.getAttribute("aria-checked") === "true")?.textContent ?? null,
        checkedType: () => types().find((t) => t.checked)?.name,
        type(label: string, value: string) {
            const input = control(label);
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        choose(label: string, value: string) {
            const select = control(label);
            select.value = value;
            select.dispatchEvent(new Event("change"));
            fixture.detectChanges();
        },
        pickType(name: string) {
            [...el.querySelectorAll<HTMLButtonElement>("[role='radiogroup'][aria-label='Tipo de movimiento'] button")]
                .find((b) => b.textContent.trim() === name)
                ?.click();
            fixture.detectChanges();
        },
        pickOrigin(name: string) {
            origins()
                .find((r) => r.textContent.includes(name))
                ?.click();
            fixture.detectChanges();
        },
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
        formError: () => {
            const alert = el.querySelector("[data-testid='form-error-panel'] zx-alert");
            return alert === null ? null : spacedText(alert);
        },
        retry: () => queryButton(el, "zx-error-state button"),
        posts: () => http.match((r) => r.method === "POST"),
        post: (): TestRequest => http.expectOne((r) => r.method === "POST"),
        put: (): TestRequest => http.expectOne((r) => r.method === "PUT"),
        async flush(request: TestRequest, body: unknown) {
            request.flush(body as object);
            await settle(fixture);
        },
        async fail(request: TestRequest, status: number, code: string, details: object[] = []) {
            const err = fail(status, code, details);
            request.flush(err.body, err.init);
            await settle(fixture);
        },
    };
    return view;
}

type View = Awaited<ReturnType<typeof open>>;

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("MovementFormDialogComponent: nuevo movimiento, escritorio", () => {
    it("muestra el título y el subtítulo del diseño en el marco del modal", async () => {
        const v = await open();
        expect(query(v.el, "h2").textContent.trim()).toBe("Nuevo movimiento");
        expect(query(v.el, "#d").textContent.trim()).toBe(
            "Registra un ingreso, un egreso o una transferencia entre tus cuentas.",
        );
    });

    it("los campos van en el orden del diseño con sus textos y marcadores", async () => {
        const v = await open();
        const order = ["Tipo de movimiento", "Monto", "Descripción", "Cuenta de origen", "Categoría", "Fecha"].map(
            (label) => v.text().indexOf(label),
        );
        expect(order.every((position) => position >= 0)).toBe(true);
        expect(order).toEqual([...order].sort((a, b) => a - b));
        expect([...v.el.querySelectorAll("label")].map((l) => l.textContent.trim())).toEqual([
            "Monto",
            "Descripción",
            "Categoría",
            "Fecha",
        ]);
        expect(v.control("Monto").getAttribute("placeholder")).toBe("0.00");
        expect(v.control("Descripción").getAttribute("placeholder")).toBe("Ej. Supermercado, nómina");
        expect(v.text()).toContain("Opcional.");
        expect(v.control("Fecha").value).toBe("2026-12-06");
        expect(v.control("Categoría").value).toBe("");
        expect(v.checkedType()).toBe("Egreso");
        expect(v.types().map((t) => t.name)).toEqual(["Ingreso", "Egreso", "Transferencia"]);
    });

    it("cada cuenta es una opción con icono, nombre, tipo con «Saldo» o «Disponible» e importe", async () => {
        const v = await open();
        const tiles = v.origins().map((tile) => spacedText(tile));
        expect(tiles).toEqual([
            "Nómina Débito · Saldo $1,500.00",
            "Ahorro Débito · Saldo $5,000.00",
            "Oro Crédito · Disponible $800.00",
            "Cartera Efectivo · Saldo $200.00",
        ]);
        expect(
            v.el.querySelector("zx-account-choice-group [role='radiogroup']")?.classList.contains("sm:grid-cols-3"),
        ).toBe(true);
        expect(v.origins()[0].classList.contains("p-gutter-sm")).toBe(true);
    });

    it("Egreso nuevo ofrece registrarlo como deuda con el enlace al modal de deuda personal", async () => {
        const v = await open();
        const line = query(v.el, "[data-testid='register-debt-line']");
        expect(spacedText(line)).toBe("¿Lo pagaste por otra persona? Regístralo como deuda por cobrar.");
        const link = query(v.el, "[data-testid='register-debt-link']");
        expect(link.getAttribute("href")).toBe("/(modal:deuda-personal/nueva;origen=gasto)");
        expect(link.classList.contains("underline")).toBe(true);
    });

    it("«Regístralo como deuda» sustituye este modal por el de deuda personal con `origen=gasto`", async () => {
        const v = await open();
        const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
        query(v.el, "[data-testid='register-debt-link']").click();
        expect(navigate).toHaveBeenCalledExactlyOnceWith(
            [{ outlets: { modal: ["deuda-personal", "nueva", { origen: "gasto" }] } }],
            { queryParamsHandling: "preserve", replaceUrl: true },
        );
    });

    it("un ingreso no muestra la línea de deuda y el pie cambia con el tipo", async () => {
        const v = await open();
        expect(v.submitButton().textContent.trim()).toBe("Registrar egreso");
        v.pickType("Ingreso");
        await settle(v.fixture);
        expect(v.el.querySelector("[data-testid='register-debt-line']")).toBeNull();
        expect(v.submitButton().textContent.trim()).toBe("Registrar ingreso");
        v.pickType("Transferencia");
        expect(v.submitButton().textContent.trim()).toBe("Registrar transferencia");
    });

    it("el pie lleva «Cancelar» y la acción en píldoras de 44 px y «Cancelar» pide cerrar el modal", async () => {
        const v = await open();
        const footer = query(v.el, "footer");
        const [cancel, submit] = [...footer.querySelectorAll("button")];
        expect(cancel.textContent.trim()).toBe("Cancelar");
        for (const button of [cancel, submit]) {
            expect(button.classList.contains("min-h-11")).toBe(true);
            expect(button.classList.contains("rounded-full!")).toBe(true);
        }
        cancel.click();
        expect(v.requestClose).toHaveBeenCalledOnce();
    });

    it("el monto es un campo decimal con «$» y no está en tamaño grande en escritorio", async () => {
        const v = await open();
        expect(v.control("Monto").getAttribute("inputmode")).toBe("decimal");
        expect(v.control("Monto").classList.contains("text-title-lg!")).toBe(false);
        expect(v.text()).toContain("$");
    });
});

describe("MovementFormDialogComponent: nuevo movimiento, móvil (hoja inferior)", () => {
    it("usa las etiquetas móviles: «Tipo», «Cuenta» y el placeholder de la descripción, sin «Opcional.»", async () => {
        const v = await open({ mobile: true });
        expect(v.has("Tipo")).toBe(true);
        expect(v.has("Tipo de movimiento")).toBe(false);
        expect(v.has("Cuenta")).toBe(true);
        expect(v.has("Cuenta de origen")).toBe(false);
        expect(v.control("Descripción").getAttribute("placeholder")).toBe("Ej. Súper semanal, Cena con amigos");
        expect(v.text()).not.toContain("Opcional.");
        expect(v.el.querySelector("[data-testid='register-debt-line']")).toBeNull();
    });

    it("el grupo de tipos conserva su nombre accesible y sus botones usan label-md", async () => {
        const v = await open({ mobile: true });
        const group = query(v.el, "[role='radiogroup'][aria-label='Tipo de movimiento']");
        expect(group.querySelectorAll("button")).toHaveLength(3);
        expect(group.querySelector("button")?.classList.contains("text-label-md")).toBe(true);
    });

    it("las cuentas van en dos columnas con nombre e importe y sin leyenda de tipo", async () => {
        const v = await open({ mobile: true });
        expect(query(v.el, "zx-account-choice-group [role='radiogroup']").classList.contains("grid-cols-2")).toBe(true);
        expect(v.origins().map((tile) => spacedText(tile))).toEqual([
            "Nómina $1,500.00",
            "Ahorro $5,000.00",
            "Oro $800.00",
            "Cartera $200.00",
        ]);
        expect(v.origins()[0].classList.contains("min-h-11")).toBe(true);
    });

    it("el monto es el campo grande y el pie reparte «Cancelar» y la acción a partes iguales", async () => {
        const v = await open({ mobile: true });
        expect(v.control("Monto").classList.contains("text-title-lg!")).toBe(true);
        const buttons = [...query(v.el, "footer").querySelectorAll("button")];
        expect(buttons.map((b) => b.classList.contains("max-sm:flex-1"))).toEqual([true, true]);
    });

    it("la hoja se ajusta al contenido y sigue el cambio de alto al elegir Transferencia", async () => {
        let natural = 0;
        const callbacks: (() => void)[] = [];
        vi.stubGlobal(
            "ResizeObserver",
            class {
                constructor(callback: () => void) {
                    callbacks.push(callback);
                }
                observe() {
                    return undefined;
                }
                disconnect() {
                    return undefined;
                }
            },
        );
        vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
            if (this.tagName === "HEADER" || this.tagName === "FOOTER") {
                return 50;
            }
            return this.parentElement?.classList.contains("overflow-y-auto") === true ? natural : 0;
        });
        natural = 100;
        const v = await open({ mobile: true });
        const frame = query(v.el, "zx-modal-frame");
        for (const callback of callbacks) {
            callback();
        }
        v.fixture.detectChanges();
        expect(frame.classList.contains("zx-sheet-fit")).toBe(true);
        const before = Number.parseFloat(frame.style.height);
        v.pickType("Transferencia");
        natural = 160;
        for (const callback of callbacks) {
            callback();
        }
        v.fixture.detectChanges();
        expect(Number.parseFloat(frame.style.height) - before).toBe(60);
    });
});

describe("MovementFormDialogComponent: valores iniciales", () => {
    it("preselecciona la cuenta de `cuenta` y el tipo de `tipo`", async () => {
        const v = await open({ params: { cuenta: "a2", tipo: "TRANSFERENCIA" } });
        expect(v.checkedOrigin()).toContain("Ahorro");
        expect(v.checkedType()).toBe("Transferencia");
    });

    it("`tipo=INGRESO` abre en Ingreso", async () => {
        const v = await open({ params: { tipo: "INGRESO" } });
        expect(v.checkedType()).toBe("Ingreso");
    });

    it("una `cuenta` desconocida y un `tipo` inválido se ignoran sin error", async () => {
        const v = await open({ params: { cuenta: "nope", tipo: "XX" } });
        expect(v.checkedOrigin()).toBeNull();
        expect(v.checkedType()).toBe("Egreso");
    });

    it("con una sola cuenta y sin `cuenta`, la cuenta única viene elegida y Transferencia se deshabilita con su nota", async () => {
        const v = await open({ accounts: [NOMINA], params: { tipo: "TRANSFERENCIA" } });
        expect(v.checkedOrigin()).toContain("Nómina");
        expect(v.checkedType()).toBe("Egreso");
        expect(v.types().find((t) => t.name === "Transferencia")?.disabled).toBe(true);
        expect(v.text()).toContain("Necesitas al menos dos cuentas para transferir.");
    });

    it("con dos o más cuentas no aparece la nota y Transferencia está habilitada", async () => {
        const v = await open();
        expect(v.text()).not.toContain("Necesitas al menos dos cuentas");
        expect(v.types().find((t) => t.name === "Transferencia")?.disabled).toBe(false);
    });
});

describe("MovementFormDialogComponent: cuenta de origen fija", () => {
    it("abierto desde una cuenta (`fija=1`) muestra solo esa cuenta en lectura, sin opciones ni radios", async () => {
        const v = await open({ params: { cuenta: "a1", fija: "1" } });
        const locked = v.lockedOrigin();
        expect(locked).not.toBeNull();
        expect(locked?.getAttribute("role")).toBe("group");
        expect(locked?.children).toHaveLength(1);
        expect(v.lockedText()).toBe("Nómina Débito · Saldo $1,500.00");
        expect(v.origins()).toHaveLength(0);
        expect(locked?.querySelector("button")).toBeNull();
    });

    it("el egreso se envía a la cuenta fija sin pedir elegirla", async () => {
        const v = await open({ params: { cuenta: "a1", fija: "1" } });
        v.type("Monto", "10");
        await v.submit();
        expect(v.post().request.url).toBe(`${API}/cuentas/a1/movimientos`);
    });

    it("Transferir desde una cuenta: origen fijo y destino libre en tarjetas sin la cuenta de origen", async () => {
        const v = await open({ params: { cuenta: "a1", fija: "1", tipo: "TRANSFERENCIA" } });
        expect(v.lockedOrigin()).not.toBeNull();
        expect(v.destinations().map((r) => spacedText(r).split(" ")[0])).toEqual(["Ahorro", "Oro", "Cartera"]);
        expect(v.destinations().every((r) => !r.disabled)).toBe(true);
        v.type("Monto", "10");
        v.pickDestination("Oro");
        await v.submit();
        expect(v.post().request.body).toMatchObject({ type: "TRANSFER", destinationAccountId: "a3" });
    });

    it("cambiar de tipo no suelta la cuenta fija", async () => {
        const v = await open({ params: { cuenta: "a1", fija: "1" } });
        v.pickType("Ingreso");
        await settle(v.fixture);
        expect(v.lockedOrigin()).not.toBeNull();
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    it("sin `fija`, con una cuenta desconocida o sin `cuenta` se comporta como siempre", async () => {
        const cases: Record<string, string>[] = [
            { cuenta: "a1" },
            { cuenta: "nope", fija: "1" },
            { fija: "1" },
            { cuenta: "a1", fija: "0" },
        ];
        for (const params of cases) {
            const v = await open({ params });
            expect(v.lockedOrigin()).toBeNull();
            expect(v.origins()).toHaveLength(4);
            document.body.replaceChildren();
            TestBed.resetTestingModule();
            silenceCategories();
        }
    });

    it("en edición no se aplica `fija`: la política del movimiento decide", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1", fija: "1" }, found: base() });
        expect(v.lockedOrigin()).toBeNull();
        expect(v.origins()).toHaveLength(4);
    });

    it("en móvil la cuenta fija también es una sola tarjeta de lectura", async () => {
        const v = await open({ params: { cuenta: "a1", fija: "1" }, mobile: true });
        expect(v.lockedText()).toBe("Nómina $1,500.00");
    });
});

describe("MovementFormDialogComponent: campos por tipo", () => {
    it("Transferencia muestra el destino y oculta la categoría; Ingreso al revés", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        expect(v.has("Cuenta de destino")).toBe(false);
        v.pickType("Transferencia");
        await settle(v.fixture);
        expect(v.has("Cuenta de destino")).toBe(true);
        expect(v.has("Categoría")).toBe(false);
        v.pickType("Ingreso");
        await settle(v.fixture);
        expect(v.has("Categoría")).toBe(true);
    });

    it("el destino no ofrece la cuenta de origen y se limpia si queda igual a ella", async () => {
        const v = await open({ params: { cuenta: "a1", tipo: "TRANSFERENCIA" } });
        expect(v.destinations().map((r) => spacedText(r).split(" ")[0])).toEqual(["Ahorro", "Oro", "Cartera"]);
        expect(v.el.querySelector("zx-select-field select[id*='destino' i]")).toBeNull();
        v.pickDestination("Ahorro");
        v.pickOrigin("Ahorro");
        await settle(v.fixture);
        expect(v.checkedDestination()).toBeNull();
        expect(v.destinations().map((r) => spacedText(r).split(" ")[0])).toEqual(["Nómina", "Oro", "Cartera"]);
    });

    it("en el primer pintado los campos exclusivos no se animan y tras cambiar de tipo entran con zx-pane-in-forward", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        expect(v.el.querySelector("[data-testid='category-panel'] .zx-pane-in-forward")).toBeNull();
        v.pickType("Transferencia");
        await settle(v.fixture);
        expect(v.el.querySelector("[data-testid='destination-panel'] .zx-pane-in-forward")).not.toBeNull();
    });
});

describe("MovementFormDialogComponent: validación en cliente", () => {
    it.each([
        ["vacío", ""],
        ["cero", "0"],
        ["texto", "abc"],
        ["tres decimales", "1,234.567"],
    ])("monto %s: mensaje en «Monto» y ninguna petición", async (_name, amount) => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", amount);
        await v.submit();
        expect(v.errors("Monto")).toEqual(["Escribe un monto mayor que cero, por ejemplo 1,250.50."]);
        expect(v.control("Monto").getAttribute("aria-invalid")).toBe("true");
        expect(v.posts()).toHaveLength(0);
    });

    it("sin cuenta de origen: mensaje junto a las opciones y el foco va a la primera", async () => {
        const v = await open();
        v.type("Monto", "100");
        await v.submit();
        expect(v.text()).toContain("Elige la cuenta de origen.");
        expect(v.posts()).toHaveLength(0);
        expect(document.activeElement).toBe(v.origins()[0]);
    });

    it("transferencia sin destino: «Elige la cuenta de destino.»", async () => {
        const v = await open({ params: { cuenta: "a1", tipo: "TRANSFERENCIA" } });
        v.type("Monto", "100");
        await v.submit();
        expect(v.destinationErrors()).toEqual(["Elige la cuenta de destino."]);
        expect(v.posts()).toHaveLength(0);
    });

    it("descripción de 1001 caracteres: mensaje y ninguna petición; 1000 sí pasa", async () => {
        const v = await open({ params: { cuenta: "a1" } });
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
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "100");
        v.type("Fecha", "");
        await v.submit();
        expect(v.errors("Fecha")).toEqual(["Escribe una fecha válida."]);
        expect(v.posts()).toHaveLength(0);
    });

    it("no valida saldo ni límite en el cliente: un monto enorme se envía", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "999,999.99");
        await v.submit();
        expect(v.post().request.body).toMatchObject({ amountInCents: 99_999_999 });
    });
});

describe("MovementFormDialogComponent: envío", () => {
    it("egreso con categoría: cuerpo exacto en centavos, sin date si es hoy, y POST a la cuenta de origen", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "1,250.50");
        v.type("Descripción", "  Súper  ");
        v.choose("Categoría", "GROCERIES");
        await v.submit();
        const request = v.post();
        expect(request.request.url).toBe(`${API}/cuentas/a1/movimientos`);
        expect(request.request.body).toEqual({
            type: "EXPENSE",
            amountInCents: 125_050,
            description: "Súper",
            category: "GROCERIES",
        });
    });

    it("ingreso sin categoría: sin clave category", async () => {
        const v = await open({ params: { cuenta: "a1", tipo: "INGRESO" } });
        v.type("Monto", "10");
        await v.submit();
        expect(v.post().request.body).toEqual({ type: "INCOME", amountInCents: 1_000, description: "" });
    });

    it("transferencia: destino y sin categoría", async () => {
        const v = await open({ params: { cuenta: "a1", tipo: "TRANSFERENCIA" } });
        v.type("Monto", "300");
        v.pickDestination("Ahorro");
        await v.submit();
        expect(v.post().request.body).toEqual({
            type: "TRANSFER",
            amountInCents: 30_000,
            description: "",
            destinationAccountId: "a2",
        });
    });

    it("una fecha pasada viaja como mediodía con el desfase de la zona", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "5");
        v.type("Fecha", "2026-12-01");
        await v.submit();
        expect((v.post().request.body as { date: string }).date).toBe("2026-12-01T12:00:00-06:00");
    });

    it("dos pulsaciones seguidas envían un solo POST y el botón queda en carga", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "5");
        void v.submit();
        void v.submit();
        await settle(v.fixture);
        expect(v.posts()).toHaveLength(1);
        expect(v.submitButton().getAttribute("aria-busy")).toBe("true");
    });

    it("201: avisa «Movimiento registrado.», cierra el modal con `movement-saved` y recuerda las cifras previas", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "5");
        await v.submit();
        await v.flush(v.post(), base({ id: "new-1" }));
        expect(v.toasts()).toEqual(["Movimiento registrado."]);
        expect(v.complete).toHaveBeenCalledExactlyOnceWith({ type: "movement-saved", id: "new-1" });
    });
});

describe("MovementFormDialogComponent: errores de la API", () => {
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

    it("409 insufficient_funds: importe de la respuesta, «Monto» marcado, foco y valores conservados", async () => {
        const v = await open();
        await v.fail(await submitExpense(v, "Nómina"), 409, "insufficient_funds", funds(150_000));
        expect(v.formError()).toBe("Saldo insuficiente en «Nómina». Disponible: $1,500.00.");
        expect(v.errors("Monto")).toEqual(["El monto es mayor que el saldo disponible."]);
        expect(document.activeElement).toBe(v.control("Monto"));
        expect(v.control("Monto").value).toBe("5,000");
        expect(v.control("Descripción").value).toBe("Compra");
        expect(v.checkedOrigin()).toContain("Nómina");
        expect(v.complete).not.toHaveBeenCalled();
    });

    it("409 credit_limit_exceeded: aviso de límite con el crédito de la respuesta", async () => {
        const v = await open();
        await v.fail(await submitExpense(v, "Oro"), 409, "credit_limit_exceeded", funds(80_000));
        expect(v.formError()).toBe("Excede el límite de crédito de «Oro». Crédito disponible: $800.00.");
        expect(v.errors("Monto")).toEqual(["El monto es mayor que el crédito disponible."]);
    });

    it("409 de fondos refresca las cuentas del formulario", async () => {
        const v = await open();
        await v.fail(await submitExpense(v, "Nómina"), 409, "insufficient_funds", funds(150_000));
        v.http.expectOne({ method: "GET", url: ACCOUNTS_URL }).flush([{ ...NOMINA, balanceInCents: 1_000 }, AHORRO]);
        await settle(v.fixture);
        expect(spacedText(v.origins()[0])).toBe("Nómina Débito · Saldo $10.00");
    });

    it("409 conflict de egreso: aviso genérico y «Monto» sin error", async () => {
        const v = await open();
        await v.fail(await submitExpense(v, "Nómina"), 409, "conflict");
        expect(v.formError()).not.toBeNull();
        expect(v.errors("Monto")).toEqual([]);
    });

    it("400 con details en amountInCents: el mensaje queda en «Monto» con foco", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "5");
        await v.submit();
        await v.fail(v.post(), 400, "invalid_request", [
            { field: "amountInCents", message: "Must be at least 1 value." },
        ]);
        expect(v.errors("Monto")).toEqual(["Escribe un monto mayor que cero, por ejemplo 1,250.50."]);
        expect(document.activeElement).toBe(v.control("Monto"));
    });

    it("400 category en una transferencia (campo oculto): el texto traducido va al aviso", async () => {
        const v = await open({ params: { cuenta: "a1", tipo: "TRANSFERENCIA" } });
        v.type("Monto", "5");
        v.pickDestination("Ahorro");
        await v.submit();
        await v.fail(v.post(), 400, "invalid_request", [
            { field: "category", message: "A transfer cannot have a category." },
        ]);
        expect(v.formError()).toBe("Una transferencia no puede llevar categoría.");
    });

    it("404 de creación: «La cuenta ya no existe.» y refresca las cuentas", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "5");
        await v.submit();
        await v.fail(v.post(), 404, "not_found");
        expect(v.formError()).toBe("La cuenta ya no existe.");
        v.http.expectOne({ method: "GET", url: ACCOUNTS_URL });
    });

    it("500: mensaje general, valores conservados y botón disponible", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Monto", "5");
        await v.submit();
        await v.fail(v.post(), 500, "internal_server_error");
        expect(v.formError()).not.toBeNull();
        expect(v.control("Monto").value).toBe("5");
        expect(v.submitButton().hasAttribute("aria-busy")).toBe(false);
    });
});

describe("MovementFormDialogComponent: edición", () => {
    it("pide el movimiento por id con la cuenta de la ruta y precarga título, botón y campos", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: base() });
        expect(query(v.el, "h2").textContent.trim()).toBe("Editar movimiento");
        expect(query(v.el, "#d").textContent.trim()).toBe(
            "Corrige los datos del movimiento; los saldos se ajustan solos.",
        );
        expect(v.submitButton().textContent.trim()).toBe("Guardar cambios");
        expect(v.control("Monto").value).toBe("1250.50");
        expect(v.control("Descripción").value).toBe("Súper");
        expect(v.control("Categoría").value).toBe("GROCERIES");
        expect(v.control("Fecha").value).toBe("2026-12-06");
        expect(v.checkedOrigin()).toContain("Nómina");
        expect(v.el.querySelector("[data-testid='register-debt-line']")).toBeNull();
        v.http.expectNone((r) => /\/cuentas\/[^/]+\/movimientos$/.test(r.url));
    });

    it("guarda con PUT a la cuenta original, avisa y cierra con `movement-saved`", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: base() });
        v.type("Monto", "900.00");
        await v.submit();
        const request = v.put();
        expect(request.request.url).toBe(MOVEMENT_URL);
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
        expect(v.toasts()).toEqual(["Movimiento actualizado."]);
        expect(v.complete).toHaveBeenCalledExactlyOnceWith({ type: "movement-saved", id: MOVEMENT_ID });
    });

    it("cambiar la cuenta de origen manda la nueva en `accountId` y deja la original en la ruta", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: base() });
        v.pickOrigin("Ahorro");
        await v.submit();
        const request = v.put();
        expect(request.request.url).toBe(MOVEMENT_URL);
        expect((request.request.body as { accountId: string }).accountId).toBe("a2");
    });

    it("409 de regla de negocio explica que no es modificable y conserva los datos", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: base() });
        v.type("Descripción", "Nueva");
        await v.submit();
        await v.fail(v.put(), 409, "conflict");
        expect(v.formError()).toContain("no se puede modificar por una regla del negocio");
        expect(v.control("Descripción").value).toBe("Nueva");
    });

    it("404 al guardar: «El movimiento ya no existe.»", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: base() });
        await v.submit();
        await v.fail(v.put(), 404, "not_found");
        expect(v.formError()).toBe("El movimiento ya no existe.");
    });

    it("transferencia: conserva tipo y destino y los envía", async () => {
        const v = await open({
            params: { id: MOVEMENT_ID, cuenta: "a1" },
            found: base({ type: "TRANSFER", destinationAccountId: "a2", category: null }),
        });
        expect(v.checkedType()).toBe("Transferencia");
        expect(v.checkedDestination()).toContain("Ahorro");
        await v.submit();
        const body = v.put().request.body as Record<string, unknown>;
        expect(body["type"]).toBe("TRANSFER");
        expect(body["destinationAccountId"]).toBe("a2");
        expect(body["category"]).toBeNull();
    });

    it("préstamo en efectivo: solo la descripción es editable y la nota va como aviso informativo", async () => {
        const v = await open({
            params: { id: MOVEMENT_ID, cuenta: "a1" },
            found: base({ cashLoan: { debtId: OTHER_ID } }),
        });
        const note = query(v.el, "[data-testid='edit-note']");
        expect(spacedText(note)).toBe("Solo la descripción de un préstamo en efectivo se puede editar.");
        expect(note.getAttribute("role")).toBe("status");
        expect(v.control("Monto").disabled).toBe(true);
        expect(v.control("Fecha").disabled).toBe(true);
        expect(v.control("Descripción").disabled).toBe(false);
        expect(v.origins().every((r) => r.disabled)).toBe(true);
        expect(v.types().every((t) => t.disabled)).toBe(true);
        v.type("Descripción", "Préstamo a Rea");
        await v.submit();
        expect(v.put().request.body).toMatchObject({ description: "Préstamo a Rea", amountInCents: 125_050 });
    });

    it("con deudas por cobrar fija cuenta y tipo y advierte del monto mínimo", async () => {
        const v = await open({
            params: { id: MOVEMENT_ID, cuenta: "a1" },
            found: base({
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
        expect(spacedText(query(v.el, "[data-testid='edit-note']"))).toContain("un monto menor al ligado se rechaza");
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
        const v = await open({
            params: { id: MOVEMENT_ID, cuenta: "a1" },
            found: base({ recurringPaymentId: OTHER_ID }),
        });
        expect(
            v
                .types()
                .filter((t) => !t.disabled)
                .map((t) => t.name),
        ).toEqual(["Egreso"]);
        expect(v.origins().some((r) => r.disabled)).toBe(false);
        expect(spacedText(query(v.el, "[data-testid='edit-note']"))).toContain("El tipo se queda en egreso");
    });

    it("un cobro de deuda no se edita: aviso dentro del marco y sin formulario ni pie", async () => {
        const v = await open({
            params: { id: MOVEMENT_ID, cuenta: "a1" },
            found: base({
                type: "INCOME",
                reimbursement: { debtId: OTHER_ID, collectionId: MOVEMENT_ID, kind: "EXPENSE" },
            }),
        });
        expect(v.text()).toContain("Este movimiento no se puede editar");
        expect(v.el.querySelector("form")).toBeNull();
        expect(query(v.el, "footer").children).toHaveLength(0);
    });

    it("un movimiento que no existe (404) muestra «No encontramos este movimiento» dentro del marco", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: "missing" });
        expect(v.text()).toContain("No encontramos este movimiento");
        expect(v.el.querySelector("form")).toBeNull();
        expect(query(v.el, "h2").textContent.trim()).toBe("Editar movimiento");
    });

    it("sin `cuenta` en la ruta no hay forma de ubicar el movimiento y no se pide nada", async () => {
        const v = await open({ params: { id: MOVEMENT_ID } });
        v.http.expectNone((r) => /\/cuentas\/[^/]+\/movimientos\//.test(r.url));
        expect(v.text()).toContain("No encontramos este movimiento");
    });

    it("un error 500 al cargar muestra «Reintentar» y el reintento vuelve a pedir ambas cosas", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: "error" });
        expect(v.el.querySelector("form")).toBeNull();
        v.retry().click();
        await settle(v.fixture);
        v.http.expectOne({ method: "GET", url: MOVEMENT_URL });
        v.http.expectOne({ method: "GET", url: ACCOUNTS_URL });
    });
});

describe("MovementFormDialogComponent: estados de carga, vacío y error", () => {
    it("mientras cargan las cuentas muestra el esqueleto y ningún formulario", async () => {
        const v = await open({ accounts: "pending" });
        expect(v.el.querySelector("zx-movement-form-skeleton[role='status']")).not.toBeNull();
        expect(v.el.querySelector("form")).toBeNull();
        expect(v.el.querySelector("footer")?.children).toHaveLength(0);
    });

    it("con error muestra «Reintentar» sin formulario y el reintento carga las cuentas", async () => {
        const v = await open({ accounts: "error" });
        expect(v.el.querySelector("form")).toBeNull();
        v.retry().click();
        await settle(v.fixture);
        v.http.expectOne({ method: "GET", url: ACCOUNTS_URL }).flush(ALL);
        await settle(v.fixture);
        expect(v.el.querySelector("form")).not.toBeNull();
    });

    it("sin cuentas: «Primero crea una cuenta» con enlace al modal de cuenta nueva y sin pie", async () => {
        const v = await open({ accounts: [] });
        expect(v.text()).toContain("Primero crea una cuenta");
        const link = [...v.el.querySelectorAll("a")].find((a) => a.textContent.trim() === "Crear cuenta");
        expect(link?.getAttribute("href")).toContain("(modal:cuenta/nueva)");
        expect(query(v.el, "footer").children).toHaveLength(0);
    });
});

describe("MovementFormDialogComponent: cambios sin guardar y foco", () => {
    it("sin cambios (aunque tipo, cuenta y fecha vengan precargados) no hay nada que descartar", async () => {
        const v = await open({ params: { cuenta: "a1", tipo: "INGRESO" } });
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    });

    it("al escribir, cambiar de tipo o de cuenta hay cambios sin guardar y volver al valor inicial los quita", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        v.type("Descripción", "x");
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
        v.type("Descripción", "");
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        v.pickType("Ingreso");
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    });

    it("en edición sin tocar nada tampoco hay cambios", async () => {
        const v = await open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: base() });
        expect(v.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    });

    it("el foco inicial va al grupo de tipos y, con solo la descripción editable, a la descripción", async () => {
        await open({ params: { cuenta: "a1" } });
        expect(document.activeElement?.closest("[role='radiogroup']")?.getAttribute("aria-label")).toBe(
            "Tipo de movimiento",
        );
        document.body.replaceChildren();
        TestBed.resetTestingModule();
        silenceCategories();
        const loan = await open({
            params: { id: MOVEMENT_ID, cuenta: "a1" },
            found: base({ cashLoan: { debtId: OTHER_ID } }),
        });
        expect(document.activeElement).toBe(loan.control("Descripción"));
    });
});

describe("MovementFormDialogComponent: accesibilidad", () => {
    it("todos los controles tienen etiqueta y el botón de envío es un submit de 44 px asociado al formulario", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        for (const label of ["Monto", "Descripción", "Categoría", "Fecha"]) {
            expect(v.control(label).id).not.toBe("");
        }
        const submit = v.submitButton();
        expect(submit.getAttribute("form")).toBe("zx-movement-form");
        expect(submit.classList.contains("min-h-11")).toBe(true);
        expect(query(v.el, "form").id).toBe("zx-movement-form");
    });

    it("las cuentas son un radiogroup con etiqueta, un solo tabstop y flechas que mueven la selección", async () => {
        const v = await open({ params: { cuenta: "a1" } });
        const group = query(v.el, "zx-account-choice-group [role='radiogroup']");
        expect(group.getAttribute("aria-labelledby")).not.toBeNull();
        expect(v.origins().filter((r) => r.tabIndex === 0)).toHaveLength(1);
        v.origins()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        v.fixture.detectChanges();
        expect(v.checkedOrigin()).toContain("Ahorro");
    });
});

describe("MovementFormDialogComponent: fecha de asiento", () => {
    const LABEL = "Fecha de asiento";
    const RANGE = "La fecha de asiento no puede ser anterior a la del movimiento ni pasar de 30 días después.";
    const onCard = (patch: Partial<Movement> = {}) =>
        open({ params: { id: MOVEMENT_ID, cuenta: "a1" }, found: base({ accountId: "a3", ...patch }) });

    it("aparece con su ayuda y animación al elegir una tarjeta con corte y se va con débito o transferencia", async () => {
        const v = await open();
        expect(v.has(LABEL)).toBe(false);
        v.pickOrigin("Oro");
        await settle(v.fixture);
        expect(v.control(LABEL).value).toBe("");
        expect(v.text()).toContain(
            "Llénala solo si el banco la asentó después; el ciclo de tu tarjeta se cuenta por esta fecha.",
        );
        const pane = query(v.el, "[data-testid='posted-panel'] > div");
        expect(pane.classList.contains("zx-pane-in-forward")).toBe(true);
        v.pickType("Ingreso");
        expect(v.has(LABEL)).toBe(true);
        v.pickType("Transferencia");
        await settle(v.fixture);
        expect(v.has(LABEL)).toBe(false);
        v.pickType("Egreso");
        await settle(v.fixture);
        expect(v.has(LABEL)).toBe(true);
        v.pickOrigin("Cartera");
        await settle(v.fixture);
        expect(v.has(LABEL)).toBe(false);
    });

    it("en el primer pintado no anima y una tarjeta sin día de corte no lo muestra", async () => {
        const shown = await onCard();
        expect(query(shown.el, "[data-testid='posted-panel'] > div").className).not.toContain("zx-pane-in");
        TestBed.resetTestingModule();
        silenceCategories();
        document.body.replaceChildren();
        const none = await open({ accounts: [creditAccount({ id: "a5", name: "Sin corte", cutOffDay: null })] });
        expect(none.has(LABEL)).toBe(false);
    });

    it("vacío no envía `postedDate` en el alta y con valor sí", async () => {
        const v = await open({ params: { cuenta: "a3" } });
        v.type("Monto", "5");
        await v.submit();
        const empty = v.post();
        expect("postedDate" in (empty.request.body as object)).toBe(false);
        await v.fail(empty, 500, "internal_server_error");
        v.type(LABEL, "2026-12-09");
        await v.submit();
        expect((v.post().request.body as { postedDate: string }).postedDate).toBe("2026-12-09");
    });

    it("en edición precarga el asiento y guardar sin tocarlo lo conserva; vaciarlo manda null", async () => {
        const v = await onCard({ postedDate: "2026-12-08" });
        expect(v.control(LABEL).value).toBe("2026-12-08");
        await v.submit();
        const kept = v.put();
        expect((kept.request.body as { postedDate: string }).postedDate).toBe("2026-12-08");
        await v.fail(kept, 500, "internal_server_error");
        v.type(LABEL, "");
        await v.submit();
        expect((v.put().request.body as { postedDate: null }).postedDate).toBeNull();
    });

    it.each(["2026-12-05", "2027-01-06"])("con %s muestra el error, enfoca el campo y no envía", async (posted) => {
        const v = await onCard();
        v.type(LABEL, posted);
        await v.submit();
        expect(v.errors(LABEL)).toEqual([RANGE]);
        expect(document.activeElement).toBe(v.control(LABEL));
        v.http.expectNone((r) => r.method === "PUT");
    });

    it.each(["2026-12-06", "2027-01-05"])("admite %s (0 y 30 días)", async (posted) => {
        const v = await onCard();
        v.type(LABEL, posted);
        await v.submit();
        expect((v.put().request.body as { postedDate: string }).postedDate).toBe(posted);
    });

    it("el 400 del servidor sobre `postedDate` se enlaza al campo en español", async () => {
        const v = await onCard();
        await v.submit();
        await v.fail(v.put(), 400, "invalid_request", [{ field: "postedDate", message: "out of range" }]);
        expect(v.errors(LABEL)).toEqual([RANGE]);
    });

    it("un préstamo en efectivo (solo descripción) no muestra el campo y conserva el asiento", async () => {
        const v = await onCard({
            postedDate: "2026-12-08",
            cashLoan: {} as NonNullable<Movement["cashLoan"]>,
        });
        expect(v.has(LABEL)).toBe(false);
        await v.submit();
        expect((v.put().request.body as { postedDate: string }).postedDate).toBe("2026-12-08");
    });
});

describe("MovementFormDialogComponent: categorías personales (F69 R13, R15, R16)", () => {
    const PETS = ownCategoryId(1);
    const OLD = ownCategoryId(2);
    const URL = `${API}/categorias`;
    const ownList = () =>
        categoryList([
            ...personalCategories(),
            category(PETS, "Mascotas"),
            category(OLD, "Jardín viejo", { archived: true }),
        ]);
    const options = (v: View) => [...v.control("Categoría").options].map((o) => o.textContent.trim());

    async function withList(params: Options = {}) {
        realCategories();
        const v = await open(params);
        v.http.expectOne(URL).flush(ownList());
        await settle(v.fixture);
        return v;
    }

    const editing = (category: string) => ({
        params: { id: MOVEMENT_ID, cuenta: "a1" },
        found: base({ category }),
    });

    it("el alta ofrece las activas, sin archivadas, y manda el id de una propia", async () => {
        const v = await withList({ params: { cuenta: "a1" } });
        expect(options(v)).toEqual([
            "Sin categoría",
            "Supermercado",
            "Renta",
            "Transporte",
            "Servicios",
            "Entretenimiento",
            "Otro",
            "Mascotas",
        ]);
        v.type("Monto", "10");
        v.choose("Categoría", PETS);
        await v.submit();
        expect((v.post().request.body as { category: string }).category).toBe(PETS);
    });

    it("al editar, la archivada del registro va marcada y se guarda sin tocarla", async () => {
        const v = await withList(editing(OLD));
        expect(options(v)).toContain("Jardín viejo (archivada)");
        expect(v.control("Categoría").value).toBe(OLD);
        await v.submit();
        expect((v.put().request.body as { category: string }).category).toBe(OLD);
    });

    it.each([
        ["unknown_category", "La categoría ya no existe. Elige otra."],
        ["category_archived", "Esa categoría está archivada. Elige otra."],
    ])("un 422 %s marca el campo, lo vacía, recarga y conserva lo demás", async (reason, message) => {
        const v = await withList({ params: { cuenta: "a1" } });
        v.type("Monto", "10");
        v.type("Descripción", "Croquetas");
        v.choose("Categoría", PETS);
        await v.submit();
        v.post().flush(
            {
                error: {
                    code: "unprocessable_entity",
                    message: "x",
                    details: [{ field: "category", reason, message: "x" }],
                },
            },
            { status: 422, statusText: "e" },
        );
        await settle(v.fixture);
        v.http.expectOne(URL).flush(categoryList(personalCategories()));
        await settle(v.fixture);
        expect(v.errors("Categoría")).toEqual([message]);
        expect(v.control("Categoría").value).toBe("");
        expect(v.control("Monto").value).toBe("10");
        expect(v.control("Descripción").value).toBe("Croquetas");
    });

    it("con la lista en error avisa, permite reintentar y guarda conservando la original", async () => {
        realCategories();
        const v = await open(editing(PETS));
        v.http
            .expectOne(URL)
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(v.fixture);
        expect(v.text()).toContain("No pudimos cargar las categorías.");
        expect(v.text()).not.toContain(PETS);
        await v.submit();
        expect((v.put().request.body as { category: string }).category).toBe(PETS);
    });

    it("mientras carga no parece vacía ni muestra el id", async () => {
        realCategories();
        const v = await open(editing(PETS));
        expect(v.control("Categoría").selectedOptions[0].textContent.trim()).toBe("Cargando…");
        expect(v.text()).not.toContain(PETS);
    });
});
