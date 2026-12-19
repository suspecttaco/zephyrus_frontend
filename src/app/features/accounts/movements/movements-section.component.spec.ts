import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting, type TestRequest } from "@angular/common/http/testing";
import { Component, inject, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { By } from "@angular/platform-browser";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService } from "@app/shared";
import { query, queryButton } from "@app/testing/dom";
import { account, ID } from "../account-fixtures";
import { movement, movementPage, OTHER_ID } from "./movement-fixtures";
import type { Movement } from "./movement-model";
import { MovementsSectionComponent } from "./movements-section.component";

const role = signal<"MEMBER" | "READER">("MEMBER");
const confirm = vi.fn();

@Component({
    imports: [MovementsSectionComponent],
    template: `<zx-movements-section [accountId]="id" accountName="Nómina" [canWrite]="canWrite()" />`,
})
class HostComponent {
    readonly id = ID;
    private readonly auth = inject(AuthService);
    readonly canWrite = () => this.auth.role() !== "READER";
}

const LIST_URL = `/api/v1/accounts/${ID}/movements`;

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

async function open(url = `/cuentas/${ID}`, as: "MEMBER" | "READER" = "MEMBER") {
    role.set(as);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "cuentas/:id", component: HostComponent }]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { status: signal("authenticated"), role } },
            { provide: ConfirmDialogService, useValue: { confirm } },
            { provide: NOW, useValue: () => new Date("2026-12-06T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    const el = harness.fixture.nativeElement as HTMLElement;
    return {
        harness,
        http,
        el,
        router: TestBed.inject(Router),
        fixture: harness.fixture,
        lists: () => http.match((r) => r.url === LIST_URL),
        list(): TestRequest {
            return http.expectOne((r) => r.url === LIST_URL);
        },
        async respond(request: TestRequest, body: Parameters<TestRequest["flush"]>[0], status = 200) {
            if (status === 200) {
                request.flush(body);
            } else {
                request.flush(
                    { error: { code: "internal_server_error", message: "x" } },
                    { status, statusText: "err" },
                );
            }
            await settle(harness.fixture);
        },
        rows: () => [...el.querySelectorAll("zx-movement-row")],
        text: () => el.textContent.replace(/\s+/g, " ").trim(),
        button: (label: string) =>
            [...el.querySelectorAll("button, a")].find((b) =>
                b.textContent.replace(/\s+/g, " ").trim().includes(label),
            ) as HTMLElement | undefined,
        async press(label: string) {
            const target = [...el.querySelectorAll("button, a")].find((b) =>
                b.textContent.replace(/\s+/g, " ").trim().includes(label),
            ) as HTMLElement;
            target.click();
            await settle(harness.fixture);
        },
    };
}

const three = (): Movement[] => [
    movement({ id: "m1", description: "Súper", amountInCents: 125_000 }),
    movement({ id: "m2", description: "Quincena", type: "INCOME", amountInCents: 5_000_000 }),
    movement({ id: "m3", description: "Gasolina", category: "TRANSPORT" }),
];

beforeEach(() => {
    confirm.mockReset().mockResolvedValue(true);
});

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("MovementsSectionComponent: carga y lista", () => {
    it("la primera carga pide page=1&limit=20 y muestra el esqueleto hasta responder", async () => {
        const v = await open();
        const request = v.list();
        expect(request.request.params.get("page")).toBe("1");
        expect(request.request.params.get("limit")).toBe("20");
        expect(request.request.params.has("type")).toBe(false);
        expect(v.el.querySelector("zx-skeleton")).not.toBeNull();
        await v.respond(request, movementPage(three()));
        expect(v.el.querySelector("zx-skeleton")).toBeNull();
        expect(v.rows()).toHaveLength(3);
    });

    it("muestra el título con el nombre de la cuenta, «N movimientos» y la lista semántica", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three()));
        expect(query(v.el, "h2").textContent.trim()).toBe("Movimientos de Nómina");
        expect(v.text()).toContain("3 movimientos");
        const list = query(v.el, "ul");
        expect(list.getAttribute("role")).toBe("list");
        expect(v.el.querySelector("section")?.getAttribute("aria-labelledby")).toBe("movements-title");
        expect(query(v.el, "[aria-live]").textContent.trim()).toBe("3 movimientos");
    });

    it("con un solo movimiento dice «1 movimiento»", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage([movement()]));
        expect(query(v.el, "[aria-live]").textContent.trim()).toBe("1 movimiento");
    });

    it("las filas entran escalonadas con --zx-index y tope de 6", async () => {
        const v = await open();
        const many = Array.from({ length: 9 }, (_, i) => movement({ id: `m${String(i)}` }));
        await v.respond(v.list(), movementPage(many, { total: 9 }));
        const indexes = v.rows().map((row) => (row as HTMLElement).style.getPropertyValue("--zx-index"));
        expect(indexes).toEqual(["0", "1", "2", "3", "4", "5", "6", "6", "6"]);
        expect(v.rows().every((row) => row.classList.contains("zx-item-in"))).toBe(true);
        expect(query(v.el, "ul").classList.contains("zx-content-in")).toBe(true);
    });
});

describe("MovementsSectionComponent: filtros en la URL", () => {
    it("los filtros de la URL viajan en la consulta con fechas ISO con zona", async () => {
        const v = await open(`/cuentas/${ID}?tipo=EGRESO&categoria=RENT&desde=2026-12-01&hasta=2026-12-06`);
        const params = v.list().request.params;
        expect(params.get("type")).toBe("EXPENSE");
        expect(params.get("category")).toBe("RENT");
        expect(params.get("from")).toBe("2026-12-01T00:00:00-06:00");
        expect(params.get("to")).toBe("2026-12-07T00:00:00-06:00");
    });

    it("cambiar un filtro escribe la URL, vuelve a la página 1 y pide la lista otra vez", async () => {
        const v = await open(`/cuentas/${ID}?pagina=2`);
        await v.respond(v.list(), movementPage(three(), { page: 2, total: 60, totalPages: 3 }));
        await v.press("Egresos");
        expect(v.router.url).toBe(`/cuentas/${ID}?tipo=EGRESO`);
        const request = v.list();
        expect(request.request.params.get("type")).toBe("EXPENSE");
        expect(request.request.params.get("page")).toBe("1");
        await v.respond(request, movementPage([movement()]));
        expect(query(v.el, "[aria-live]").textContent.trim()).toBe("1 resultado");
    });

    it("«Transferencias» limpia la categoría de la URL", async () => {
        const v = await open(`/cuentas/${ID}?categoria=RENT`);
        await v.respond(v.list(), movementPage(three()));
        await v.press("Transferencias");
        expect(v.router.url).toBe(`/cuentas/${ID}?tipo=TRANSFERENCIA`);
        expect(v.list().request.params.has("category")).toBe(false);
    });

    it("valores inválidos de la URL se ignoran", async () => {
        const v = await open(`/cuentas/${ID}?tipo=XX&categoria=YY&desde=ayer&pagina=abc`);
        const params = v.list().request.params;
        expect(["type", "category", "from", "to"].some((key) => params.has(key))).toBe(false);
        expect(params.get("page")).toBe("1");
    });

    it("un rango invertido muestra el error y no pide la lista", async () => {
        const v = await open(`/cuentas/${ID}?desde=2026-12-06&hasta=2026-12-01`);
        expect(v.lists()).toHaveLength(0);
        expect(v.text()).toContain("La fecha inicial no puede ser posterior a la final.");
    });

    it("«Limpiar filtros» restablece la URL y vuelve a pedir sin filtros", async () => {
        const v = await open(`/cuentas/${ID}?tipo=EGRESO&pagina=2`);
        await v.respond(v.list(), movementPage(three(), { page: 2, total: 60, totalPages: 3 }));
        await v.press("Limpiar filtros");
        expect(v.router.url).toBe(`/cuentas/${ID}`);
        const params = v.list().request.params;
        expect(params.has("type")).toBe(false);
        expect(params.get("page")).toBe("1");
    });
});

describe("MovementsSectionComponent: paginación", () => {
    it("«Página 2 de 3»: la segunda petición lleva page=2, la lista anterior queda atenuada con aria-busy y luego el foco va al encabezado", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three(), { total: 60, totalPages: 3 }));
        expect(v.text()).toContain("Página 1 de 3");
        await v.press("Siguiente");
        const request = v.list();
        expect(request.request.params.get("page")).toBe("2");
        expect(v.router.url).toBe(`/cuentas/${ID}?pagina=2`);
        expect(v.rows()).toHaveLength(3);
        expect(query(v.el, "ul").classList.contains("opacity-60")).toBe(true);
        expect(query(v.el, "[role='region']").getAttribute("aria-busy")).toBe("true");
        expect(v.el.querySelector("zx-skeleton")).toBeNull();
        await v.respond(
            request,
            movementPage([movement({ id: "n1", description: "Nueva" })], { page: 2, total: 60, totalPages: 3 }),
        );
        expect(v.text()).toContain("Página 2 de 3");
        expect(v.text()).toContain("Nueva");
        expect(query(v.el, "ul").classList.contains("opacity-60")).toBe(false);
        expect(query(v.el, "[role='region']").hasAttribute("aria-busy")).toBe(false);
        expect(document.activeElement?.id).toBe("movements-title");
    });

    it("dos pulsaciones seguidas hacen un solo GET", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three(), { total: 60, totalPages: 3 }));
        const next = v.button("Siguiente") as HTMLButtonElement;
        next.click();
        next.click();
        await settle(v.fixture);
        expect(v.lists()).toHaveLength(1);
    });

    it("en los extremos «Anterior» y «Siguiente» quedan con aria-disabled", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three(), { total: 60, totalPages: 3 }));
        expect(v.button("Anterior")?.getAttribute("aria-disabled")).toBe("true");
        expect(v.button("Siguiente")?.hasAttribute("aria-disabled")).toBe(false);
    });

    it("con una sola página no muestra la paginación", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three()));
        expect(v.el.querySelector("zx-pagination")).toBeNull();
    });

    it("pagina=99 se corrige a la última página válida sin error", async () => {
        const v = await open(`/cuentas/${ID}?pagina=99`);
        await v.respond(v.list(), movementPage([], { page: 99, total: 60, totalPages: 3 }));
        expect(v.router.url).toBe(`/cuentas/${ID}?pagina=3`);
        await new Promise((resolve) => setTimeout(resolve, 20));
        await settle(v.fixture);
        const request = v.list();
        expect(request.request.params.get("page")).toBe("3");
        await v.respond(request, movementPage(three(), { page: 3, total: 60, totalPages: 3 }));
        expect(v.rows()).toHaveLength(3);
        expect(v.el.querySelector("zx-error-state")).toBeNull();
    });
});

describe("MovementsSectionComponent: estados", () => {
    it("sin movimientos y sin filtros: estado vacío con «Registrar movimiento»", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage([]));
        expect(v.text()).toContain("Esta cuenta aún no tiene movimientos");
        const empty = query(v.el, "zx-empty-state");
        expect(empty.textContent).toContain("Registrar movimiento");
        expect(empty.querySelector("a")?.getAttribute("href")).toBe(`/movimientos/nuevo?cuenta=${ID}`);
    });

    it("un lector ve el vacío sin acción", async () => {
        const v = await open(`/cuentas/${ID}`, "READER");
        await v.respond(v.list(), movementPage([]));
        const empty = query(v.el, "zx-empty-state");
        expect(empty.textContent).toContain("Esta cuenta aún no tiene movimientos");
        expect(empty.querySelector("a, button")).toBeNull();
    });

    it("sin resultados con filtros: «Ningún movimiento coincide con los filtros» y «Limpiar filtros»", async () => {
        const v = await open(`/cuentas/${ID}?tipo=INGRESO`);
        await v.respond(v.list(), movementPage([]));
        const empty = query(v.el, "zx-empty-state");
        expect(empty.textContent).toContain("Ningún movimiento coincide con los filtros");
        queryButton(empty, "button").click();
        await settle(v.fixture);
        expect(v.router.url).toBe(`/cuentas/${ID}`);
    });

    it.each([500, 0])("el error (%i) muestra «Reintentar» y repite la petición", async (status) => {
        const v = await open();
        const first = v.list();
        if (status === 0) {
            first.error(new ProgressEvent("error"));
            await settle(v.fixture);
        } else {
            await v.respond(first, null, status);
        }
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("Reintentar");
        expect(v.el.querySelector("zx-skeleton")).toBeNull();
        queryButton(state, "button").click();
        await settle(v.fixture);
        await v.respond(v.list(), movementPage(three()));
        expect(v.rows()).toHaveLength(3);
        expect(v.el.querySelector("zx-error-state")).toBeNull();
    });

    it("404 muestra «No encontramos lo que buscas» sin reintento", async () => {
        const v = await open();
        v.list().flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "nf" });
        await settle(v.fixture);
        const state = query(v.el, "zx-error-state");
        expect(state.textContent).toContain("No encontramos lo que buscas");
        expect(state.querySelector("button")).toBeNull();
    });
});

describe("MovementsSectionComponent: nombres de transferencias", () => {
    const transfer = (patch: Partial<Movement> = {}) =>
        movement({
            id: "t1",
            type: "TRANSFER",
            description: "",
            accountId: ID,
            destinationAccountId: OTHER_ID,
            ...patch,
        });

    it("sin transferencias no pide GET /accounts", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three()));
        v.http.expectNone("/api/v1/accounts");
    });

    it("con transferencias pide GET /accounts una vez y muestra el nombre de la otra cuenta", async () => {
        const v = await open();
        v.list().flush(movementPage([transfer()]));
        await settle(v.fixture);
        v.http.expectOne("/api/v1/accounts").flush([account(), account({ id: OTHER_ID, name: "Ahorro" })]);
        await settle(v.fixture);
        expect(v.text()).toContain("Transferencia a Ahorro");
    });

    it("no repite GET /accounts en otra página con transferencias", async () => {
        const v = await open();
        v.list().flush(movementPage([transfer()], { total: 40, totalPages: 2 }));
        await settle(v.fixture);
        v.http.expectOne("/api/v1/accounts").flush([account({ id: OTHER_ID, name: "Ahorro" })]);
        await settle(v.fixture);
        await v.press("Siguiente");
        v.list().flush(movementPage([transfer({ id: "t2" })], { page: 2, total: 40, totalPages: 2 }));
        await settle(v.fixture);
        v.http.expectNone("/api/v1/accounts");
        expect(v.rows()).toHaveLength(1);
    });

    it("si GET /accounts falla muestra «otra cuenta» y no rompe la lista", async () => {
        const v = await open();
        v.list().flush(movementPage([transfer(), movement({ id: "m9" })]));
        await settle(v.fixture);
        v.http
            .expectOne("/api/v1/accounts")
            .flush({ error: { code: "internal_server_error", message: "x" } }, { status: 500, statusText: "e" });
        await settle(v.fixture);
        expect(v.text()).toContain("Transferencia a otra cuenta");
        expect(v.rows()).toHaveLength(2);
        expect(v.el.querySelector("zx-error-state")).toBeNull();
    });
});

describe("MovementsSectionComponent: accesos al alta", () => {
    it("«Transferir» apunta al formulario con la cuenta y el tipo; «Registrar movimiento» ya no está en el encabezado", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three()));
        expect(v.button("Registrar movimiento")).toBeUndefined();
        expect(v.el.querySelector("[data-testid='register-movement']")).toBeNull();
        expect(v.button("Transferir")?.getAttribute("href")).toBe(`/movimientos/nuevo?cuenta=${ID}&tipo=TRANSFERENCIA`);
        expect(v.text()).not.toContain("Pagar tarjeta");
    });

    it("un lector no ve ninguno de los dos accesos pero sí la lista", async () => {
        const v = await open(`/cuentas/${ID}`, "READER");
        await v.respond(v.list(), movementPage(three()));
        expect(v.button("Registrar movimiento")).toBeUndefined();
        expect(v.button("Transferir")).toBeUndefined();
        expect(v.rows()).toHaveLength(3);
    });
});

describe("MovementsSectionComponent: acciones por fila", () => {
    it("un lector no ve «Editar» ni «Eliminar» en las filas", async () => {
        const v = await open(`/cuentas/${ID}`, "READER");
        await v.respond(v.list(), movementPage(three()));
        expect(v.el.querySelector("[data-testid='edit-movement']")).toBeNull();
        expect(v.el.querySelector("[data-testid='delete-movement']")).toBeNull();
    });

    it("eliminar confirma, borra en la cuenta dueña, recarga la lista y avisa con `changed`", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three()));
        const changed = vi.fn();
        const section = v.fixture.debugElement.query(By.directive(MovementsSectionComponent));
        (section.componentInstance as MovementsSectionComponent).changed.subscribe(changed);
        queryButton(v.rows()[0], "[data-testid='delete-movement']").click();
        await settle(v.fixture);
        expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ destructive: true }));
        const request = v.http.expectOne(`${LIST_URL}/m1`);
        expect(request.request.method).toBe("DELETE");
        request.flush(null, { status: 204, statusText: "No Content" });
        await settle(v.fixture);
        expect(changed).toHaveBeenCalledOnce();
        await v.respond(v.list(), movementPage(three().slice(1)));
        expect(v.rows()).toHaveLength(2);
        expect(v.text()).toContain("2 movimientos");
    });

    it("si se cancela la confirmación no se borra ni se recarga", async () => {
        confirm.mockResolvedValue(false);
        const v = await open();
        await v.respond(v.list(), movementPage(three()));
        queryButton(v.rows()[0], "[data-testid='delete-movement']").click();
        await settle(v.fixture);
        v.http.expectNone(`${LIST_URL}/m1`);
        expect(v.lists()).toHaveLength(0);
    });

    it("un 409 al borrar deja la lista como estaba y muestra el conflicto", async () => {
        const v = await open();
        await v.respond(v.list(), movementPage(three()));
        queryButton(v.rows()[0], "[data-testid='delete-movement']").click();
        await settle(v.fixture);
        v.http
            .expectOne(`${LIST_URL}/m1`)
            .flush({ error: { code: "conflict", message: "x" } }, { status: 409, statusText: "e" });
        await settle(v.fixture);
        expect(v.rows()).toHaveLength(3);
        expect(v.lists()).toHaveLength(0);
        expect(TestBed.inject(ToastService).toasts()[0]?.message).toContain("no se puede eliminar");
    });
});
