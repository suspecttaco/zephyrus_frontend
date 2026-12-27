import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import type { SessionUser } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { VerifyEmailPageComponent } from "./verify-email-page.component";

const CONFIRM = "/api/v1/auth/email-verification/confirm";

async function setup(url: string, user: SessionUser | null = null) {
    const auth = fakeAuth(user);
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "verificar-correo", component: VerifyEmailPageComponent },
                { path: "", children: [] },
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
        router: TestBed.inject(Router),
        text: () => spacedText(el()),
        title: () => query(el(), "h1").textContent.trim(),
        el,
        answer: async (status: number, code = "", headers: Record<string, string> = {}) => {
            const request = http.expectOne(CONFIRM);
            if (status === 204) {
                request.flush(null, { status, statusText: "No Content" });
            } else {
                const { body, init } = problem(status, code, [], headers);
                request.flush(body, init);
            }
            await settle(harness.fixture);
        },
    };
}

describe("VerifyEmailPageComponent", () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    it("quita el token de la URL antes de pedir nada y confirma una sola vez", async () => {
        const { http, router, title, text, harness } = await setup("/verificar-correo#token=abc123");
        expect(router.url).toBe("/verificar-correo");
        expect(title()).toBe("Confirmando tu correo…");
        expect(JSON.stringify(Object.entries(sessionStorage))).not.toContain("abc123");
        const request = http.match(CONFIRM);
        expect(request).toHaveLength(1);
        expect(request[0]?.request.body).toEqual({ token: "abc123" });
        request[0]?.flush(null, { status: 204, statusText: "No Content" });
        await settle(harness.fixture);
        expect(text()).toContain("Correo confirmado");
    });

    it("sin sesión muestra «Correo confirmado» con «Iniciar sesión» y enlaces legales", async () => {
        const { title, el, answer } = await setup("/verificar-correo#token=abc");
        await answer(204);
        expect(title()).toBe("Correo confirmado");
        const home = query(el(), "header a[href='/']");
        expect(home.textContent.trim()).toBe("Zaldeo");
        expect(home.querySelector("zx-brand-mark svg")?.getAttribute("width")).toBe("32");
        expect(el().querySelector('a[href="/acceso"]')?.textContent.trim()).toBe("Iniciar sesión");
        expect(el().querySelector('a[href="/privacidad.html"]')).not.toBeNull();
        expect(el().querySelector('a[href="/terminos.html"]')).not.toBeNull();
    });

    it("con sesión actualiza el usuario, avisa y redirige al tablero", async () => {
        const { http, answer, auth, router, harness } = await setup("/verificar-correo#token=abc", USER);
        await answer(204);
        http.expectOne("/api/v1/auth/me").flush({ ...USER, emailVerified: true });
        await settle(harness.fixture);
        expect(auth.updateUser).toHaveBeenCalledWith({ ...USER, emailVerified: true });
        await harness.fixture.whenStable();
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((t) => t.message),
        ).toEqual(["Correo confirmado."]);
        expect(router.url).toBe("/");
    });

    it.each([
        [422, "unprocessable_entity"],
        [400, "invalid_request"],
    ])("con %s el enlace ya no sirve", async (status, code) => {
        const { title, answer, text } = await setup("/verificar-correo#token=abc");
        await answer(status, code);
        expect(title()).toBe("Este enlace ya no sirve");
        expect(text()).toContain("Iniciar sesión");
        expect(text()).not.toContain("Ábrelo otra vez desde el correo.");
    });

    it("sin token no pide nada y con sesión sin confirmar ofrece reenviar", async () => {
        const { title, text, http, el } = await setup("/verificar-correo", USER);
        http.expectNone(CONFIRM);
        expect(title()).toBe("Este enlace ya no sirve");
        expect(text()).toContain("Ábrelo otra vez desde el correo.");
        expect(el().querySelector("[data-testid=resend-verification]")).not.toBeNull();
    });

    it("con 429 cuenta atrás y luego «Reintentar» con el mismo token", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        try {
            const { answer, text, harness, el, http } = await setup("/verificar-correo#token=abc");
            await answer(429, "too_many_requests", { "Retry-After": "5" });
            expect(text()).toContain("Vuelve a intentarlo en 00:05");
            expect(el().querySelector("button")).toBeNull();
            vi.advanceTimersByTime(5000);
            await settle(harness.fixture);
            el().querySelector("button")?.click();
            expect(http.expectOne(CONFIRM).request.body).toEqual({ token: "abc" });
        } finally {
            vi.useRealTimers();
        }
    });

    it.each([0, 503])("con %s ofrece «Reintentar» conservando el token", async (status) => {
        const { http, harness, el, title } = await setup("/verificar-correo#token=abc");
        const first = http.expectOne(CONFIRM);
        if (status === 0) {
            first.error(new ProgressEvent("error"));
        } else {
            const { body, init } = problem(503, "service_unavailable");
            first.flush(body, init);
        }
        await settle(harness.fixture);
        expect(title()).toBe("No pudimos confirmar tu correo");
        el().querySelector("button")?.click();
        expect(http.expectOne(CONFIRM).request.body).toEqual({ token: "abc" });
    });
});
