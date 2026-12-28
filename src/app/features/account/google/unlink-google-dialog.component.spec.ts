import { DIALOG_DATA } from "@angular/cdk/dialog";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { convertToParamMap, provideRouter, Router } from "@angular/router";
import type { AuthMethods } from "@app/core/auth/auth-methods";
import { ModalSession, ToastService } from "@app/shared";
import { fakeAuth, httpProviders, problem, settle, USER } from "@app/shared/account/account-testing";
import { fakeAuthMethods, WITHOUT_PASSWORD } from "@app/testing/auth-methods";
import { query, queryButton, queryInput, spacedText } from "@app/testing/dom";
import { UnlinkGoogleDialogComponent } from "./unlink-google-dialog.component";

const URL = "/api/v1/auth/google/unlink";
const PASSWORD = "input[autocomplete=current-password]";
const LINKED = { ...WITHOUT_PASSWORD, hasPassword: true };
const FIRST = "Antes de desvincular Google, crea una contraseña para no quedarte sin acceso.";

function setup(value: AuthMethods | null = LINKED) {
    const auth = fakeAuth({ ...USER, emailVerified: true });
    const methods = fakeAuthMethods(value);
    const order: string[] = [];
    const complete = vi.fn(() => {
        order.push("close");
        return Promise.resolve();
    });
    methods.googleUnlinked.mockImplementation(() => {
        order.push("unlinked");
    });
    const session = new ModalSession(convertToParamMap({}), "lg", "t-id", "d-id", {
        requestClose: vi.fn(() => Promise.resolve()),
        complete,
    });
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            ...httpProviders(auth),
            methods.provider,
            { provide: DIALOG_DATA, useValue: { session } },
        ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    const fixture = TestBed.createComponent(UnlinkGoogleDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const submit = async () => {
        el.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
        await settle(fixture);
    };
    const send = async () => {
        const input = queryInput(el, PASSWORD);
        input.value = "actual-1234";
        input.dispatchEvent(new Event("input"));
        await submit();
    };
    const fail = async (status: number, code: string, reason?: string) => {
        const details = reason ? [{ field: "currentPassword", message: "x", reason }] : [];
        const { body, init } = problem(status, code, details, { "Retry-After": "45" });
        http.expectOne(URL).flush(body, init);
        await settle(fixture);
    };
    return { fixture, el, http, methods, complete, navigate, order, submit, send, fail, text: () => spacedText(el) };
}

describe("UnlinkGoogleDialogComponent", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("dice con qué correo se deja de entrar y pide la contraseña", () => {
        const { text, el } = setup();
        expect(text()).toContain("Ingresa tu contraseña actual para desconectar ana@gmail.com.");
        expect(query(el, "[data-testid=open-sessions]").textContent).toContain(
            "Las sesiones que ya tengas abiertas no se cerrarán al desvincular Google.",
        );
        expect(el.querySelector(PASSWORD)).not.toBeNull();
        expect(text()).toContain("Cancelar");
        expect(query(el, "[data-testid=submit]").textContent.trim()).toBe("Desvincular Google");
    });

    it("204: cierra, avisa y después actualiza los métodos", async () => {
        const { send, http, fixture, order } = setup();
        await send();
        const request = http.expectOne(URL);
        expect(request.request.body).toEqual({ currentPassword: "actual-1234" });
        request.flush(null, { status: 204, statusText: "No Content" });
        await settle(fixture);
        expect(order).toEqual(["close", "unlinked"]);
        expect(
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        ).toEqual(["Desvinculaste Google."]);
    });

    it("la contraseña errónea se marca en el campo", async () => {
        const { send, fail, el, text, complete } = setup();
        await send();
        await fail(422, "unprocessable_entity", "current_password_incorrect");
        expect(text()).toContain("La contraseña no es correcta");
        expect(queryInput(el, PASSWORD).getAttribute("aria-invalid")).toBe("true");
        expect(complete).not.toHaveBeenCalled();
    });

    it("429 bloquea con cuenta atrás", async () => {
        const { send, fail, text, el } = setup();
        await send();
        await fail(429, "too_many_requests");
        expect(text()).toContain("Vuelve a intentarlo en 00:45");
        expect(query(el, "[data-testid=submit]").getAttribute("aria-disabled")).toBe("true");
    });

    it("sin contraseña explica que primero hay que crearla y no envía nada", async () => {
        const { text, el, http, fixture, order, navigate } = setup({ ...LINKED, hasPassword: false });
        expect(text()).toContain(FIRST);
        expect(el.querySelector("form")).toBeNull();
        expect(text()).not.toContain("para desconectar");
        const create = [...el.querySelectorAll("button")].find(
            (item) => item.textContent.trim() === "Crear contraseña",
        );
        create?.click();
        await settle(fixture);
        expect(order).toEqual(["close"]);
        expect(navigate).toHaveBeenCalledWith([{ outlets: { modal: ["contrasena"] } }], {
            queryParamsHandling: "preserve",
        });
        http.expectNone(URL);
    });

    it("422 password_required_to_unlink muestra la misma explicación y relee los métodos", async () => {
        const { send, fail, text, methods } = setup();
        await send();
        await fail(422, "unprocessable_entity", "password_required_to_unlink");
        expect(text()).toContain(FIRST);
        expect(methods.refresh).toHaveBeenCalledTimes(1);
    });

    it("mientras lee muestra el esqueleto y si falla, «Reintentar»", () => {
        const { el, methods, fixture } = setup(null);
        expect(el.querySelector("zx-skeleton")).not.toBeNull();
        expect(queryButton(el, "[data-testid=submit]").getAttribute("aria-disabled")).toBe("true");
        methods.error.set(new Error("x"));
        fixture.detectChanges();
        expect(el.querySelector("zx-error-state")?.textContent).toContain("Reintentar");
    });

    it("sin Google vinculado se cierra sola", () => {
        const { complete } = setup({ ...LINKED, google: null });
        TestBed.tick();
        expect(complete).toHaveBeenCalledTimes(1);
    });
});
