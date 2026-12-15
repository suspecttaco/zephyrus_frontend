import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { ConfirmDialogService, ToastService } from "@app/shared";
import { query } from "@app/testing/dom";
import { account, creditAccount } from "./account-fixtures";
import type { Account } from "./account-model";
import { AccountsPageComponent } from "./accounts-page.component";

const A = account({ id: "a", name: "Nómina BBVA" });
const B = creditAccount({ id: "b", name: "Tarjeta Oro" });

function setup(role: GlobalRole = "MEMBER", answer = true) {
    const confirm = vi.fn().mockResolvedValue(answer);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: { role: signal(role) } },
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const fixture = TestBed.createComponent(AccountsPageComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        el,
        confirm,
        http: TestBed.inject(HttpTestingController),
        toasts: TestBed.inject(ToastService),
        names: () => [...el.querySelectorAll("h3")].map((heading) => heading.textContent.trim()),
        text: () => el.textContent.replace(/\s+/g, " "),
    };
}

async function settle(fixture: ComponentFixture<unknown>) {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

async function load(env: ReturnType<typeof setup>, list: Account[]) {
    env.http.expectOne("/api/v1/accounts").flush(list);
    await settle(env.fixture);
}

afterEach(() => {
    document.body.replaceChildren();
    TestBed.inject(ToastService).clear();
});

describe("AccountsPageComponent", () => {
    it("muestra el título «Mis cuentas» con el subtítulo de privacidad", async () => {
        const env = setup();
        await load(env, [A]);
        expect(query(env.el, "h1").textContent.trim()).toBe("Mis cuentas");
        expect(env.text()).toContain("Tus cuentas personales nunca aparecen en las vistas compartidas del grupo.");
    });

    describe("estados", () => {
        it("mientras la respuesta está pendiente muestra el esqueleto", () => {
            const { el, http } = setup();
            expect(el.querySelector("zx-skeleton")).not.toBeNull();
            expect(el.querySelector("zx-account-card")).toBeNull();
            http.expectOne("/api/v1/accounts");
        });

        it("sin cuentas muestra «Todavía no tienes cuentas» con la acción «Nueva cuenta»", async () => {
            const env = setup();
            await load(env, []);
            expect(env.el.querySelector("zx-skeleton")).toBeNull();
            const empty = query(env.el, "zx-empty-state");
            expect(empty.textContent).toContain("Todavía no tienes cuentas");
            expect(query(empty, "a").getAttribute("href")).toBe("/cuentas/nueva");
            expect(query(empty, "a").textContent).toContain("Nueva cuenta");
        });

        it.each([
            ["500", { status: 500, statusText: "err" }, { error: { code: "internal_server_error", message: "x" } }],
            ["red", { status: 0, statusText: "" }, new ProgressEvent("error")],
        ])("con error (%s) muestra zx-error-state y «Reintentar» repite GET /accounts", async (_n, init, body) => {
            const env = setup();
            env.http.expectOne("/api/v1/accounts").flush(body, init);
            await settle(env.fixture);
            const state = query(env.el, "zx-error-state");
            expect(state).toBeTruthy();
            const retry = [...state.querySelectorAll("button")].find((b) => b.textContent.trim() === "Reintentar");
            expect(retry).toBeTruthy();
            retry?.click();
            env.fixture.detectChanges();
            expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
            await load(env, [A]);
            expect(env.names()).toEqual(["Nómina BBVA"]);
            expect(env.el.querySelector("zx-error-state")).toBeNull();
        });
    });

    it("las tarjetas entran escalonadas y salen con animación de elemento", async () => {
        const env = setup();
        await load(env, [account({ id: "1", name: "A" }), account({ id: "2", name: "B" })]);
        const cards = [...env.el.querySelectorAll<HTMLElement>("zx-account-card")];
        expect(cards.every((card) => card.classList.contains("zx-item-in"))).toBe(true);
        expect(cards.map((card) => card.style.getPropertyValue("--zx-index"))).toEqual(["0", "1"]);
        expect(query(env.el, ".zx-content-in").contains(cards[0] ?? null)).toBe(true);
    });

    it("ordena por nombre con reglas es-MX (acentos y mayúsculas)", async () => {
        const env = setup();
        await load(env, [
            account({ id: "1", name: "zeta" }),
            account({ id: "2", name: "Ángel" }),
            account({ id: "3", name: "Banco" }),
            account({ id: "4", name: "ahorro" }),
        ]);
        expect(env.names()).toEqual(["ahorro", "Ángel", "Banco", "zeta"]);
    });

    it("la cabecera ofrece «Nueva cuenta» hacia /cuentas/nueva", async () => {
        const env = setup();
        await load(env, [A]);
        const link = query(env.el, "zx-page-header a");
        expect(link.textContent).toContain("Nueva cuenta");
        expect(link.getAttribute("href")).toBe("/cuentas/nueva");
    });

    describe("lector", () => {
        it("no ve «Nueva cuenta», «Editar» ni «Eliminar»", async () => {
            const env = setup("READER");
            await load(env, [A, B]);
            expect(env.text()).not.toContain("Nueva cuenta");
            expect(env.el.querySelector("[aria-label^='Editar']")).toBeNull();
            expect(env.el.querySelector("[aria-label^='Eliminar']")).toBeNull();
            expect(env.names()).toHaveLength(2);
        });

        it("con lista vacía ve el texto sin acción", async () => {
            const env = setup("READER");
            await load(env, []);
            const empty = query(env.el, "zx-empty-state");
            expect(empty.textContent).toContain("Todavía no tienes cuentas");
            expect(empty.querySelector("a")).toBeNull();
        });
    });

    describe("baja", () => {
        const remove = (env: ReturnType<typeof setup>, name: string) => {
            query(env.el, `button[aria-label='Eliminar ${name}']`).click();
        };

        it("cancelar no llama a la API y la tarjeta sigue", async () => {
            const env = setup("MEMBER", false);
            await load(env, [A, B]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            expect(env.confirm).toHaveBeenCalledExactlyOnceWith({
                title: '¿Eliminar "Nómina BBVA"?',
                message:
                    "Solo se pueden eliminar cuentas sin movimientos, sin compras a meses ni pagos recurrentes y con saldo en cero. Esta acción no se puede deshacer.",
                confirmLabel: "Eliminar cuenta",
                destructive: true,
                icon: "delete",
            });
            env.http.expectNone("/api/v1/accounts/a");
            expect(env.names()).toHaveLength(2);
        });

        it("204 retira la tarjeta, avisa «Cuenta eliminada.» y mueve el foco al encabezado de la lista", async () => {
            const env = setup();
            await load(env, [A, B]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            const req = env.http.expectOne("/api/v1/accounts/a");
            expect(req.request.method).toBe("DELETE");
            req.flush(null, { status: 204, statusText: "No Content" });
            await settle(env.fixture);
            expect(env.names()).toEqual(["Tarjeta Oro"]);
            expect(env.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([["success", "Cuenta eliminada."]]);
            expect(document.activeElement).toBe(query(env.el, "#accounts-list-heading"));
        });

        it("retirar la última cuenta deja el estado vacío", async () => {
            const env = setup();
            await load(env, [A]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            env.http.expectOne("/api/v1/accounts/a").flush(null, { status: 204, statusText: "No Content" });
            await settle(env.fixture);
            expect(env.el.querySelector("zx-empty-state")).not.toBeNull();
        });

        it("409 muestra el aviso literal y la tarjeta sigue", async () => {
            const env = setup();
            await load(env, [A, B]);
            remove(env, "Tarjeta Oro");
            await settle(env.fixture);
            env.http
                .expectOne("/api/v1/accounts/b")
                .flush({ error: { code: "conflict", message: "x" } }, { status: 409, statusText: "Conflict" });
            await settle(env.fixture);
            expect(env.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([
                [
                    "error",
                    "No se puede eliminar «Tarjeta Oro»: tiene movimientos, compras a meses, pagos recurrentes o saldo distinto de cero.",
                ],
            ]);
            expect(env.names()).toHaveLength(2);
        });

        it("404 informa «La cuenta ya no existe.» y retira la tarjeta", async () => {
            const env = setup();
            await load(env, [A, B]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            env.http
                .expectOne("/api/v1/accounts/a")
                .flush({ error: { code: "not_found", message: "x" } }, { status: 404, statusText: "Not Found" });
            await settle(env.fixture);
            expect(env.toasts.toasts().map((t) => t.message)).toEqual(["La cuenta ya no existe."]);
            expect(env.names()).toEqual(["Tarjeta Oro"]);
        });

        it("error de red muestra describeApiError y conserva la tarjeta", async () => {
            const env = setup();
            await load(env, [A]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            env.http.expectOne("/api/v1/accounts/a").error(new ProgressEvent("error"));
            await settle(env.fixture);
            expect(env.toasts.toasts().map((t) => [t.variant, t.message])).toEqual([
                ["error", "No hay conexión con el servidor. Revisa tu red."],
            ]);
            expect(env.names()).toEqual(["Nómina BBVA"]);
        });

        it("403 muestra «No tienes permiso para hacer esto.»", async () => {
            const env = setup();
            await load(env, [A]);
            remove(env, "Nómina BBVA");
            await settle(env.fixture);
            env.http
                .expectOne("/api/v1/accounts/a")
                .flush({ error: { code: "forbidden", message: "x" } }, { status: 403, statusText: "Forbidden" });
            await settle(env.fixture);
            expect(env.toasts.toasts().map((t) => t.message)).toEqual(["No tienes permiso para hacer esto."]);
        });
    });
});
