import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService, type SessionUser } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { ProfileFormComponent } from "./profile-form.component";
import { queryButton, queryInput } from "@app/testing/dom";
import { fakeAuthMethods, WITHOUT_PASSWORD } from "@app/testing/auth-methods";

const USER: SessionUser = {
    id: "0b6f6d52-7d9c-4a45-8b7b-2d1d5b3e8c11",
    email: "ana@example.com",
    name: "Ana López",
    role: "MEMBER",
    createdAt: "2026-12-05T00:00:00.000Z",
    emailVerified: false,
};

const URL = `/api/v1/usuarios/${USER.id}`;

const VERIFIED: SessionUser = { ...USER, emailVerified: true };
const CODE = "/api/v1/auth/change-code";
const DIGITS = "input[autocomplete='one-time-code']";

function setup(initial: SessionUser = USER, methods = fakeAuthMethods()) {
    const user = signal<SessionUser | null>(initial);
    const auth = {
        user,
        updateUser: vi.fn((next: SessionUser) => {
            user.set(next);
        }),
    };
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: AuthService, useValue: auth },
            methods.provider,
        ],
    });
    const fixture = TestBed.createComponent(ProfileFormComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
        fixture,
        auth,
        el,
        http: TestBed.inject(HttpTestingController),
        toasts: TestBed.inject(ToastService),
        ui: ui(fixture, el),
    };
}

function ui(fixture: ComponentFixture<ProfileFormComponent>, el: HTMLElement) {
    const inputs = () => ({
        name: queryInput(el, "input[autocomplete='name']"),
        email: queryInput(el, "input[autocomplete='email']"),
    });
    return {
        inputs,
        button: () => queryButton(el, "button[type='submit']"),
        alerts: () => [...el.querySelectorAll("zx-alert")],
        type(field: "name" | "email", value: string) {
            const input = inputs()[field];
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        },
        async submit() {
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
        },
        errorsFor(field: "name" | "email") {
            const describedBy = inputs()[field].getAttribute("aria-describedby");
            const list = describedBy ? el.querySelector<HTMLElement>(`ul[id="${describedBy}"]`) : null;
            return list ? [...list.querySelectorAll("li")].map((li) => li.textContent.replace("error", "").trim()) : [];
        },
    };
}

async function settle(fixture: ComponentFixture<ProfileFormComponent>) {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
        fixture.detectChanges();
    }
}

function fail(
    http: HttpTestingController,
    status: number,
    code: string,
    details: { field: string; message: string }[] = [],
    url = URL,
    reason?: string,
) {
    const all = reason ? [...details, { field: "currentPassword", message: "x", reason }] : details;
    http.expectOne(url).flush({ error: { code, message: "x", details: all } }, { status, statusText: "err" });
}

beforeEach(() => {
    sessionStorage.clear();
});

afterEach(() => {
    document.body.replaceChildren();
});

async function answerCode(ctx: ReturnType<typeof setup>, status: number) {
    ctx.http.expectOne(CODE).flush(null, { status, statusText: "ok" });
    await settle(ctx.fixture);
}

// Con el envío de correo apagado (204) el cambio sale en la misma pulsación.
async function submitEmail(ctx: ReturnType<typeof setup>, value = "secreta-123") {
    typePassword(ctx, value);
    await ctx.ui.submit();
    await answerCode(ctx, 204);
}

const password = "input[autocomplete='current-password']";

function typeInto(ctx: ReturnType<typeof setup>, selector: string, value: string) {
    const input = ctx.el.querySelector<HTMLInputElement>(selector);
    if (!input) {
        throw new Error(`sin campo ${selector}`);
    }
    input.value = value;
    input.dispatchEvent(new Event("input"));
    ctx.fixture.detectChanges();
}

function typePassword(ctx: ReturnType<typeof setup>, value: string) {
    typeInto(ctx, password, value);
}

describe("ProfileFormComponent", () => {
    it("muestra los valores actuales, autocompletados name y email y «Guardar cambios» inactivo sin cambios", () => {
        const { ui } = setup();
        expect(ui.inputs().name.value).toBe("Ana López");
        expect(ui.inputs().email.value).toBe("ana@example.com");
        expect(ui.inputs().email.type).toBe("email");
        expect(ui.button().textContent.trim()).toBe("Guardar cambios");
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
    });

    it("sin cambios, enviar no llama a la API", async () => {
        const { http, ui } = setup();
        await ui.submit();
        http.expectNone(URL);
    });

    it("al cambiar un campo el botón se activa y si se revierte vuelve a quedar inactivo", () => {
        const { ui } = setup();
        ui.type("name", "Ana M.");
        expect(ui.button().hasAttribute("aria-disabled")).toBe(false);
        ui.type("name", "Ana López");
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
    });

    it("solo cambia el nombre: el cuerpo lleva solo name", async () => {
        const { http, ui } = setup();
        ui.type("name", "Ana María");
        await ui.submit();
        const req = http.expectOne(URL);
        expect(req.request.method).toBe("PATCH");
        expect(req.request.body).toEqual({ name: "Ana María" });
        req.flush({ ...USER, name: "Ana María" });
    });

    it("solo cambia el correo: el cuerpo lleva email y la contraseña actual", async () => {
        const ctx = setup();
        ctx.ui.type("email", "nuevo@example.com");
        await submitEmail(ctx);
        const req = ctx.http.expectOne(URL);
        expect(req.request.body).toEqual({ email: "nuevo@example.com", currentPassword: "secreta-123" });
        req.flush({ ...USER, email: "nuevo@example.com" });
    });

    it("cambian ambos: el cuerpo lleva name, email y la contraseña", async () => {
        const ctx = setup();
        ctx.ui.type("name", "Otra");
        ctx.ui.type("email", "otra@example.com");
        await submitEmail(ctx);
        const req = ctx.http.expectOne(URL);
        expect(req.request.body).toEqual({ name: "Otra", email: "otra@example.com", currentPassword: "secreta-123" });
        req.flush({ ...USER, name: "Otra", email: "otra@example.com" });
    });

    it("nombre en blanco y correo vacío no llaman a la API y enfocan el primero", async () => {
        const { http, ui } = setup();
        ui.type("name", "   ");
        ui.type("email", "");
        await ui.submit();
        http.expectNone(URL);
        expect(ui.errorsFor("name")).toEqual(["Escribe tu nombre."]);
        expect(ui.errorsFor("email")).toEqual(["Escribe tu correo electrónico."]);
        expect(document.activeElement).toBe(ui.inputs().name);
    });

    it("200: actualiza el usuario, avisa «Perfil actualizado.» y queda sin cambios pendientes", async () => {
        const { auth, fixture, http, toasts, ui } = setup();
        ui.type("name", "Ana María");
        await ui.submit();
        http.expectOne(URL).flush({ ...USER, name: "Ana María" });
        await settle(fixture);
        expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ ...USER, name: "Ana María" });
        expect(toasts.toasts().map((t) => [t.variant, t.message])).toEqual([["success", "Perfil actualizado."]]);
        expect(ui.inputs().name.value).toBe("Ana María");
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        http.expectNone("/api/v1/auth/me");
    });

    it("400 con detalles: dos mensajes por campo traducidos y foco al primero", async () => {
        const ctx = setup(VERIFIED);
        const { fixture, http, ui } = ctx;
        ui.type("name", "x");
        ui.type("email", "nope@x.y");
        await submitEmail(ctx);
        fail(http, 400, "invalid_request", [
            { field: "name", message: "Required." },
            { field: "name", message: "Must be at most 100 characters." },
            { field: "email", message: "Must be a valid email address." },
            { field: "email", message: "Must be at most 254 characters." },
        ]);
        await settle(fixture);
        expect(ui.errorsFor("name")).toEqual(["Escribe tu nombre.", "El nombre admite hasta 100 caracteres."]);
        expect(ui.errorsFor("email")).toEqual([
            "Escribe un correo electrónico válido.",
            "El correo admite hasta 254 caracteres.",
        ]);
        expect(ui.alerts()).toHaveLength(0);
        expect(document.activeElement).toBe(ui.inputs().name);
    });

    it("409: «Ya existe una cuenta con este correo.» bajo el correo y lo escrito se conserva", async () => {
        const ctx = setup(VERIFIED);
        const { fixture, http, ui } = ctx;
        ui.type("email", "dup@example.com");
        await submitEmail(ctx);
        fail(http, 409, "conflict");
        await settle(fixture);
        expect(ui.errorsFor("email")).toEqual(["Ya existe una cuenta con este correo."]);
        expect(ui.inputs().email.value).toBe("dup@example.com");
        expect(ui.alerts()).toHaveLength(0);
    });

    it.each([
        [400, "invalid_request", "Revisa los datos e inténtalo de nuevo."],
        [500, "internal_server_error", "Algo salió mal de nuestro lado. Inténtalo más tarde."],
        [403, "forbidden", "No tienes permiso para hacer esto."],
    ])(
        "%i sin campos: zx-alert de error con el mensaje de la API y el texto conservado",
        async (status, code, text) => {
            const { fixture, http, ui } = setup();
            ui.type("name", "Otra");
            await ui.submit();
            fail(http, status, code);
            await settle(fixture);
            const alert = ui.alerts()[0];
            expect(alert.getAttribute("role")).toBe("alert");
            expect(alert.textContent).toContain(text);
            expect(ui.inputs().name.value).toBe("Otra");
        },
    );

    it("sin red: zx-alert con el mensaje de red", async () => {
        const { fixture, http, ui } = setup();
        ui.type("name", "Otra");
        await ui.submit();
        http.expectOne(URL).error(new ProgressEvent("error"));
        await settle(fixture);
        expect(ui.alerts()[0]?.textContent).toContain("No hay conexión con el servidor. Revisa tu red.");
    });

    it("mientras guarda el botón muestra «Guardando…» y un segundo envío no repite la petición", async () => {
        const { fixture, http, ui } = setup();
        ui.type("name", "Otra");
        await ui.submit();
        expect(ui.button().textContent).toContain("Guardando…");
        expect(ui.button().getAttribute("aria-busy")).toBe("true");
        ui.button().click();
        await ui.submit();
        const req = http.expectOne(URL);
        req.flush({ ...USER, name: "Otra" });
        await settle(fixture);
        http.expectNone(URL);
    });

    it("pide la contraseña actual solo mientras el correo difiera, confirmada o no la cuenta", () => {
        for (const user of [VERIFIED, USER]) {
            const ctx = setup(user);
            expect(ctx.el.querySelector(password)).toBeNull();
            expect(ctx.ui.button().textContent.trim()).toBe("Guardar cambios");
            ctx.ui.type("email", "nuevo@example.com");
            expect(ctx.el.textContent).toContain("La pedimos para proteger tu cuenta.");
            expect(ctx.ui.button().textContent.trim()).toBe("Continuar");
            ctx.fixture.destroy();
            document.body.replaceChildren();
            TestBed.resetTestingModule();
        }
    });

    it("al volver al correo original desaparecen contraseña y código, y el nombre se guarda sin pedir nada", async () => {
        const ctx = setup(VERIFIED);
        ctx.ui.type("email", "nuevo@example.com");
        typePassword(ctx, "secreta-123");
        await ctx.ui.submit();
        await answerCode(ctx, 202);
        expect(ctx.el.querySelector(DIGITS)).not.toBeNull();
        ctx.ui.type("email", "ANA@example.com");
        await settle(ctx.fixture);
        expect(ctx.ui.button().textContent.trim()).toBe("Guardar cambios");
        ctx.ui.type("name", "Otra");
        await ctx.ui.submit();
        ctx.http.expectNone(CODE);
        expect(ctx.http.expectOne(URL).request.body).toEqual({ name: "Otra", email: "ANA@example.com" });
        ctx.ui.type("email", "nuevo@example.com");
        expect(ctx.el.querySelector(DIGITS)).toBeNull();
    });

    it("un correo mal formado se marca en el campo sin pedir código", async () => {
        const ctx = setup(VERIFIED);
        ctx.ui.type("email", "nope");
        typePassword(ctx, "secreta-123");
        await ctx.ui.submit();
        expect(ctx.ui.errorsFor("email")).toEqual(["Escribe un correo electrónico válido."]);
        ctx.http.expectNone(CODE);
    });

    it("202: pide el código de propósito email, lo envía con el PATCH y deja el correo sin confirmar", async () => {
        const ctx = setup(VERIFIED);
        ctx.ui.type("email", "nuevo@example.com");
        await ctx.ui.submit();
        ctx.http.expectNone(CODE);
        expect(ctx.el.textContent).toContain("Escribe tu contraseña actual.");
        typePassword(ctx, "secreta-123");
        await ctx.ui.submit();
        expect(ctx.ui.button().textContent).toContain("Enviando…");
        const asked = ctx.http.expectOne(CODE);
        expect(asked.request.body).toEqual({ purpose: "email", currentPassword: "secreta-123" });
        asked.flush(null, { status: 202, statusText: "Accepted" });
        await settle(ctx.fixture);
        expect(ctx.el.textContent).toContain("Te enviamos un código a ana@example.com.");
        expect(ctx.ui.button().textContent.trim()).toBe("Guardar cambios");
        expect(document.activeElement).toBe(ctx.el.querySelector(DIGITS));
        typeInto(ctx, DIGITS, "012345");
        await ctx.ui.submit();
        const request = ctx.http.expectOne(URL);
        expect(request.request.body).toEqual({
            email: "nuevo@example.com",
            currentPassword: "secreta-123",
            code: "012345",
        });
        request.flush({ ...USER, email: "nuevo@example.com", emailVerified: false });
        await settle(ctx.fixture);
        expect(ctx.el.textContent).toContain("Te enviamos un correo a la dirección nueva.");
        expect(ctx.el.textContent).toContain("márcalo como deseado");
        expect(ctx.fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        expect(sessionStorage.getItem(`zx.email-cooldown.code-email.${USER.id}`)).toBeNull();
    });

    it("409 y código erróneo conservan el paso y lo escrito", async () => {
        const ctx = setup(VERIFIED);
        ctx.ui.type("email", "dup@example.com");
        typePassword(ctx, "secreta-123");
        await ctx.ui.submit();
        await answerCode(ctx, 202);
        typeInto(ctx, DIGITS, "111111");
        await ctx.ui.submit();
        fail(ctx.http, 422, "unprocessable_entity", [
            { field: "code", message: "x", reason: "code_invalid_or_expired" } as never,
        ]);
        await settle(ctx.fixture);
        expect(ctx.el.textContent).toContain("El código no es correcto o ya venció.");
        expect(document.activeElement).toBe(ctx.el.querySelector(DIGITS));
        typeInto(ctx, DIGITS, "222222");
        await ctx.ui.submit();
        fail(ctx.http, 409, "conflict");
        await settle(ctx.fixture);
        expect(ctx.ui.errorsFor("email")).toEqual(["Ya existe una cuenta con este correo."]);
        expect(ctx.el.querySelector<HTMLInputElement>(DIGITS)?.value).toBe("222222");
    });

    it("code_required tras un 204 abre el paso 2 con «Escribe el código»", async () => {
        const ctx = setup(VERIFIED);
        ctx.ui.type("email", "nuevo@example.com");
        await submitEmail(ctx);
        fail(ctx.http, 422, "unprocessable_entity", [
            { field: "code", message: "x", reason: "code_required" } as never,
        ]);
        await settle(ctx.fixture);
        expect(ctx.el.textContent).toContain("Escribe el código");
        expect(ctx.el.textContent).toContain("Enviar código");
    });

    it("sin confirmar avisa junto al cambio de correo, sin repetir el botón, y email_not_verified no abre el paso 2", async () => {
        const ctx = setup();
        expect(ctx.el.textContent).not.toContain("primero confirma tu correo");
        ctx.ui.type("email", "nuevo@example.com");
        expect(ctx.el.textContent).toContain("Para cambiar el correo, primero confirma tu correo ana@example.com.");
        expect(ctx.el.querySelector("[data-testid='resend-verification']")).toBeNull();
        typePassword(ctx, "secreta-123");
        await ctx.ui.submit();
        fail(ctx.http, 422, "unprocessable_entity", [], CODE, "email_not_verified");
        await settle(ctx.fixture);
        ctx.http.expectOne("/api/v1/auth/me").flush(USER);
        await settle(ctx.fixture);
        expect(ctx.el.querySelector(DIGITS)).toBeNull();
        expect(ctx.ui.inputs().email.value).toBe("nuevo@example.com");
    });

    it("422 marca la contraseña al pedir y el 429 del cambio bloquea guardar con cuenta atrás", async () => {
        const ctx = setup(VERIFIED);
        ctx.ui.type("email", "nuevo@example.com");
        typePassword(ctx, "mala");
        await ctx.ui.submit();
        fail(ctx.http, 422, "unprocessable_entity", [], CODE, "current_password_incorrect");
        await settle(ctx.fixture);
        expect(ctx.el.textContent).toContain("La contraseña actual no es correcta.");
        await submitEmail(ctx, "otra-123");
        ctx.http
            .expectOne(URL)
            .flush(
                { error: { code: "too_many_requests", message: "x" } },
                { status: 429, statusText: "err", headers: { "Retry-After": "120" } },
            );
        await settle(ctx.fixture);
        expect(ctx.el.textContent).toContain("Vuelve a intentarlo en");
        expect(ctx.el.querySelector("[data-testid='retry-clock']")?.textContent).toBe("02:00");
        expect(ctx.ui.button().getAttribute("aria-disabled")).toBe("true");
    });

    async function toCodeStep() {
        const ctx = setup(VERIFIED);
        ctx.ui.type("email", "nuevo@example.com");
        typePassword(ctx, "secreta-123");
        await ctx.ui.submit();
        return ctx;
    }

    const resendButton = (ctx: ReturnType<typeof setup>) => queryButton(ctx.el, "[data-testid='resend-code']");

    it("reenviar espera 60 s, pide otro código de correo, lo anuncia y vacía el campo", async () => {
        vi.useFakeTimers();
        try {
            const ctx = await toCodeStep();
            await answerCode(ctx, 202);
            typeInto(ctx, DIGITS, "999999");
            resendButton(ctx).click();
            ctx.http.expectNone(CODE);
            vi.advanceTimersByTime(60_000);
            ctx.fixture.detectChanges();
            resendButton(ctx).click();
            const again = ctx.http.expectOne(CODE);
            expect(again.request.body).toEqual({ purpose: "email", currentPassword: "secreta-123" });
            again.flush(null, { status: 202, statusText: "Accepted" });
            await settle(ctx.fixture);
            expect(ctx.el.querySelector<HTMLInputElement>(DIGITS)?.value).toBe("");
            expect(ctx.el.textContent).toContain("Te enviamos un código nuevo.");
            expect(ctx.el.querySelector("[data-testid='code-clock']")?.textContent).toBe("01:00");
        } finally {
            vi.useRealTimers();
        }
    });

    it("la contraseña y el código se abren dentro de contenedores que crecen", async () => {
        const ctx = await toCodeStep();
        expect(ctx.el.querySelector("zx-reveal.zx-reveal > div > zx-password-field")).not.toBeNull();
        await answerCode(ctx, 202);
        expect(ctx.el.querySelector("zx-reveal.zx-reveal > div > zx-email-code-field")).not.toBeNull();
    });

    it("429 al pedir bloquea «Continuar» con la espera y «Ya tengo un código» abre el paso 2", async () => {
        const ctx = await toCodeStep();
        ctx.http
            .expectOne(CODE)
            .flush(
                { error: { code: "too_many_requests", message: "x" } },
                { status: 429, statusText: "err", headers: { "Retry-After": "120" } },
            );
        await settle(ctx.fixture);
        expect(ctx.el.textContent).toContain("Demasiados intentos. Vuelve a intentarlo en");
        expect(ctx.el.querySelector("[data-testid='code-wait']")?.textContent).toBe("02:00");
        expect(ctx.ui.button().getAttribute("aria-disabled")).toBe("true");
        await ctx.ui.submit();
        ctx.http.expectNone(CODE);
        [...ctx.el.querySelectorAll("button")].find((b) => b.textContent.includes("Ya tengo un código"))?.click();
        await settle(ctx.fixture);
        expect(ctx.el.querySelector(DIGITS)).not.toBeNull();
        expect(ctx.ui.button().getAttribute("aria-disabled")).toBeNull();
        expect(resendButton(ctx).getAttribute("aria-disabled")).toBe("true");
        expect(resendButton(ctx).textContent.trim()).toBe("Enviar código");
    });
});

describe("ProfileFormComponent: cuenta sin contraseña", () => {
    const password = (el: HTMLElement) => el.querySelector("input[autocomplete=current-password]");

    it("al cambiar el correo pide solo el código y guarda sin currentPassword", async () => {
        const { el, ui, http, fixture } = setup(VERIFIED, fakeAuthMethods(WITHOUT_PASSWORD));
        ui.type("email", "nueva@example.com");
        expect(password(el)).toBeNull();
        expect(ui.button().textContent.trim()).toBe("Continuar");
        await ui.submit();
        const code = http.expectOne(CODE);
        expect(code.request.body).toEqual({ purpose: "email" });
        code.flush(null, { status: 202, statusText: "Accepted" });
        await settle(fixture);
        const input = queryInput(el, DIGITS);
        input.value = "123456";
        input.dispatchEvent(new Event("input"));
        fixture.detectChanges();
        expect(ui.button().textContent.trim()).toBe("Guardar cambios");
        await ui.submit();
        const patch = http.expectOne(URL);
        expect(patch.request.body).toEqual({ email: "nueva@example.com", code: "123456" });
    });

    it("sin envío de correo bloquea el cambio de correo, pero no el de nombre", async () => {
        const { el, ui, http } = setup(VERIFIED, fakeAuthMethods({ ...WITHOUT_PASSWORD, codeRequired: false }));
        ui.type("email", "nueva@example.com");
        expect(el.textContent).toContain("Ahora no podemos enviar correos");
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
        await ui.submit();
        http.expectNone(CODE);
        http.expectNone(URL);
        ui.type("email", VERIFIED.email);
        ui.type("name", "Otra");
        await ui.submit();
        expect(http.expectOne(URL).request.body).toEqual({ name: "Otra" });
    });

    it("mientras no se sabe cómo entra: esqueleto en vez del campo y sin poder enviar", () => {
        const { el, ui } = setup(VERIFIED, fakeAuthMethods(null));
        ui.type("email", "nueva@example.com");
        expect(password(el)).toBeNull();
        expect(el.querySelector("zx-skeleton")).not.toBeNull();
        expect(ui.button().getAttribute("aria-disabled")).toBe("true");
    });

    it("si la lectura falla ofrece «Reintentar»", () => {
        const methods = fakeAuthMethods(null);
        methods.error.set(new Error("x"));
        const { el, ui } = setup(VERIFIED, methods);
        ui.type("email", "nueva@example.com");
        expect(el.querySelector("zx-error-state")?.textContent).toContain("Reintentar");
    });
});
