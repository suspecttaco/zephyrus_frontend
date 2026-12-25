import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import type { SessionUser } from "@app/core/auth";
import { query, queryInput, spacedText } from "@app/testing/dom";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { ResetPasswordPageComponent } from "./reset-password-page.component";

const CONFIRM = "/api/v1/auth/password-recovery/confirm";

async function setup(url = "/restablecer-contrasena#token=abc", user: SessionUser | null = null) {
    const auth = fakeAuth(user);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "restablecer-contrasena", component: ResetPasswordPageComponent },
                { path: "acceso", children: [] },
            ]),
            ...httpProviders(auth),
        ],
    });
    const harness = await RouterTestingHarness.create();
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    const el = () => harness.fixture.nativeElement as HTMLElement;
    return {
        auth,
        http,
        harness,
        el,
        router: TestBed.inject(Router),
        text: () => spacedText(el()),
        title: () => query(el(), "h1").textContent.trim(),
        input: () => queryInput(el(), "input[autocomplete=new-password]"),
        save: async (password: string) => {
            const input = queryInput(el(), "input[autocomplete=new-password]");
            input.value = password;
            input.dispatchEvent(new Event("input"));
            el()
                .querySelector("form")
                ?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(harness.fixture);
        },
        ok: async () => {
            http.expectOne(CONFIRM).flush(null, { status: 204, statusText: "No Content" });
            await settle(harness.fixture);
        },
        fail: async (status: number, code: string, details: { field: string; message: string }[] = []) => {
            const { body, init } = problem(status, code, details, { "Retry-After": "30" });
            http.expectOne(CONFIRM).flush(body, init);
            await settle(harness.fixture);
        },
    };
}

describe("ResetPasswordPageComponent", () => {
    beforeEach(() => {
        sessionStorage.clear();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("pide la contraseña nueva, con reglas y ojo, sin el token en la URL", async () => {
        const { title, router, el, input, text, http, save } = await setup();
        expect(title()).toBe("Elige una contraseña nueva");
        expect(router.url).toBe("/restablecer-contrasena");
        expect(text()).toContain("Mínimo 8 caracteres, con al menos una letra y un número.");
        expect(input().type).toBe("password");
        el().querySelector<HTMLButtonElement>('[aria-label="Mostrar contraseña"]')?.click();
        await save("");
        expect(text()).toContain("Escribe una contraseña.");
        http.expectNone(CONFIRM);
        await save("nueva-clave-1");
        const request = http.expectOne(CONFIRM);
        expect(request.request.body).toEqual({ token: "abc", newPassword: "nueva-clave-1" });
        expect(input().type).toBe("text");
    });

    it("un 400 marca el campo y el token sigue sirviendo", async () => {
        const { save, fail, text, input, http } = await setup();
        await save("abc");
        await fail(400, "invalid_request", [{ field: "newPassword", message: "Must contain at least one digit." }]);
        expect(text()).toContain("La contraseña debe incluir al menos un número.");
        expect(input().getAttribute("aria-invalid")).toBe("true");
        await save("abcdefgh1");
        expect(http.expectOne(CONFIRM).request.body).toEqual({ token: "abc", newPassword: "abcdefgh1" });
    });

    it("204 sin sesión va a /acceso?motivo=restablecida sin cuenta atrás", async () => {
        const { save, ok, router, auth } = await setup();
        await save("nueva-clave-1");
        await ok();
        expect(router.url).toBe("/acceso?motivo=restablecida");
        expect(auth.logout).toHaveBeenCalledTimes(1);
    });

    it("204 con sesión avisa con cuenta atrás de 5 s y después cierra la sesión", async () => {
        const { save, ok, router, auth, text, title, harness } = await setup(undefined, USER);
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
        await save("nueva-clave-1");
        await ok();
        expect(title()).toBe("Contraseña cambiada");
        expect(text()).toContain("en 5 segundos.");
        vi.advanceTimersByTime(4000);
        await settle(harness.fixture);
        expect(text()).toContain("Cerraremos la sesión de este navegador en 1 segundo.");
        expect(auth.logout).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1000);
        vi.useRealTimers();
        // Sin whenStable: un refresco que Angular programó con los temporizadores falsos puede no ejecutarse nunca.
        await vi.waitFor(() => {
            expect(router.url).toBe("/acceso?motivo=restablecida");
        });
        expect(auth.logout).toHaveBeenCalledTimes(1);
    });

    it.each([
        [null, "Pedir otro enlace", "/acceso?modo=recuperar"],
        [USER, "Ir a mi perfil", "/perfil"],
    ])("con 422 el enlace ya no sirve (%o)", async (user, label, href) => {
        const { save, fail, title, el } = await setup(undefined, user);
        await save("nueva-clave-1");
        await fail(422, "unprocessable_entity");
        expect(title()).toBe("Este enlace ya no sirve");
        const link = el().querySelector(`a[href="${href}"]`);
        expect(link?.textContent.trim()).toBe(label);
    });

    it("sin token no pide nada", async () => {
        const { title, text, http } = await setup("/restablecer-contrasena");
        expect(title()).toBe("Este enlace ya no sirve");
        expect(text()).toContain("Ábrelo otra vez desde el correo.");
        http.expectNone(CONFIRM);
    });

    it("429 bloquea con cuenta atrás y 500 ofrece «Reintentar» con el mismo token", async () => {
        const { save, fail, text, el, http } = await setup();
        await save("nueva-clave-1");
        await fail(500, "internal_server_error");
        expect(el().querySelector("[role=alert]")).not.toBeNull();
        expect(el().querySelector("button[type=submit]")?.textContent.trim()).toBe("Reintentar");
        await save("nueva-clave-1");
        await fail(429, "too_many_requests");
        expect(text()).toContain("Vuelve a intentarlo en 00:30");
        expect(el().querySelector("button[type=submit]")?.getAttribute("aria-disabled")).toBe("true");
        await save("nueva-clave-1");
        http.expectNone(CONFIRM);
    });
});
