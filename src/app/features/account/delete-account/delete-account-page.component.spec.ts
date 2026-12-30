import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import type { components } from "@app/core/api";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { ConfirmDialogService, formatMoney } from "@app/shared";
import { query, queryInput, spacedText } from "@app/testing/dom";
import { fakeAuthMethods, WITHOUT_PASSWORD } from "@app/testing/auth-methods";
import { DELETE_TIMEOUT_MS } from "./delete-account-form.component";
import { DeleteAccountPageComponent } from "./delete-account-page.component";

type Preview = components["schemas"]["AccountDeletionPreview"];

const PREVIEW = "/api/v1/auth/account-deletion";
const CODE = "/api/v1/auth/change-code";
const ME = "/api/v1/auth/me";
const DIGITS = "input[autocomplete=one-time-code]";
const PASSWORD = "input[autocomplete=current-password]";
const HOME = "dddddddd-dddd-4ddd-8ddd-dddddddd0001";
const BEACH = "dddddddd-dddd-4ddd-8ddd-dddddddd0002";
const VERIFIED = { ...USER, emailVerified: true };

function preview(patch: Partial<Preview> = {}): Preview {
    return { codeRequired: true, blockers: [], pending: [], ...patch };
}

function household(patch: Partial<Preview["pending"][number]> = {}): Preview["pending"][number] {
    return {
        groupId: HOME,
        name: "Familia Gómez",
        netInCents: 0,
        openSettlements: 0,
        openLoans: 0,
        openDebts: 0,
        ...patch,
    };
}

async function mount(user = VERIFIED, accepted = true, methods = fakeAuthMethods()) {
    const auth = fakeAuth(user);
    const confirm = vi.fn((_options: unknown) => Promise.resolve(accepted));
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            ...httpProviders(auth),
            methods.provider,
            { provide: ConfirmDialogService, useValue: { confirm } },
        ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    const fixture = TestBed.createComponent(DeleteAccountPageComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await Promise.resolve();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const type = (selector: string, value: string) => {
        const input = queryInput(el, selector);
        input.value = value;
        input.dispatchEvent(new Event("input"));
        fixture.detectChanges();
    };
    const load = async (data: Preview = preview()) => {
        http.expectOne(PREVIEW).flush(data);
        await settle(fixture);
    };
    const submit = async () => {
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(fixture);
    };
    const reply = async (url: string, status: number, headers: Record<string, string> = {}) => {
        http.expectOne(url).flush(null, { status, statusText: "ok", headers });
        await settle(fixture);
    };
    const fail = async (
        url: string,
        status: number,
        code: string,
        details: { field: string; message: string; reason?: string }[] = [],
        headers: Record<string, string> = {},
    ) => {
        const { body, init } = problem(status, code, details, headers);
        http.expectOne(url).flush(body, init);
        await settle(fixture);
    };
    return {
        fixture,
        el,
        http,
        auth,
        confirm,
        navigate,
        type,
        load,
        submit,
        reply,
        fail,
        text: () => spacedText(el),
        password: (value = "actual-1234") => {
            type(PASSWORD, value);
        },
        button: () => query(el, "[data-testid=delete-submit]") as HTMLButtonElement,
        digits: () => el.querySelector<HTMLInputElement>(DIGITS),
    };
}

// Formulario sin código, cargado y con la contraseña escrita.
async function ready(data: Preview = preview({ codeRequired: false }), accepted = true) {
    const context = await mount(VERIFIED, accepted);
    await context.load(data);
    context.password();
    return context;
}

beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
});

afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

describe("DeleteAccountPageComponent: consulta y avisos", () => {
    it("muestra el esqueleto mientras carga y los avisos de lo que se borra y se conserva", async () => {
        const { el, text, load } = await mount();
        expect(query(el, "zx-skeleton").textContent.trim()).toBe("Revisando tu cuenta…");
        expect(el.querySelector("form")).toBeNull();
        expect(query(el, "h1").textContent.trim()).toBe("Eliminar cuenta");
        expect(text()).toContain("Es inmediato y no se puede deshacer. No hay un periodo para arrepentirse.");
        const lists = [...el.querySelectorAll("section")].map((section) => ({
            title: section.querySelector("h2")?.textContent.trim(),
            items: [...section.querySelectorAll("li")].map((item) => item.textContent.trim()),
        }));
        expect(lists[0]?.title).toBe("Se borra");
        expect(lists[0]?.items).toHaveLength(7);
        expect(lists[0]?.items[5]).toBe("Los comentarios que enviaste.");
        expect(lists[0]?.items[6]).toBe("Las solicitudes de soporte sobre tu cuenta.");
        expect(lists[0]?.items[1]).toBe(
            "Tus cuentas de efectivo, débito y tarjetas, aunque tengan saldo, con sus movimientos y compras a plazos.",
        );
        expect(lists[0]?.items[3]).toBe("Tus deudas personales, incluido lo que te falte por cobrar.");
        expect(lists[1]?.title).toBe("Se conserva para los demás");
        expect(lists[1]?.items[0]).toContain("Aparecerás como «Usuario eliminado».");
        expect(lists[1]?.items.slice(1)).toEqual([
            "Los saldos de las demás personas no cambian.",
            "Un hogar en el que solo estés tú se elimina.",
        ]);
        const back = query(el, "a[href='/perfil']");
        expect(back.textContent).toContain("Volver al Perfil");
        expect(back.classList.contains("min-h-11")).toBe(true);
        await load();
        expect(el.querySelector("zx-skeleton")).toBeNull();
        expect(el.querySelector("form")).not.toBeNull();
    });

    it("si la consulta falla ofrece «Reintentar» sin formulario, y reintentar la repite", async () => {
        const { el, text, fail, load, fixture } = await mount();
        await fail(PREVIEW, 500, "internal_server_error");
        expect(el.querySelector("zx-error-state")).not.toBeNull();
        expect(el.querySelector("form")).toBeNull();
        const retry = [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Reintentar");
        retry?.click();
        await settle(fixture);
        await load();
        expect(text()).toContain("Contraseña actual");
    });

    it("cada visita vuelve a consultar", async () => {
        const first = await mount();
        await first.load();
        const second = TestBed.createComponent(DeleteAccountPageComponent);
        second.detectChanges();
        first.http.expectOne(PREVIEW);
    });

    it("sin pendientes lo dice", async () => {
        const { el, load } = await mount();
        await load(preview({ pending: [household()] }));
        expect(query(el, "[data-testid=nothing-pending]").textContent.trim()).toBe(
            "No tienes nada pendiente en tus hogares.",
        );
        expect(el.querySelector("[data-testid=pending-household]")).toBeNull();
    });

    it("por hogar muestra solo lo mayor que cero, con importes y plurales", async () => {
        const { el, text, load } = await mount();
        await load(
            preview({
                pending: [
                    household({ netInCents: -12_550, openSettlements: 1, openLoans: 2 }),
                    household({
                        groupId: BEACH,
                        name: "Casa de playa",
                        netInCents: 300_000,
                        openSettlements: 3,
                        openLoans: 1,
                        openDebts: 1,
                    }),
                ],
            }),
        );
        const blocks = [...el.querySelectorAll("[data-testid=pending-household]")].map((item) => ({
            name: item.querySelector("h3")?.textContent.trim(),
            lines: [...item.querySelectorAll("li")].map((line) => spacedText(line)),
        }));
        expect(blocks).toEqual([
            {
                name: "Familia Gómez",
                lines: [`Debes ${formatMoney(12_550)}`, "1 liquidación por cerrar", "2 préstamos activos"],
            },
            {
                name: "Casa de playa",
                lines: [
                    `Te deben ${formatMoney(300_000)}`,
                    "3 liquidaciones por cerrar",
                    "1 préstamo activo",
                    "1 deuda del hogar abierta",
                ],
            },
        ]);
        expect(text()).toContain("Quedará abierto en tus hogares");
        expect(text()).toContain("Después de borrar tu cuenta ya no podrás cerrarlo tú.");
        // Lo pendiente no impide borrar.
        expect(el.querySelector("form")).not.toBeNull();
    });

    it("varias deudas abiertas van en plural", async () => {
        const { text, load } = await mount();
        await load(preview({ pending: [household({ openDebts: 4 })] }));
        expect(text()).toContain("4 deudas del hogar abiertas");
    });
});

describe("DeleteAccountPageComponent: bloqueos", () => {
    const groupBlocker = {
        reason: "last_group_admin" as const,
        groups: [
            { id: HOME, name: "Familia Gómez" },
            { id: BEACH, name: "Casa de playa" },
        ],
    };
    const systemBlocker = { reason: "last_system_admin" as const, groups: [] };

    it("único administrador de hogares: nombra cada uno con su enlace y no hay formulario", async () => {
        const { el, text, load } = await mount();
        await load(preview({ blockers: [groupBlocker] }));
        expect(text()).toContain(
            "Antes de eliminar tu cuenta, nombra a otra persona como administradora de estos hogares. No sirve una cuenta de solo lectura.",
        );
        expect(
            [...query(el, "[data-testid=group-blocker]").querySelectorAll("a")].map((a) => [
                a.textContent.trim(),
                a.getAttribute("href"),
            ]),
        ).toEqual([
            ["Administrar miembros de Familia Gómez", `/grupo/${HOME}/ajustes`],
            ["Administrar miembros de Casa de playa", `/grupo/${BEACH}/ajustes`],
        ]);
        expect(el.querySelector("form")).toBeNull();
        expect(el.querySelector("input[type=password]")).toBeNull();
        expect(el.querySelector("[data-testid=system-blocker]")).toBeNull();
    });

    it("con ambos bloqueos muestra los dos, con «Ir a usuarios» para el del sistema", async () => {
        const { el, text, load } = await mount();
        await load(preview({ blockers: [systemBlocker, groupBlocker] }));
        expect(text()).toContain(
            "Eres el único administrador del sistema de Zaldeo. Nombra a otro antes de eliminar tu cuenta.",
        );
        const users = query(el, "[data-testid=system-blocker] a");
        expect(users.textContent.trim()).toBe("Ir a usuarios");
        expect(users.getAttribute("href")).toBe("/administracion/usuarios");
        expect(el.querySelector("[data-testid=group-blocker]")).not.toBeNull();
        expect(el.querySelector("form")).toBeNull();
        expect(query(el, "[aria-live=polite] h2").textContent.trim()).toBe("Antes de continuar");
    });

    it("un 409 vuelve a consultar, muestra los bloqueos y les da el foco", async () => {
        const context = await ready();
        await context.submit();
        await context.fail(PREVIEW, 409, "conflict", [{ field: "x", message: "x", reason: "last_group_admin" }]);
        await context.load(preview({ codeRequired: false, blockers: [groupBlocker] }));
        expect(context.el.querySelector("form")).toBeNull();
        expect(context.el.querySelector("[data-testid=group-blocker]")).not.toBeNull();
        expect(document.activeElement?.id).toBe("delete-blocked-title");
        expect(context.navigate).not.toHaveBeenCalled();
    });

    it("un 409 sin bloqueos al consultar de nuevo pide intentarlo otra vez", async () => {
        const context = await ready();
        await context.submit();
        await context.fail(PREVIEW, 409, "conflict");
        await context.load(preview({ codeRequired: false }));
        expect(context.text()).toContain("No se pudo eliminar la cuenta. Inténtalo de nuevo.");
        expect(context.el.querySelector("form")).not.toBeNull();
    });
});

describe("DeleteAccountFormComponent: confirmación", () => {
    it("con código: «Continuar» lo pide con el propósito delete_account y 202 abre el campo", async () => {
        const context = await mount();
        await context.load();
        expect(context.button().textContent.trim()).toBe("Continuar");
        context.password();
        await context.submit();
        const request = context.http.expectOne(CODE);
        expect(request.request.body).toEqual({ purpose: "delete_account", currentPassword: "actual-1234" });
        request.flush(null, { status: 202, statusText: "Accepted" });
        await settle(context.fixture);
        expect(context.digits()).not.toBeNull();
        expect(context.button().textContent.trim()).toBe("Eliminar mi cuenta");
        expect(context.confirm).not.toHaveBeenCalled();
        context.type(DIGITS, " 123 456 ");
        await context.submit();
        expect(context.confirm).toHaveBeenCalledExactlyOnceWith({
            title: "¿Eliminar tu cuenta?",
            message: "Se borrarán tus datos privados y se cerrarán todas tus sesiones. No se puede deshacer.",
            confirmLabel: "Eliminar mi cuenta",
            destructive: true,
            icon: "delete_forever",
        });
        const post = context.http.expectOne(PREVIEW);
        expect(post.request.method).toBe("POST");
        expect(post.request.body).toEqual({ currentPassword: "actual-1234", code: "123456" });
        expect(post.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
    });

    it("204 de change-code pasa directo al diálogo, sin campo ni code", async () => {
        const context = await mount(VERIFIED, false);
        await context.load();
        context.password();
        await context.submit();
        await context.reply(CODE, 204);
        expect(context.confirm).toHaveBeenCalledTimes(1);
        expect(context.digits()).toBeNull();
        expect(context.button().textContent.trim()).toBe("Eliminar mi cuenta");
        context.http.expectNone(PREVIEW);
    });

    it("sin código exigido no pide ninguno y envía solo la contraseña", async () => {
        const context = await ready();
        expect(context.button().textContent.trim()).toBe("Eliminar mi cuenta");
        await context.submit();
        context.http.expectNone(CODE);
        expect(context.http.expectOne(PREVIEW).request.body).toEqual({ currentPassword: "actual-1234" });
    });

    it("sin contraseña marca el campo y no abre el diálogo ni envía", async () => {
        const context = await mount();
        await context.load(preview({ codeRequired: false }));
        await context.submit();
        expect(context.text()).toContain("Escribe tu contraseña actual.");
        expect(context.confirm).not.toHaveBeenCalled();
        context.http.expectNone(PREVIEW);
    });

    it("cancelar no envía, conserva lo escrito y devuelve el foco al botón", async () => {
        const context = await ready(preview({ codeRequired: false }), false);
        await context.submit();
        context.http.expectNone(PREVIEW);
        expect(queryInput(context.el, PASSWORD).value).toBe("actual-1234");
        expect(document.activeElement).toBe(context.button());
        expect(context.navigate).not.toHaveBeenCalled();
    });

    it("dos envíos seguidos abren un diálogo y mandan una sola petición", async () => {
        const context = await ready();
        const form = query(context.el, "form");
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        form.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(context.fixture);
        await context.submit();
        expect(context.confirm).toHaveBeenCalledTimes(1);
        expect(context.http.match(PREVIEW)).toHaveLength(1);
        expect(context.button().textContent).toContain("Eliminando…");
        expect(queryInput(context.el, PASSWORD).disabled).toBe(true);
    });

    it("sin confirmar el correo avisa con «Enviar correo» y sin formulario; al confirmar aparece", async () => {
        const context = await mount(USER);
        await context.load();
        expect(context.text()).toContain("Para eliminar tu cuenta, primero confirma tu correo ana@example.com.");
        expect(context.text()).toContain("Si el correo está mal escrito, pide ayuda al administrador del sistema.");
        expect(context.el.querySelector("[data-testid=resend-verification]")?.textContent.trim()).toBe("Enviar correo");
        expect(context.el.querySelector("form")).toBeNull();
        context.auth.user.set(VERIFIED);
        await settle(context.fixture);
        expect(context.el.querySelector("form")).not.toBeNull();
    });

    it("sin código exigido, el correo sin confirmar no estorba", async () => {
        const context = await mount(USER);
        await context.load(preview({ codeRequired: false }));
        expect(context.el.querySelector("form")).not.toBeNull();
    });

    it("422 email_not_verified cambia al aviso y relee la cuenta", async () => {
        const context = await mount();
        await context.load();
        context.password();
        await context.submit();
        await context.fail(CODE, 422, "unprocessable_entity", [
            { field: "purpose", message: "x", reason: "email_not_verified" },
        ]);
        expect(context.el.querySelector("form")).toBeNull();
        expect(context.text()).toContain("primero confirma tu correo");
        context.http.expectOne(ME);
    });

    it.each(["current_password_required", "current_password_incorrect"])(
        "422 %s marca la contraseña",
        async (reason) => {
            const context = await ready();
            await context.submit();
            await context.fail(PREVIEW, 422, "unprocessable_entity", [
                { field: "currentPassword", message: "x", reason },
            ]);
            expect(queryInput(context.el, PASSWORD).getAttribute("aria-invalid")).toBe("true");
            expect(context.button().textContent.trim()).toBe("Eliminar mi cuenta");
            expect(context.auth.logout).not.toHaveBeenCalled();
        },
    );

    it("422 code_required abre el paso del código con «Escribe el código»", async () => {
        const context = await ready();
        await context.submit();
        await context.fail(PREVIEW, 422, "unprocessable_entity", [
            { field: "code", message: "x", reason: "code_required" },
        ]);
        expect(context.digits()).not.toBeNull();
        expect(context.text()).toContain("Escribe el código");
    });

    it("422 code_invalid_or_expired marca el código", async () => {
        const context = await mount();
        await context.load();
        context.password();
        await context.submit();
        await context.reply(CODE, 202);
        context.type(DIGITS, "123456");
        await context.submit();
        await context.fail(PREVIEW, 422, "unprocessable_entity", [
            { field: "code", message: "x", reason: "code_invalid_or_expired" },
        ]);
        expect(context.text()).toContain("El código no es correcto o ya venció.");
        expect(context.digits()?.getAttribute("aria-invalid")).toBe("true");
    });

    it("400 marca el campo", async () => {
        const context = await ready();
        await context.submit();
        await context.fail(PREVIEW, 400, "invalid_request", [{ field: "currentPassword", message: "Required." }]);
        expect(queryInput(context.el, PASSWORD).getAttribute("aria-invalid")).toBe("true");
    });

    it("429 muestra la cuenta atrás y bloquea el botón", async () => {
        const context = await ready();
        await context.submit();
        await context.fail(PREVIEW, 429, "too_many_requests", [], { "Retry-After": "45" });
        expect(query(context.el, "[data-testid=retry-clock]").textContent.trim()).toBe("00:45");
        expect(context.button().getAttribute("aria-disabled")).toBe("true");
        await context.submit();
        context.http.expectNone(PREVIEW);
    });

    it.each([500, 503])("%i muestra el mensaje y permite reintentar", async (status) => {
        const context = await ready();
        await context.submit();
        await context.fail(PREVIEW, status, status === 500 ? "internal_server_error" : "service_unavailable");
        expect(context.el.querySelector("zx-alert[role=alert]")).not.toBeNull();
        expect(context.text()).not.toContain("No sabemos si tu cuenta se eliminó.");
        context.http.expectNone(PREVIEW);
        await context.submit();
        context.http.expectOne(PREVIEW);
    });

    it.each([0, 502, 504])("estado %i: no se sabe si se eliminó y nada se reintenta solo", async (status) => {
        const context = await ready();
        await context.submit();
        const request = context.http.expectOne(PREVIEW);
        if (status === 0) {
            request.error(new ProgressEvent("error"));
        } else {
            request.flush(null, { status, statusText: "bad" });
        }
        await settle(context.fixture);
        expect(context.text()).toContain(
            "No sabemos si tu cuenta se eliminó. Recarga la página: si ya no puedes entrar, se eliminó.",
        );
        context.http.expectNone(PREVIEW);
    });

    it("tiempo agotado: el mismo aviso de resultado desconocido", async () => {
        const context = await ready();
        vi.useFakeTimers();
        query(context.el, "form").dispatchEvent(new Event("submit", { cancelable: true }));
        await vi.advanceTimersByTimeAsync(0);
        await vi.advanceTimersByTimeAsync(DELETE_TIMEOUT_MS);
        context.fixture.detectChanges();
        expect(context.text()).toContain("No sabemos si tu cuenta se eliminó.");
    });

    it("401 renueva una vez y repite con el token nuevo", async () => {
        const context = await ready();
        context.auth.handleUnauthorized.mockResolvedValue({ kind: "token", token: "n" } as never);
        await context.submit();
        await context.fail(PREVIEW, 401, "unauthorized");
        expect(context.auth.handleUnauthorized).toHaveBeenCalledExactlyOnceWith("aaa.bbb.ccc");
        await context.fail(PREVIEW, 401, "unauthorized");
        expect(context.auth.handleUnauthorized).toHaveBeenCalledTimes(1);
        context.http.expectNone(PREVIEW);
    });
});

describe("DeleteAccountFormComponent: espera y reenvío del código", () => {
    async function asking() {
        const context = await mount();
        await context.load();
        context.password();
        await context.submit();
        return context;
    }

    it("429 al pedir bloquea «Continuar» y ofrece «Ya tengo un código», que abre el campo sin pedir", async () => {
        const context = await asking();
        await context.fail(CODE, 429, "too_many_requests", [], { "Retry-After": "120" });
        expect(context.button().getAttribute("aria-disabled")).toBe("true");
        const offer = [...context.el.querySelectorAll("button")].find(
            (b) => b.textContent.trim() === "Ya tengo un código",
        );
        offer?.click();
        await settle(context.fixture);
        expect(context.digits()).not.toBeNull();
        context.http.expectNone(CODE);
    });

    it("con un envío reciente, otra visita abre el campo sin pedir otro código", async () => {
        const first = await asking();
        await first.reply(CODE, 202);
        expect(first.el.querySelector("[data-testid=code-clock]")).not.toBeNull();
        first.fixture.destroy();
        const second = TestBed.createComponent(DeleteAccountPageComponent);
        document.body.append(second.nativeElement as HTMLElement);
        second.detectChanges();
        first.http.expectOne(PREVIEW).flush(preview());
        await settle(second);
        const el = second.nativeElement as HTMLElement;
        const input = queryInput(el, PASSWORD);
        input.value = "actual-1234";
        input.dispatchEvent(new Event("input"));
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(second);
        expect(el.querySelector(DIGITS)).not.toBeNull();
        first.http.expectNone(CODE);
    });

    it("«Reenviar código» pide otro con el mismo propósito cuando vence la espera", async () => {
        vi.useFakeTimers();
        const context = await asking();
        await context.reply(CODE, 202);
        await vi.advanceTimersByTimeAsync(60_000);
        await settle(context.fixture);
        (query(context.el, "[data-testid=resend-code]") as HTMLButtonElement).click();
        await settle(context.fixture);
        expect(context.http.expectOne(CODE).request.body).toEqual({
            purpose: "delete_account",
            currentPassword: "actual-1234",
        });
    });
});

describe("DeleteAccountFormComponent: al terminar", () => {
    it("204: cierra la sesión sin logout, borra lo guardado salvo el tema y abre la despedida", async () => {
        const context = await ready();
        const id = VERIFIED.id;
        const local = ["zx.refresh-hint", "zx.prefs", "zx.tz-prompt", `zx.household.${id}`];
        const session = [
            "zx.session",
            "zx.invitation",
            `zx.email-cooldown.reset.${id}`,
            `zx.email-cooldown.code-password.${id}`,
        ];
        local.forEach((key) => {
            localStorage.setItem(key, "x");
        });
        session.forEach((key) => {
            sessionStorage.setItem(key, "x");
        });
        localStorage.setItem("zx.theme", "dark");
        localStorage.setItem("zx.household.otra-persona", "x");
        sessionStorage.setItem("zx.email-cooldown.reset.otra-persona", "x");
        await context.submit();
        await context.reply(PREVIEW, 204);
        expect(context.auth.closeDeletedAccount).toHaveBeenCalledTimes(1);
        expect(context.auth.logout).not.toHaveBeenCalled();
        expect(local.map((key) => localStorage.getItem(key))).toEqual([null, null, null, null]);
        expect(session.map((key) => sessionStorage.getItem(key))).toEqual([null, null, null, null]);
        expect(localStorage.getItem("zx.theme")).toBe("dark");
        expect(localStorage.getItem("zx.household.otra-persona")).toBe("x");
        expect(sessionStorage.getItem("zx.email-cooldown.reset.otra-persona")).toBe("x");
        expect(context.navigate).toHaveBeenCalledExactlyOnceWith(
            [{ outlets: { primary: ["acceso", "cuenta-eliminada"], modal: null } }],
            { replaceUrl: true },
        );
    });
});

describe("DeleteAccountPageComponent: cuenta sin contraseña", () => {
    const firstErased = (el: HTMLElement) => el.querySelector("section li")?.textContent.trim();

    it.each([
        [WITHOUT_PASSWORD, "Tu nombre, correo, preferencias y el vínculo con Google."],
        [
            { ...WITHOUT_PASSWORD, hasPassword: true },
            "Tu nombre, correo, contraseña, preferencias y el vínculo con Google.",
        ],
        [{ ...WITHOUT_PASSWORD, google: null }, "Tu nombre, correo y preferencias."],
    ])("la primera línea de «Se borra» según la cuenta (%o)", async (value, line) => {
        const { el } = await mount(VERIFIED, true, fakeAuthMethods(value));
        expect(firstErased(el)).toBe(line);
    });

    it("pide solo el código, confirma y borra sin currentPassword", async () => {
        const context = await mount(VERIFIED, true, fakeAuthMethods(WITHOUT_PASSWORD));
        const { el, load, submit, http, fixture, type, confirm, button } = context;
        await load();
        expect(el.querySelector(PASSWORD)).toBeNull();
        expect(button().textContent.trim()).toBe("Continuar");
        await submit();
        const code = http.expectOne(CODE);
        expect(code.request.body).toEqual({ purpose: "delete_account" });
        code.flush(null, { status: 202, statusText: "Accepted" });
        await settle(fixture);
        type(DIGITS, "123456");
        await submit();
        expect(confirm).toHaveBeenCalledTimes(1);
        const request = http.expectOne("/api/v1/auth/account-deletion");
        expect(request.request.method).toBe("POST");
        expect(request.request.body).toEqual({ code: "123456" });
    });

    it("si la contraseña se creó en otro dispositivo, el 422 hace aparecer su campo con el mensaje", async () => {
        const methods = fakeAuthMethods(WITHOUT_PASSWORD);
        const context = await mount(VERIFIED, true, methods);
        const { el, load, submit, text, fail } = context;
        await load();
        await submit();
        await fail(CODE, 422, "unprocessable_entity", [
            { field: "currentPassword", message: "x", reason: "current_password_required" },
        ]);
        expect(methods.passwordSaved).toHaveBeenCalledTimes(1);
        expect(queryInput(el, PASSWORD).getAttribute("aria-invalid")).toBe("true");
        expect(text()).toContain("Escribe tu contraseña actual.");
    });

    it("el código y la contraseña se abren dentro de un contenedor que crece", async () => {
        const context = await mount();
        const { el, load, submit, password, reply } = context;
        await load();
        expect(el.querySelector("zx-reveal zx-password-field")).not.toBeNull();
        password();
        await submit();
        await reply(CODE, 202);
        expect(el.querySelector("zx-reveal.zx-reveal > div > zx-email-code-field")).not.toBeNull();
    });

    it("sin envío de correo queda deshabilitada y no pide nada", async () => {
        const context = await mount(VERIFIED, true, fakeAuthMethods({ ...WITHOUT_PASSWORD, codeRequired: false }));
        const { load, submit, http, text, button } = context;
        await load(preview({ codeRequired: false }));
        expect(text()).toContain("Ahora no podemos enviar correos");
        expect(button().getAttribute("aria-disabled")).toBe("true");
        await submit();
        http.expectNone(CODE);
        http.expectNone((request) => request.method === "POST");
    });

    it("con correo sin confirmar muestra el aviso con reenvío", async () => {
        const { el, load, text } = await mount(USER, true, fakeAuthMethods(WITHOUT_PASSWORD));
        await load();
        expect(text()).toContain("primero confirma tu correo");
        expect(el.querySelector("zx-resend-verification")).not.toBeNull();
    });

    it("sin saber cómo entra la cuenta no hay formulario: esqueleto y después error con «Reintentar»", async () => {
        const methods = fakeAuthMethods(null);
        const { el, load, fixture } = await mount(VERIFIED, true, methods);
        await load();
        expect(el.querySelector("form")).toBeNull();
        expect(el.querySelector("zx-skeleton")).not.toBeNull();
        methods.error.set(new Error("x"));
        fixture.detectChanges();
        expect(el.querySelector("zx-error-state")?.textContent).toContain("Reintentar");
    });
});
