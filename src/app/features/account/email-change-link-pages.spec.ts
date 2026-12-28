import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import type { SessionUser } from "@app/core/auth";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { TIME_ZONE } from "@app/shared";
import { query, spacedText } from "@app/testing/dom";
import { CancelEmailChangePageComponent } from "./cancel-email-change-page.component";
import { ConfirmEmailChangePageComponent } from "./confirm-email-change-page.component";

const CONFIRM = "/api/v1/auth/email-change/confirm";
const CANCEL = "/api/v1/auth/email-change/cancel";

async function setup(url: string, user: SessionUser | null = null) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "confirmar-correo-nuevo", component: ConfirmEmailChangePageComponent },
                { path: "cancelar-cambio-correo", component: CancelEmailChangePageComponent },
                { path: "", children: [] },
                { path: "acceso", children: [] },
            ]),
            ...httpProviders(fakeAuth(user)),
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(url);
    await settle(harness.fixture);
    const el = () => harness.fixture.nativeElement as HTMLElement;
    const press = async (label: string) => {
        [...el().querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent.trim() === label)?.click();
        await settle(harness.fixture);
    };
    return {
        http,
        router: TestBed.inject(Router),
        el,
        press,
        text: () => spacedText(el()),
        title: () => query(el(), "h1").textContent.trim(),
        answer: async (
            path: string,
            status: number,
            body: object | null = null,
            headers: Record<string, string> = {},
        ) => {
            const request = http.expectOne(path);
            if (status < 300) {
                request.flush(body, { status, statusText: "ok" });
            } else {
                const failure = problem(status, status === 422 ? "unprocessable_entity" : "conflict", [], headers);
                request.flush(failure.body, failure.init);
            }
            await settle(harness.fixture);
            await new Promise((resolve) => setTimeout(resolve, 0));
            return request;
        },
    };
}

afterEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
});

describe("/confirmar-correo-nuevo", () => {
    it("R12: quita el token de la barra, no llama a la API al abrir y no lo guarda", async () => {
        const logs = vi.spyOn(console, "log");
        const page = await setup("/confirmar-correo-nuevo#token=secreto1");
        expect(page.router.url).toBe("/confirmar-correo-nuevo");
        expect(page.title()).toBe("Confirma tu correo nuevo");
        page.http.expectNone(CONFIRM);
        expect(JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage)])).not.toContain(
            "secreto1",
        );
        expect(logs).not.toHaveBeenCalled();
        logs.mockRestore();
    });

    it.each([null, USER])("R12, R13: con o sin sesión confirma y da la fecha (%#)", async (user) => {
        const page = await setup("/confirmar-correo-nuevo#token=abc", user);
        await page.press("Confirmar correo");
        const request = await page.answer(CONFIRM, 200, { appliesAt: "2026-12-29T18:30:00.000Z" });
        expect(request.request.body).toEqual({ token: "abc" });
        expect(request.request.headers.has("Authorization")).toBe(false);
        expect(page.title()).toBe("Correo confirmado");
        expect(page.text()).toContain("El cambio se aplicará a partir del 29 dic 2026, 12:30.");
        expect(page.text()).toContain("Cuando se aplique, te llegará un enlace para poner tu contraseña.");
        expect(query(page.el(), "a[href='" + (user ? "/" : "/acceso") + "']")).not.toBeNull();
        expect(document.activeElement).toBe(query(page.el(), "h1"));
    });

    it("R13: sin fecha explica el aviso y las 24 horas", async () => {
        const page = await setup("/confirmar-correo-nuevo#token=abc");
        await page.press("Confirmar correo");
        await page.answer(CONFIRM, 200, { appliesAt: null });
        expect(page.text()).toContain("Avisaremos a tu correo anterior y habrá al menos 24 horas");
    });

    it.each([
        [409, "Ese correo ya está en uso"],
        [422, "Este enlace ya no sirve"],
        [400, "Este enlace ya no sirve"],
    ])("R13: un %i muestra «%s»", async (status, title) => {
        const page = await setup("/confirmar-correo-nuevo#token=abc");
        await page.press("Confirmar correo");
        await page.answer(CONFIRM, status);
        expect(page.title()).toBe(title);
    });

    it("R13: sin token el enlace no sirve y no hay petición", async () => {
        const page = await setup("/confirmar-correo-nuevo");
        expect(page.title()).toBe("Este enlace ya no sirve");
        expect(page.text()).toContain("Ábrelo otra vez desde el correo.");
        page.http.expectNone(CONFIRM);
    });

    it("R13: un 429 cuenta atrás y deja reintentar", async () => {
        const page = await setup("/confirmar-correo-nuevo#token=abc");
        await page.press("Confirmar correo");
        await page.answer(CONFIRM, 429, null, { "Retry-After": "90" });
        expect(page.title()).toBe("Espera un momento");
        expect(query(page.el(), "[data-testid=retry-clock]").textContent.trim()).toBe("01:30");
        expect(page.el().querySelector("button")).toBeNull();
    });

    it("R13: un 500 ofrece «Reintentar», que repite la petición", async () => {
        const page = await setup("/confirmar-correo-nuevo#token=abc");
        await page.press("Confirmar correo");
        await page.answer(CONFIRM, 500);
        expect(page.title()).toBe("No pudimos confirmar tu correo");
        await page.press("Reintentar");
        await page.answer(CONFIRM, 200, { appliesAt: null });
        expect(page.title()).toBe("Correo confirmado");
    });
});

describe("/cancelar-cambio-correo", () => {
    it("R14: no llama al abrir; 204 confirma la cancelación y aconseja cambiar la contraseña", async () => {
        const page = await setup("/cancelar-cambio-correo#token=xyz");
        expect(page.router.url).toBe("/cancelar-cambio-correo");
        expect(page.title()).toBe("¿Cancelar el cambio de correo?");
        page.http.expectNone(CANCEL);
        await page.press("Cancelar cambio");
        const request = await page.answer(CANCEL, 204);
        expect(request.request.body).toEqual({ token: "xyz" });
        expect(page.title()).toBe("Cambio cancelado");
        expect(page.text()).toContain("Si no pediste este cambio, cambia tu contraseña.");
    });

    it("R14: un 422 directo no sugiere que ya se canceló; tras un resultado desconocido sí", async () => {
        const direct = await setup("/cancelar-cambio-correo#token=xyz");
        await direct.press("Cancelar cambio");
        await direct.answer(CANCEL, 422);
        expect(direct.title()).toBe("Este enlace ya no sirve");
        expect(direct.text()).not.toContain("Puede que ya se hubiera cancelado.");
        TestBed.resetTestingModule();
        document.body.replaceChildren();

        const page = await setup("/cancelar-cambio-correo#token=xyz");
        await page.press("Cancelar cambio");
        await page.answer(CANCEL, 500);
        await page.press("Reintentar");
        await page.answer(CANCEL, 422);
        expect(page.text()).toContain("Puede que ya se hubiera cancelado.");
    });
});
