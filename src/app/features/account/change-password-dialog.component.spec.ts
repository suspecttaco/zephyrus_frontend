import { DIALOG_DATA } from "@angular/cdk/dialog";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { convertToParamMap } from "@angular/router";
import { ModalSession, ToastService } from "@app/shared";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { fakeAuthMethods, WITHOUT_PASSWORD } from "@app/testing/auth-methods";
import { ChangePasswordDialogComponent } from "./change-password-dialog.component";

const URL = "/api/v1/auth/password";
const RECOVERY = "/api/v1/auth/password-recovery";
const CODE = "/api/v1/auth/change-code";
const ME = "/api/v1/auth/me";
const DIGITS = "input[autocomplete=one-time-code]";

function setup(user = { ...USER, emailVerified: true }, methods = fakeAuthMethods()) {
    const auth = fakeAuth(user);
    const complete = vi.fn(() => Promise.resolve());
    const requestClose = vi.fn(() => Promise.resolve());
    const session = new ModalSession(convertToParamMap({}), "lg", "t-id", "d-id", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [...httpProviders(auth), methods.provider, { provide: DIALOG_DATA, useValue: { session } }],
    });
    const fixture = TestBed.createComponent(ChangePasswordDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const type = (autocomplete: string, value: string) => {
        const input = queryInput(el, `input[autocomplete=${autocomplete}]`);
        input.value = value;
        input.dispatchEvent(new Event("input"));
        fixture.detectChanges();
    };
    const answerCode = async (status: number, headers: Record<string, string> = {}) => {
        http.expectOne(CODE).flush(null, { status, statusText: "ok", headers });
        await settle(fixture);
    };
    const submit = async () => {
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(fixture);
    };
    const button = () => query(el, "[data-testid=submit]");
    return {
        answerCode,
        submit,
        button,
        buttonText: () => button().textContent.trim(),
        digits: () => el.querySelector<HTMLInputElement>(DIGITS),
        fixture,
        el,
        http,
        auth,
        complete,
        type,
        text: () => spacedText(el),
        fill: (current = "actual-1234", next = "nueva-clave-1") => {
            type("current-password", current);
            type("new-password", next);
        },
        // Con el envío de correo apagado (204) el cambio sale en la misma pulsación.
        send: async (current = "actual-1234", next = "nueva-clave-1") => {
            type("current-password", current);
            type("new-password", next);
            await submit();
            await answerCode(204);
        },
        fail: async (
            status: number,
            code: string,
            details: { field: string; message: string; reason?: string }[] = [],
        ) => {
            const { body, init } = problem(status, code, details, { "Retry-After": "45" });
            http.expectOne(URL).flush(body, init);
            await settle(fixture);
        },
    };
}

describe("ChangePasswordDialogComponent", () => {
    beforeEach(() => {
        sessionStorage.clear();
    });
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("avisa que cierra otras sesiones y lleva el usuario para el gestor de contraseñas", () => {
        const { text, el, fixture } = setup();
        expect(text()).toContain("Cambiar contraseña");
        expect(text()).toContain("Se cerrarán tus otras sesiones.");
        expect(queryInput(el, "input[autocomplete=username]").value).toBe("ana@example.com");
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    });

    it("200: sustituye la sesión por cookie, cierra y avisa", async () => {
        const { send, http, auth, complete, fixture, type } = setup();
        type("current-password", "a");
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
        await send();
        const request = http.expectOne(URL);
        expect(request.request.body).toEqual({
            currentPassword: "actual-1234",
            newPassword: "nueva-clave-1",
            refreshTransport: "cookie",
        });
        expect(request.request.headers.get("Authorization")).toBe("Bearer aaa.bbb.ccc");
        request.flush({ accessToken: "n", expiresIn: 3600, tokenType: "Bearer", user: USER });
        await settle(fixture);
        expect(auth.replaceSession).toHaveBeenCalledTimes(1);
        expect(complete).toHaveBeenCalledTimes(1);
        expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((t) => t.message),
        ).toEqual(["Contraseña actualizada."]);
    });

    it("422 marca la contraseña actual sin cerrar la sesión", async () => {
        const { send, fail, text, auth, el, complete } = setup();
        await send();
        await fail(422, "unprocessable_entity", [
            { field: "currentPassword", message: "x", reason: "current_password_incorrect" },
        ]);
        expect(text()).toContain("La contraseña actual no es correcta.");
        expect(queryInput(el, "input[autocomplete=current-password]").getAttribute("aria-invalid")).toBe("true");
        expect(auth.logout).not.toHaveBeenCalled();
        expect(complete).not.toHaveBeenCalled();
    });

    it("400 marca la contraseña nueva", async () => {
        const { send, fail, text, el } = setup();
        await send("a", "abc");
        await fail(400, "invalid_request", [{ field: "newPassword", message: "Must contain at least one digit." }]);
        expect(text()).toContain("La contraseña debe incluir al menos un número.");
        expect(queryInput(el, "input[autocomplete=new-password]").getAttribute("aria-invalid")).toBe("true");
    });

    it("429 bloquea con cuenta atrás", async () => {
        const { send, fail, text, el, http } = setup();
        await send();
        await fail(429, "too_many_requests");
        expect(text()).toContain("Vuelve a intentarlo en 00:45");
        expect(query(el, "[data-testid=submit]").getAttribute("aria-disabled")).toBe("true");
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        http.expectNone(CODE);
        http.expectNone(URL);
    });

    it.each([0, 502])("si se pierde la respuesta (%s) dice que no se sabe si se guardó", async (status) => {
        const { send, http, fixture, text } = setup();
        await send();
        const request = http.expectOne(URL);
        if (status === 0) {
            request.error(new ProgressEvent("error"));
        } else {
            request.flush("", { status, statusText: "Bad Gateway" });
        }
        await settle(fixture);
        expect(text()).toContain("No sabemos si se guardó. Si te pide entrar de nuevo, usa la contraseña nueva.");
    });

    it("«Envíame un enlace» pide la recuperación del correo de la sesión con el mensaje neutro", async () => {
        const { el, http, fixture, text } = setup();
        const link = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Envíame un enlace"));
        link?.click();
        await settle(fixture);
        const request = http.expectOne(RECOVERY);
        expect(request.request.body).toEqual({ email: "ana@example.com" });
        request.flush(null, { status: 202, statusText: "Accepted" });
        await settle(fixture);
        expect(text()).toContain("Si hay una cuenta con ese correo, te enviamos un enlace. Vale 30 minutos");
        expect(text()).toContain("márcalo como deseado");
        expect(link?.disabled).toBe(true);
    });

    describe("código por correo", () => {
        async function toStepTwo(context = setup()) {
            context.fill();
            await context.submit();
            await context.answerCode(202);
            return context;
        }

        async function typeCode(context: ReturnType<typeof setup>, value: string) {
            context.type("one-time-code", value);
            await context.submit();
        }

        it("«Continuar» pide el código con la contraseña actual, sin destino y una sola vez", async () => {
            const { fill, submit, http, button, buttonText, digits } = setup();
            expect(buttonText()).toBe("Continuar");
            expect(digits()).toBeNull();
            fill();
            await submit();
            await submit();
            expect(button().textContent).toContain("Enviando…");
            const request = http.expectOne(CODE);
            expect(request.request.body).toEqual({ purpose: "password", currentPassword: "actual-1234" });
            request.flush(null, { status: 202, statusText: "Accepted" });
            http.expectNone(CODE);
            http.expectNone(URL);
        });

        it("sin la contraseña nueva no pide nada", async () => {
            const { type, submit, http } = setup();
            type("current-password", "actual-1234");
            await submit();
            http.expectNone(CODE);
        });

        it("202: aparece el campo con foco, el texto, el reenvío y «Cambiar contraseña», sin errores", async () => {
            const { text, buttonText, digits, el } = await toStepTwo();
            expect(digits()).toBe(document.activeElement);
            expect(digits()?.getAttribute("inputmode")).toBe("numeric");
            expect(digits()?.getAttribute("aria-invalid")).toBeNull();
            expect(text()).toContain("Código de 6 dígitos");
            expect(text()).toContain(
                "Te enviamos un código a ana@example.com. Vale 10 minutos; usa el más reciente y revisa el spam. Si no llega, pide otro más tarde.",
            );
            expect(text()).toContain("Reenviar código");
            expect(text()).toContain("Podrás reenviar en 01:00");
            expect(buttonText()).toBe("Cambiar contraseña");
            expect(queryInput(el, "input[autocomplete=current-password]").value).toBe("actual-1234");
            expect(queryInput(el, "input[autocomplete=new-password]").disabled).toBe(false);
        });

        it("204: cambia en la misma pulsación, sin campo y sin code en el cuerpo", async () => {
            const { send, http, digits, fixture, complete } = setup();
            await send();
            expect(digits()).toBeNull();
            const request = http.expectOne(URL);
            expect(request.request.body).not.toHaveProperty("code");
            request.flush({ accessToken: "n", expiresIn: 3600, tokenType: "Bearer", user: USER });
            await settle(fixture);
            expect(complete).toHaveBeenCalledTimes(1);
        });

        it("con menos de 6 dígitos marca el campo sin llamar a la API", async () => {
            const context = await toStepTwo();
            await typeCode(context, "123");
            expect(context.text()).toContain("Escribe los 6 dígitos del código.");
            context.http.expectNone(URL);
        });

        it("seis dígitos no se envían solos y viajan como code junto a la contraseña", async () => {
            const context = await toStepTwo();
            context.type("one-time-code", "012345");
            context.http.expectNone(URL);
            expect(context.fixture.componentInstance.hasUnsavedChanges()).toBe(true);
            await context.submit();
            const request = context.http.expectOne(URL);
            expect(request.request.body).toEqual({
                currentPassword: "actual-1234",
                newPassword: "nueva-clave-1",
                refreshTransport: "cookie",
                code: "012345",
            });
            request.flush({ accessToken: "n", expiresIn: 3600, tokenType: "Bearer", user: USER });
            await settle(context.fixture);
            expect(context.complete).toHaveBeenCalledTimes(1);
            expect(sessionStorage.getItem(`zx.email-cooldown.code-password.${USER.id}`)).toBeNull();
        });

        it("code_invalid_or_expired marca el campo con foco y el texto seleccionado", async () => {
            const context = await toStepTwo();
            await typeCode(context, "111111");
            await context.fail(422, "unprocessable_entity", [
                { field: "code", message: "x", reason: "code_invalid_or_expired" },
            ]);
            expect(context.text()).toContain(
                "El código no es correcto o ya venció. Tras 5 intentos fallidos hay que pedir otro.",
            );
            const input = context.digits();
            expect(document.activeElement).toBe(input);
            expect([input?.selectionStart, input?.selectionEnd]).toEqual([0, 6]);
        });

        it("code_required tras un 204 abre el paso 2 con «Escribe el código» y deja pedirlo", async () => {
            const context = setup();
            await context.send();
            await context.fail(422, "unprocessable_entity", [{ field: "code", message: "x", reason: "code_required" }]);
            expect(context.text()).toContain("Escribe el código");
            expect(context.text()).not.toContain("Te enviamos un código a");
            expect(document.activeElement).toBe(context.digits());
            const ask = queryButton(context.el, "[data-testid=resend-code]");
            expect(ask.textContent.trim()).toBe("Enviar código");
            ask.click();
            await context.answerCode(202);
            expect(context.text()).toContain("Te enviamos un código a ana@example.com.");
        });

        it.each(["current_password_incorrect", "current_password_required"])(
            "%s al pedir marca la contraseña actual sin salir del paso ni cerrar sesión",
            async (reason) => {
                const context = setup();
                context.fill();
                await context.submit();
                const { body, init } = problem(422, "unprocessable_entity", [
                    { field: "currentPassword", message: "x", reason },
                ]);
                context.http.expectOne(CODE).flush(body, init);
                await settle(context.fixture);
                const current = queryInput(context.el, "input[autocomplete=current-password]");
                expect(current.getAttribute("aria-invalid")).toBe("true");
                expect(context.digits()).toBeNull();
                expect(context.auth.logout).not.toHaveBeenCalled();
            },
        );

        it("un 400 marca el campo sin perder el paso", async () => {
            const context = await toStepTwo();
            await typeCode(context, "111111");
            await context.fail(400, "invalid_request", [{ field: "code", message: "Invalid format." }]);
            expect(context.text()).toContain("Escribe los 6 dígitos del código.");
            expect(context.digits()).not.toBeNull();
        });

        it("un error de red al pedir se muestra sin hablar de resultado desconocido y se puede reintentar", async () => {
            const context = setup();
            context.fill();
            await context.submit();
            context.http.expectOne(CODE).error(new ProgressEvent("error"));
            await settle(context.fixture);
            expect(context.text()).toContain("No hay conexión con el servidor.");
            expect(context.text()).not.toContain("No sabemos si se guardó");
            context.http.expectNone(CODE);
            await context.submit();
            await context.answerCode(202);
            expect(context.digits()).not.toBeNull();
        });

        it("reenviar espera 60 s, anuncia el envío, vacía el campo y usa la contraseña escrita", async () => {
            vi.useFakeTimers();
            try {
                const context = await toStepTwo();
                const resend = () => queryButton(context.el, "[data-testid=resend-code]");
                context.type("one-time-code", "999999");
                expect(resend().getAttribute("aria-disabled")).toBe("true");
                resend().click();
                context.http.expectNone(CODE);
                vi.advanceTimersByTime(60_000);
                context.fixture.detectChanges();
                expect(resend().getAttribute("aria-disabled")).toBeNull();
                resend().click();
                await context.answerCode(202);
                expect(context.digits()?.value).toBe("");
                expect(context.text()).toContain("Te enviamos un código nuevo.");
                expect(context.text()).toContain("Podrás reenviar en 01:00");
            } finally {
                vi.useRealTimers();
            }
        });

        it("reenviar sin contraseña actual marca su campo y no llama a la API", async () => {
            vi.useFakeTimers();
            try {
                const context = await toStepTwo();
                vi.advanceTimersByTime(60_000);
                context.type("current-password", "");
                queryButton(context.el, "[data-testid=resend-code]").click();
                await settle(context.fixture);
                context.http.expectNone(CODE);
                expect(context.text()).toContain("Escribe tu contraseña actual.");
                expect(document.activeElement).toBe(queryInput(context.el, "input[autocomplete=current-password]"));
            } finally {
                vi.useRealTimers();
            }
        });

        it("429 al pedir bloquea «Continuar» y ofrece «Ya tengo un código»", async () => {
            const context = setup();
            context.fill();
            await context.submit();
            await context.answerCode(429, { "Retry-After": "7260" });
            expect(context.text()).toContain("Demasiados intentos. Vuelve a intentarlo en 2 h 1 min");
            expect(context.button().getAttribute("aria-disabled")).toBe("true");
            await context.submit();
            context.http.expectNone(CODE);
            [...context.el.querySelectorAll("button")].find((b) => b.textContent.includes("Ya tengo"))?.click();
            await settle(context.fixture);
            expect(context.digits()).not.toBeNull();
            expect(context.button().getAttribute("aria-disabled")).toBeNull();
            expect(query(context.el, "[data-testid=resend-code]").getAttribute("aria-disabled")).toBe("true");
            await typeCode(context, "123456");
            expect(context.http.expectOne(URL).request.body).toHaveProperty("code", "123456");
        });

        it("con un envío reciente, «Continuar» abre el paso 2 sin pedir otro", async () => {
            const first = await toStepTwo();
            first.fixture.destroy();
            TestBed.resetTestingModule();
            document.body.replaceChildren();
            const context = setup();
            context.fill();
            await context.submit();
            context.http.expectNone(CODE);
            expect(context.digits()).not.toBeNull();
        });

        it("sin confirmar avisa de entrada con «Enviar correo» y conserva el formulario", () => {
            const { text, el, buttonText } = setup(USER);
            expect(text()).toContain("Para cambiar la contraseña, primero confirma tu correo ana@example.com.");
            expect(text()).toContain("Si el correo está mal escrito, pide ayuda al administrador del sistema.");
            expect(query(el, "[data-testid=resend-verification]").textContent.trim()).toBe("Enviar correo");
            expect(buttonText()).toBe("Continuar");
        });

        it("email_not_verified muestra el aviso, relee /auth/me y no abre el paso 2", async () => {
            const context = setup();
            context.fill();
            await context.submit();
            const { body, init } = problem(422, "unprocessable_entity", [
                { field: "email", message: "x", reason: "email_not_verified" },
            ]);
            context.http.expectOne(CODE).flush(body, init);
            await settle(context.fixture);
            expect(context.text()).toContain("Para cambiar la contraseña, primero confirma tu correo");
            context.http.expectOne(ME).flush({ ...USER, emailVerified: false });
            await settle(context.fixture);
            expect(context.text()).toContain("Para cambiar la contraseña, primero confirma tu correo");
            expect(context.digits()).toBeNull();
            expect(queryInput(context.el, "input[autocomplete=new-password]").value).toBe("nueva-clave-1");

            context.auth.user.set({ ...USER, emailVerified: true });
            await settle(context.fixture);
            expect(
                context.el.querySelector("[data-testid=email-not-verified]")?.getAttribute("aria-hidden") ?? "true",
            ).toBe("true");
        });
    });
});

describe("ChangePasswordDialogComponent: cuenta sin contraseña", () => {
    const VERIFIED = { ...USER, emailVerified: true };
    afterEach(() => {
        document.body.replaceChildren();
    });
    beforeEach(() => {
        sessionStorage.clear();
    });

    const current = (el: HTMLElement) => el.querySelector("input[autocomplete=current-password]");

    it("mientras carga muestra el esqueleto, sin campos y sin poder enviar", () => {
        const { el, button } = setup(VERIFIED, fakeAuthMethods(null));
        expect(el.querySelector("zx-skeleton")?.textContent.trim()).toBe("Revisando tu acceso…");
        expect(el.querySelector("form")).toBeNull();
        expect(button().getAttribute("aria-disabled")).toBe("true");
    });

    it("si la lectura falla ofrece «Reintentar»", () => {
        const methods = fakeAuthMethods(null);
        methods.error.set(new Error("x"));
        const { el } = setup(VERIFIED, methods);
        const retry = [...el.querySelectorAll("button")].find((item) => item.textContent.includes("Reintentar"));
        methods.load.mockClear();
        retry?.click();
        expect(methods.load).toHaveBeenCalledTimes(1);
    });

    it("«Crear contraseña» sin actual ni enlace de recuperación; envía sin currentPassword y avisa", async () => {
        const methods = fakeAuthMethods(WITHOUT_PASSWORD);
        const context = setup(VERIFIED, methods);
        const { el, text, type, submit, http, fixture, complete, buttonText, digits } = context;
        expect(text()).toContain("Crear contraseña");
        expect(text()).toContain("Además de Google, podrás entrar con tu correo. Se cerrarán tus otras sesiones.");
        expect(current(el)).toBeNull();
        expect(text()).not.toContain("¿No recuerdas la actual?");
        type("new-password", "nueva-clave-1");
        await submit();
        const code = http.expectOne(CODE);
        expect(code.request.body).toEqual({ purpose: "password" });
        code.flush(null, { status: 202, statusText: "Accepted" });
        await settle(fixture);
        const input = digits();
        if (!input) {
            throw new Error("sin campo de código");
        }
        input.value = "123456";
        input.dispatchEvent(new Event("input"));
        expect(buttonText()).toBe("Crear contraseña");
        await submit();
        const request = http.expectOne(URL);
        expect(request.request.body).toEqual({
            newPassword: "nueva-clave-1",
            refreshTransport: "cookie",
            code: "123456",
        });
        request.flush({ accessToken: "n", expiresIn: 3600, tokenType: "Bearer", user: USER });
        await settle(fixture);
        expect(complete).toHaveBeenCalledTimes(1);
        expect(methods.passwordSaved).toHaveBeenCalledTimes(1);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toEqual(["Contraseña creada."]);
    });

    it("sin envío de correo queda deshabilitada con la explicación y no envía nada", async () => {
        const { text, type, submit, http, button } = setup(
            VERIFIED,
            fakeAuthMethods({ ...WITHOUT_PASSWORD, codeRequired: false }),
        );
        expect(text()).toContain(
            "Ahora no podemos enviar correos y, sin código, no podemos confirmar que eres tú. Inténtalo más tarde.",
        );
        expect(button().getAttribute("aria-disabled")).toBe("true");
        type("new-password", "nueva-clave-1");
        await submit();
        http.expectNone(CODE);
        http.expectNone(URL);
    });

    it("un 422 email_code_unavailable deja la misma explicación", async () => {
        const { text, type, submit, http, fixture, button } = setup(VERIFIED, fakeAuthMethods(WITHOUT_PASSWORD));
        type("new-password", "nueva-clave-1");
        await submit();
        const { body, init } = problem(422, "unprocessable_entity", [
            { field: "code", message: "x", reason: "email_code_unavailable" },
        ]);
        http.expectOne(CODE).flush(body, init);
        await settle(fixture);
        expect(text()).toContain("Ahora no podemos enviar correos");
        expect(button().getAttribute("aria-disabled")).toBe("true");
    });

    it("el campo del código se abre dentro de un contenedor que crece", async () => {
        const { el, type, submit, answerCode } = setup(VERIFIED, fakeAuthMethods(WITHOUT_PASSWORD));
        type("new-password", "nueva-clave-1");
        await submit();
        await answerCode(202);
        expect(el.querySelector("zx-reveal.zx-reveal > div > zx-email-code-field")).not.toBeNull();
    });

    it("con correo sin confirmar muestra el aviso con reenvío", () => {
        const { el, text } = setup({ ...USER, emailVerified: false }, fakeAuthMethods(WITHOUT_PASSWORD));
        expect(text()).toContain("primero confirma tu correo ana@example.com");
        expect(el.querySelector("zx-resend-verification")).not.toBeNull();
    });
});
