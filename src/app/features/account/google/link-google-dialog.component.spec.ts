import { DIALOG_DATA } from "@angular/cdk/dialog";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { convertToParamMap } from "@angular/router";
import { EXTERNAL_NAVIGATION } from "@app/core/auth/external-navigation";
import { ModalSession } from "@app/shared";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { fakeAuthMethods } from "@app/testing/auth-methods";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { LinkGoogleDialogComponent } from "./link-google-dialog.component";

const URL = "/api/v1/auth/google/link";
const PASSWORD = "input[autocomplete=current-password]";

function setup(emailVerified = true) {
    const auth = fakeAuth({ ...USER, emailVerified });
    const methods = fakeAuthMethods();
    const navigate = vi.fn();
    const session = new ModalSession(convertToParamMap({}), "lg", "t-id", "d-id", {
        requestClose: vi.fn(() => Promise.resolve()),
        complete: vi.fn(() => Promise.resolve()),
    });
    TestBed.configureTestingModule({
        providers: [
            ...httpProviders(auth),
            methods.provider,
            { provide: EXTERNAL_NAVIGATION, useValue: navigate },
            { provide: DIALOG_DATA, useValue: { session } },
        ],
    });
    const fixture = TestBed.createComponent(LinkGoogleDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const submit = async () => {
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(fixture);
    };
    const send = async (password = "actual-1234") => {
        const input = queryInput(el, PASSWORD);
        input.value = password;
        input.dispatchEvent(new Event("input"));
        await submit();
    };
    const fail = async (status: number, code: string, reason?: string) => {
        const details = reason ? [{ field: "currentPassword", message: "x", reason }] : [];
        const { body, init } = problem(status, code, details, { "Retry-After": "45" });
        http.expectOne(URL).flush(body, init);
        await settle(fixture);
    };
    const button = () => queryButton(el, "[data-testid=submit]");
    return { fixture, el, http, methods, navigate, submit, send, fail, button, text: () => spacedText(el) };
}

describe("LinkGoogleDialogComponent", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("pide la contraseña y ofrece cancelar y «Vincular Google» como envío del formulario", () => {
        const { text, el, button } = setup();
        expect(text()).toContain("Vincular Google");
        expect(text()).toContain("Ingresa tu contraseña actual para confirmar y conectar tu cuenta de Google.");
        expect(text()).toContain("Contraseña actual");
        expect(text()).toContain("Cancelar");
        expect(button().textContent.trim()).toBe("Vincular Google");
        expect(button().type).toBe("submit");
        expect(button().getAttribute("form")).toBe(query(el, "form").id);
        expect(el.querySelector("zx-google-button")).toBeNull();
    });

    it("sin contraseña escrita marca el campo y no envía", async () => {
        const { submit, http, text } = setup();
        await submit();
        http.expectNone(URL);
        expect(text()).toContain("Escribe tu contraseña actual.");
    });

    it("pide la URL con la contraseña y navega a ella con el botón en carga", async () => {
        const { send, http, fixture, navigate, button } = setup();
        await send();
        const request = http.expectOne(URL);
        expect(request.request.body).toEqual({ currentPassword: "actual-1234" });
        request.flush({ authorizationUrl: "https://accounts.example/authorize?x=1" });
        await settle(fixture);
        expect(navigate).toHaveBeenCalledExactlyOnceWith("https://accounts.example/authorize?x=1");
        expect(button().textContent).toContain("Abriendo Google…");
        window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
        fixture.detectChanges();
        expect(button().textContent.trim()).toBe("Vincular Google");
    });

    it("la contraseña errónea se marca en el campo", async () => {
        const { send, fail, el, text, navigate } = setup();
        await send();
        await fail(422, "unprocessable_entity", "current_password_incorrect");
        expect(text()).toContain("La contraseña no es correcta");
        expect(queryInput(el, PASSWORD).getAttribute("aria-invalid")).toBe("true");
        expect(navigate).not.toHaveBeenCalled();
    });

    it("429 bloquea con cuenta atrás", async () => {
        const { send, fail, text, button, submit, http } = setup();
        await send();
        await fail(429, "too_many_requests");
        expect(text()).toContain("Vuelve a intentarlo en 00:45");
        expect(button().getAttribute("aria-disabled")).toBe("true");
        await submit();
        http.expectNone(URL);
    });

    it.each([
        [409, "conflict", "Tu cuenta ya tiene Google vinculado.", 1],
        [404, "not_found", "El acceso con Google no está disponible ahora.", 0],
    ])("%i muestra «%s»", async (status, code, message, refreshes) => {
        const { send, fail, text, methods } = setup();
        await send();
        await fail(status, code);
        expect(text()).toContain(message);
        expect(methods.refresh).toHaveBeenCalledTimes(refreshes);
    });

    it("sin respuesta muestra el mensaje general y relee los métodos", async () => {
        const { send, http, fixture, el, methods } = setup();
        await send();
        http.expectOne(URL).error(new ProgressEvent("error"));
        await settle(fixture);
        expect(el.querySelector("zx-alert")).not.toBeNull();
        expect(methods.refresh).toHaveBeenCalledTimes(1);
    });

    it("con correo sin confirmar pide confirmarlo, con reenvío y sin contraseña ni botón de envío", () => {
        const { el, text } = setup(false);
        expect(text()).toContain("Para vincular Google, primero confirma tu correo ana@example.com.");
        expect(el.querySelector("zx-resend-verification")).not.toBeNull();
        expect(el.querySelector(PASSWORD)).toBeNull();
        expect(el.querySelector("[data-testid=submit]")).toBeNull();
        expect(text()).not.toContain("Ingresa tu contraseña actual");
    });
});
