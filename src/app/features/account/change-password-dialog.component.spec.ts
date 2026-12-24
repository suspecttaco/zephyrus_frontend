import { DIALOG_DATA } from "@angular/cdk/dialog";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { convertToParamMap } from "@angular/router";
import { ModalSession, ToastService } from "@app/shared";
import { query, queryInput, spacedText } from "@app/testing/dom";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { ChangePasswordDialogComponent } from "./change-password-dialog.component";

const URL = "/api/v1/auth/password";
const RECOVERY = "/api/v1/auth/password-recovery";

function setup() {
    const auth = fakeAuth({ ...USER, emailVerified: true });
    const complete = vi.fn(() => Promise.resolve());
    const requestClose = vi.fn(() => Promise.resolve());
    const session = new ModalSession(convertToParamMap({}), "lg", "t-id", "d-id", { requestClose, complete });
    TestBed.configureTestingModule({
        providers: [...httpProviders(auth), { provide: DIALOG_DATA, useValue: { session } }],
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
    return {
        fixture,
        el,
        http,
        auth,
        complete,
        type,
        text: () => spacedText(el),
        send: async (current = "actual-1234", next = "nueva-clave-1") => {
            type("current-password", current);
            type("new-password", next);
            el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(fixture);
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
        await send();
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
});
