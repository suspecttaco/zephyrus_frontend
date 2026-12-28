import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { Component } from "@angular/core";
import { Router } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { LoginFormComponent } from "./login-form.component";
import { queryInput, queryButton } from "@app/testing/dom";
import { fakeGoogle } from "@app/testing/google";

@Component({
    imports: [LoginFormComponent],
    template: `<zx-login-form [returnTo]="returnTo()" />`,
})
class HostComponent {
    readonly returnTo = signal<string | null>(null);
}

function problem(
    status: number,
    code: Parameters<typeof makeError>[1],
    details: { field: string; message: string }[] = [],
) {
    return makeError(status, code, details);
}

function makeError(
    status: number,
    code: ConstructorParameters<typeof ApiError>[1],
    details: { field: string; message: string }[] = [],
    retryAfter: number | null = null,
) {
    return new ApiError(status, code, "x", details, null, retryAfter);
}

function setup(google = fakeGoogle()) {
    const login = vi
        .fn<(input: { email: string; password: string; remember?: boolean }) => Promise<void>>()
        .mockResolvedValue(undefined);
    const navigateByUrl = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
        providers: [
            { provide: AuthService, useValue: { login } },
            { provide: Router, useValue: { navigateByUrl } },
            ...google.providers,
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, login, navigateByUrl, el, ui: ui(fixture, el) };
}

function ui(fixture: ComponentFixture<HostComponent>, el: HTMLElement) {
    const inputs = () => ({
        email: queryInput(el, 'input[type="email"]'),
        password: queryInput(el, "input[autocomplete$=password]"),
    });
    return {
        inputs,
        button: () => queryButton(el, 'button[type="submit"]'),
        alerts: () => [...el.querySelectorAll("zx-alert")],
        type(field: "email" | "password", value: string) {
            const input = inputs()[field];
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        errorsFor(field: "email" | "password") {
            const describedBy = inputs()[field].getAttribute("aria-describedby");
            const list = describedBy ? el.querySelector<HTMLElement>(`ul[id="${describedBy}"]`) : null;
            return list ? [...list.querySelectorAll("li")].map((li) => li.textContent.replace("error", "").trim()) : [];
        },
    };
}

async function settle(fixture: ComponentFixture<HostComponent>) {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
});

describe("LoginFormComponent", () => {
    it("usa los autocompletados correctos, type=email y novalidate", () => {
        const { el, ui } = setup();
        expect(ui.inputs().email.getAttribute("autocomplete")).toBe("username");
        expect(ui.inputs().email.type).toBe("email");
        expect(ui.inputs().password.getAttribute("autocomplete")).toBe("current-password");
        expect(el.querySelector("form")?.hasAttribute("novalidate")).toBe(true);
        expect(ui.button().textContent.trim()).toBe("Entrar a Zaldeo");
    });

    it("con campos vacíos no llama a la API, muestra los textos y enfoca el primero inválido", async () => {
        const { login, ui } = setup();
        await ui.submit();
        expect(login).not.toHaveBeenCalled();
        expect(ui.errorsFor("email")).toEqual(["Escribe tu correo electrónico."]);
        expect(ui.errorsFor("password")).toEqual(["Escribe tu contraseña."]);
        expect(ui.inputs().email.getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(ui.inputs().email);
    });

    it("con el correo escrito y la contraseña vacía enfoca la contraseña", async () => {
        const { login, ui } = setup();
        ui.type("email", "ana@example.com");
        await ui.submit();
        expect(login).not.toHaveBeenCalled();
        expect(ui.errorsFor("email")).toEqual([]);
        expect(document.activeElement).toBe(ui.inputs().password);
    });

    it("éxito: envía el correo tal cual (sin pasar a minúsculas) y la contraseña sin recortar y navega a / por omisión", async () => {
        const { login, navigateByUrl, ui } = setup();
        ui.type("email", "Ana@Example.com");
        ui.type("password", "  clave1  ");
        await ui.submit();
        expect(login).toHaveBeenCalledExactlyOnceWith({
            email: "Ana@Example.com",
            password: "  clave1  ",
            remember: false,
        });
        expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith("/", { replaceUrl: true });
    });

    it("ofrece la casilla «Mantener sesión» desmarcada, entre la contraseña y el botón", () => {
        const { el } = setup();
        const checkbox = el.querySelector<HTMLInputElement>('zx-checkbox input[type="checkbox"]');
        expect(checkbox?.checked).toBe(false);
        expect(el.querySelector("zx-checkbox")?.textContent).toContain("Mantener sesión iniciada en este equipo");
        const order = [...el.querySelectorAll("zx-password-field, zx-checkbox, button[type=submit]")].map((node) =>
            node.tagName.toLowerCase(),
        );
        expect(order).toEqual(["zx-password-field", "zx-checkbox", "button"]);
    });

    it("marcar la casilla viaja como remember: true", async () => {
        const { login, el, fixture, ui } = setup();
        ui.type("email", "a@b.c");
        ui.type("password", "x");
        el.querySelector<HTMLInputElement>('zx-checkbox input[type="checkbox"]')?.click();
        fixture.detectChanges();
        await ui.submit();
        expect(login).toHaveBeenCalledExactlyOnceWith({ email: "a@b.c", password: "x", remember: true });
    });

    it("ante un 401 conserva la casilla marcada y el correo", async () => {
        const { login, el, fixture, ui } = setup();
        login.mockRejectedValue(problem(401, "unauthorized"));
        ui.type("email", "a@b.c");
        ui.type("password", "mala");
        el.querySelector<HTMLInputElement>('zx-checkbox input[type="checkbox"]')?.click();
        fixture.detectChanges();
        await ui.submit();
        expect(el.querySelector<HTMLInputElement>('zx-checkbox input[type="checkbox"]')?.checked).toBe(true);
        expect(ui.inputs().email.value).toBe("a@b.c");
    });

    it("éxito: navega a un retorno interno seguro", async () => {
        const { host, fixture, navigateByUrl, ui } = setup();
        host.returnTo.set("/cuentas?x=1");
        fixture.detectChanges();
        ui.type("email", "a@b.c");
        ui.type("password", "x");
        await ui.submit();
        expect(navigateByUrl).toHaveBeenCalledWith("/cuentas?x=1", { replaceUrl: true });
    });

    it.each(["//evil.com", "https://evil.com", "/\\evil.com"])("ignora el retorno inseguro %s", async (retorno) => {
        const { host, fixture, navigateByUrl, ui } = setup();
        host.returnTo.set(retorno);
        fixture.detectChanges();
        ui.type("email", "a@b.c");
        ui.type("password", "x");
        await ui.submit();
        expect(navigateByUrl).toHaveBeenCalledWith("/", { replaceUrl: true });
    });

    it("401: aviso específico, contraseña vacía y enfocada, correo conservado", async () => {
        const { login, ui } = setup();
        login.mockRejectedValue(problem(401, "unauthorized"));
        ui.type("email", "ana@example.com");
        ui.type("password", "mala");
        await ui.submit();
        const alert = ui.alerts()[0];
        expect(alert.getAttribute("role")).toBe("alert");
        expect(alert.textContent).toContain("El correo o la contraseña no son correctos.");
        expect(alert.textContent).not.toContain("Tu sesión no es válida");
        expect(ui.inputs().password.value).toBe("");
        expect(document.activeElement).toBe(ui.inputs().password);
        expect(ui.inputs().email.value).toBe("ana@example.com");
    });

    it("400 con detalles: todos los mensajes traducidos bajo cada campo y foco al primero", async () => {
        const { login, ui } = setup();
        login.mockRejectedValue(
            problem(400, "invalid_request", [
                { field: "email", message: "Must be a valid email address." },
                { field: "password", message: "Must be at most 72 bytes long." },
                { field: "password", message: "Required." },
            ]),
        );
        ui.type("email", "nope");
        ui.type("password", "x");
        await ui.submit();
        expect(ui.errorsFor("email")).toEqual(["Escribe un correo electrónico válido."]);
        expect(ui.errorsFor("password")).toEqual([
            "La contraseña no puede superar 72 bytes (los acentos y emojis ocupan más de uno).",
            "Escribe tu contraseña.",
        ]);
        expect(ui.alerts()).toHaveLength(0);
        expect(document.activeElement).toBe(ui.inputs().email);
        expect(ui.inputs().email.value).toBe("nope");
    });

    it("un error de campo desaparece al editar ese campo", async () => {
        const { login, ui } = setup();
        login.mockRejectedValue(
            problem(400, "invalid_request", [{ field: "email", message: "Must be a valid email address." }]),
        );
        ui.type("email", "nope");
        ui.type("password", "x");
        await ui.submit();
        expect(ui.errorsFor("email")).toHaveLength(1);
        ui.type("email", "nope@");
        expect(ui.errorsFor("email")).toEqual([]);
    });

    it("400 sin campo o con claves ajenas muestra el aviso del formulario sin eco de la clave", async () => {
        const { login, ui } = setup();
        login.mockRejectedValue(
            problem(400, "invalid_request", [
                { field: "body", message: "Required." },
                { field: "role", message: "Unknown field." },
            ]),
        );
        ui.type("email", "a@b.c");
        ui.type("password", "x");
        await ui.submit();
        const alert = ui.alerts()[0];
        expect(alert.textContent).toContain("Revisa los datos e inténtalo de nuevo.");
        expect(alert.textContent).not.toContain("role");
    });

    it("400 sin details usa describeApiError", async () => {
        const { login, ui } = setup();
        login.mockRejectedValue(problem(400, "invalid_request"));
        ui.type("email", "a@b.c");
        ui.type("password", "x");
        await ui.submit();
        expect(ui.alerts()[0]?.textContent).toContain("Revisa los datos e inténtalo de nuevo.");
    });

    it.each([
        [0, "network_error", "No hay conexión con el servidor. Revisa tu red."],
        [500, "internal_server_error", "Algo salió mal de nuestro lado. Inténtalo más tarde."],
        [413, "payload_too_large", "La información enviada es demasiado grande."],
        [415, "unsupported_media_type", "El formato enviado no es compatible."],
    ] as const)("con %i muestra describeApiError y conserva lo escrito", async (status, code, text) => {
        const { login, ui } = setup();
        login.mockRejectedValue(problem(status, code));
        ui.type("email", "a@b.c");
        ui.type("password", "clave");
        await ui.submit();
        expect(ui.alerts()[0]?.textContent).toContain(text);
        expect(ui.inputs().password.value).toBe("clave");
        expect(ui.inputs().email.value).toBe("a@b.c");
    });

    it("el aviso del formulario desaparece al enviar de nuevo", async () => {
        const { login, ui } = setup();
        login.mockRejectedValueOnce(problem(500, "internal_server_error"));
        ui.type("email", "a@b.c");
        ui.type("password", "x");
        await ui.submit();
        expect(ui.alerts()).toHaveLength(1);
        await ui.submit();
        expect(ui.alerts()).toHaveLength(0);
    });

    it("botón cargando: aria-busy, texto de carga y sin reenvíos", async () => {
        const { fixture, login, ui } = setup();
        let finish: () => void = () => undefined;
        login.mockImplementation(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );
        ui.type("email", "a@b.c");
        ui.type("password", "x");
        void ui.submit();
        await settle(fixture);
        expect(ui.button().getAttribute("aria-busy")).toBe("true");
        expect(ui.button().textContent).toContain("Entrando…");
        ui.button().click();
        await ui.submit();
        expect(login).toHaveBeenCalledTimes(1);
        finish();
        await settle(fixture);
        expect(ui.button().hasAttribute("aria-busy")).toBe(false);
    });

    describe("429", () => {
        async function locked(retryAfter: number | null) {
            const ctx = setup();
            ctx.login.mockRejectedValueOnce(makeError(429, "too_many_requests", [], retryAfter));
            ctx.ui.type("email", "a@b.c");
            ctx.ui.type("password", "secreta1");
            await ctx.ui.submit();
            return ctx;
        }

        it("muestra el aviso con lock_clock, cuenta regresiva de Retry-After y botón bloqueado sin vaciar la contraseña", async () => {
            const { el, ui } = await locked(75);
            const alert = ui.alerts()[0] as HTMLElement;
            expect(alert.getAttribute("role")).toBe("alert");
            expect(alert.textContent).toContain("Demasiados intentos, espera un momento antes de volver a intentar.");
            expect(alert.querySelector(".material-symbols-outlined")?.textContent).toBe("lock_clock");
            expect(el.querySelector('[data-testid="lockout-clock"]')?.textContent).toBe("01:15");
            expect(alert.querySelector("[aria-live=off]")).not.toBeNull();
            expect(ui.button().getAttribute("aria-disabled")).toBe("true");
            expect(ui.inputs().password.value).toBe("secreta1");
        });

        it("sin Retry-After usa 60 segundos", async () => {
            const { el } = await locked(null);
            expect(el.querySelector('[data-testid="lockout-clock"]')?.textContent).toBe("01:00");
        });

        it("el botón bloqueado no reenvía", async () => {
            const { login, ui } = await locked(30);
            ui.button().click();
            await ui.submit();
            expect(login).toHaveBeenCalledTimes(1);
        });

        it("cambiar el correo quita el bloqueo", async () => {
            const { ui } = await locked(30);
            ui.type("email", "otro@b.c");
            expect(ui.alerts()).toHaveLength(0);
            expect(ui.button().hasAttribute("aria-disabled")).toBe(false);
        });

        it("al llegar a 0 permite reintentar y anuncia que ya se puede", async () => {
            vi.useFakeTimers();
            const { fixture, el, ui } = await locked(2);
            vi.advanceTimersByTime(2000);
            fixture.detectChanges();
            expect(ui.alerts()).toHaveLength(0);
            expect(ui.button().hasAttribute("aria-disabled")).toBe(false);
            expect(el.querySelector("p[aria-live=polite]")?.textContent).toBe("Ya puedes intentarlo de nuevo.");
        });
    });
});

describe("LoginFormComponent: Google", () => {
    it("si al pulsar resulta que Google se desactivó, quita el botón y libera el principal", async () => {
        const google = fakeGoogle(true);
        google.start.mockImplementation(() => {
            google.available.set(false);
            return Promise.resolve(true);
        });
        const { el, fixture } = setup(google);
        googleButton(el)?.click();
        await fixture.whenStable();
        fixture.detectChanges();
        const submit = el.querySelector("button[type=submit]");
        expect(submit?.getAttribute("aria-disabled")).not.toBe("true");
        expect(el.textContent).not.toContain("Abriendo Google…");
    });

    const googleButton = (el: HTMLElement) => el.querySelector<HTMLButtonElement>("zx-google-button button");

    it("sin Google no hay botón, separador ni frase añadida al error", async () => {
        const { el, login, ui } = setup();
        expect(googleButton(el)).toBeNull();
        expect(el.querySelector("zx-google-access")?.textContent.trim()).toBe("");
        login.mockRejectedValue(makeError(401, "unauthorized"));
        ui.type("email", "a@b.c");
        ui.type("password", "mala");
        await ui.submit();
        expect(el.textContent).toContain("El correo o la contraseña no son correctos.");
        expect(el.textContent).not.toContain("Continuar con Google");
    });

    it("con Google: botón sobre el formulario, separador «o con tu correo» y la frase en el error de credenciales", async () => {
        const { el, login, ui } = setup(fakeGoogle(true));
        const buttons = [...el.querySelectorAll("button")].map((button) => button.textContent.trim());
        expect(buttons[0]).toBe("Continuar con Google");
        expect(el.querySelector("zx-google-access")?.nextElementSibling?.tagName).toBe("FORM");
        expect(el.textContent).toContain("¿Olvidaste tu contraseña?");
        expect(el.querySelector("zx-google-access p")?.textContent.trim()).toBe("o con tu correo");
        login.mockRejectedValue(makeError(401, "unauthorized"));
        ui.type("email", "a@b.c");
        ui.type("password", "mala");
        await ui.submit();
        expect(el.textContent).toContain(
            "El correo o la contraseña no son correctos. Si te registraste con Google, usa «Continuar con Google».",
        );
    });

    it("al pulsar sale con «mantener», retorno y pestaña, sin validar campos y bloqueando el principal", async () => {
        const google = fakeGoogle(true);
        const { el, host, fixture, login, ui } = setup(google);
        host.returnTo.set("/cuentas");
        el.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
        fixture.detectChanges();
        googleButton(el)?.click();
        await settle(fixture);
        expect(google.start).toHaveBeenCalledWith(
            { remember: true, retorno: "/cuentas", modo: "login" },
            expect.any(Function),
        );
        expect(googleButton(el)?.textContent).toContain("Abriendo Google…");
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
        expect(el.querySelectorAll("ul li")).toHaveLength(0);
        googleButton(el)?.click();
        await ui.submit();
        expect(google.start).toHaveBeenCalledTimes(1);
        expect(login).not.toHaveBeenCalled();
    });

    it("si el servidor no despierta avisa y el botón vuelve a servir", async () => {
        const google = fakeGoogle(true);
        google.start.mockResolvedValue(false);
        const { el, fixture } = setup(google);
        googleButton(el)?.click();
        await settle(fixture);
        expect(el.textContent).toContain("No pudimos conectar. Inténtalo de nuevo.");
        expect(googleButton(el)?.getAttribute("aria-disabled")).toBeNull();
    });

    it.each([
        [true, null],
        [false, "true"],
    ])("pageshow con persisted=%s deja el botón con aria-disabled=%s", async (persisted, expected) => {
        const { el, fixture } = setup(fakeGoogle(true));
        googleButton(el)?.click();
        await settle(fixture);
        window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
        fixture.detectChanges();
        expect(googleButton(el)?.getAttribute("aria-disabled")).toBe(expected);
    });
});
