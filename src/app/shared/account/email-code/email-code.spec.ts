import { HttpTestingController } from "@angular/common/http/testing";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { form, FormField } from "@angular/forms/signals";
import { query, queryInput, spacedText } from "@app/testing/dom";
import { fakeAuth, httpProviders, problem, USER } from "../account-testing";
import { EmailCooldowns } from "../email-cooldown.service";
import { EmailCodeFieldComponent } from "./email-code-field.component";
import { EmailCodeRequest } from "./email-code-request.service";
import { formatWait } from "./email-code-wait.component";

const URL = "/api/v1/auth/change-code";
const KEY = `zx.email-cooldown.code-password.${USER.id}`;

function setup() {
    TestBed.configureTestingModule({ providers: [...httpProviders(fakeAuth()), EmailCodeRequest] });
    return { code: TestBed.inject(EmailCodeRequest), http: TestBed.inject(HttpTestingController) };
}

beforeEach(() => {
    sessionStorage.clear();
});

describe("EmailCodeRequest", () => {
    it("202: «sent», envía propósito y contraseña y guarda la espera de 60 s sin contraseña", async () => {
        const { code, http } = setup();
        const pending = code.request("password", "secreta-123");
        expect(code.sending()).toBe(true);
        const request = http.expectOne(URL);
        expect(request.request.body).toEqual({ purpose: "password", currentPassword: "secreta-123" });
        request.flush(null, { status: 202, statusText: "Accepted" });
        expect(await pending).toBe("sent");
        expect(code.sending()).toBe(false);
        expect(code.cooldown("password").countdown.remaining()).toBe(60);
        expect(sessionStorage.getItem(KEY)).toContain('"kind":"sent"');
        expect(sessionStorage.getItem(KEY)).not.toContain("secreta-123");
    });

    it("sin contraseña (null) pide el código sin el campo", async () => {
        const { code, http } = setup();
        const pending = code.advance("password", null);
        const request = http.expectOne(URL);
        expect(request.request.body).toEqual({ purpose: "password" });
        request.flush(null, { status: 202, statusText: "Accepted" });
        expect(await pending).toBe("sent");
    });

    it("204: «not_required» sin espera", async () => {
        const { code, http } = setup();
        const pending = code.request("email", "x");
        http.expectOne(URL).flush(null, { status: 204, statusText: "No Content" });
        expect(await pending).toBe("not_required");
        expect(code.cooldown("email").active()).toBe(false);
    });

    it.each([
        ["con Retry-After", { "Retry-After": "90" }, 90],
        ["sin Retry-After", {}, 60],
    ])("429 %s bloquea", async (_name, headers, seconds) => {
        const { code, http } = setup();
        const pending = code.request("password", "x");
        const { body, init } = problem(429, "too_many_requests", [], headers);
        http.expectOne(URL).flush(body, init);
        expect(await pending).toBe("limited");
        expect(code.limited("password")).toBe(true);
        expect(code.cooldown("password").countdown.remaining()).toBe(seconds);
    });

    it("422: devuelve el error y no abre espera", async () => {
        const { code, http } = setup();
        const pending = code.request("password", "x");
        const { body, init } = problem(422, "unprocessable_entity");
        http.expectOne(URL).flush(body, init);
        expect(await pending).toMatchObject({ status: 422 });
        expect(code.cooldown("password").active()).toBe(false);
    });

    it("una segunda pulsación mientras responde no repite la petición", async () => {
        const { code, http } = setup();
        const first = code.request("password", "x");
        expect(await code.request("password", "x")).toBe("busy");
        http.expectOne(URL).flush(null, { status: 202, statusText: "Accepted" });
        await first;
    });

    it("la espera es por usuario y propósito, se restaura y vence con el reloj", async () => {
        vi.useFakeTimers();
        try {
            const { code, http } = setup();
            const pending = code.request("password", "x");
            http.expectOne(URL).flush(null, { status: 202, statusText: "Accepted" });
            await pending;
            expect(code.cooldown("email").active()).toBe(false);
            expect(TestBed.inject(EmailCooldowns).get("code-password", "otro").active()).toBe(false);
            expect(await code.advance("password", "x")).toBe("sent");
            http.expectNone(URL);

            TestBed.resetTestingModule();
            const after = setup();
            expect(after.code.cooldown("password").active()).toBe(true);
            vi.advanceTimersByTime(60_000);
            expect(after.code.cooldown("password").active()).toBe(false);
            void after.code.advance("password", "x");
            after.http.expectOne(URL);
        } finally {
            vi.useRealTimers();
        }
    });

    it("finish borra la espera y cierra el paso", async () => {
        const { code, http } = setup();
        const pending = code.request("password", "x");
        http.expectOne(URL).flush(null, { status: 202, statusText: "Accepted" });
        await pending;
        code.open({ sent: true });
        code.finish("password");
        expect(code.active()).toBe(false);
        expect(code.cooldown("password").active()).toBe(false);
        expect(sessionStorage.getItem(KEY)).toBeNull();
    });
});

@Component({
    imports: [EmailCodeFieldComponent, FormField],
    template: `<zx-email-code-field
        label="Código de 6 dígitos"
        email="ana@example.com"
        [cooldown]="cooldown"
        [sent]="true"
        [formField]="codeForm.code"
    />`,
})
class HostComponent {
    readonly model = signal({ code: "" });
    readonly codeForm = form(this.model);
    readonly cooldown = TestBed.inject(EmailCooldowns).get("code-password", USER.id);
}

describe("zx-email-code-field", () => {
    function render() {
        const fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const input = queryInput(el, "input");
        const type = (value: string) => {
            input.value = value;
            input.dispatchEvent(new Event("input"));
            fixture.detectChanges();
        };
        return { fixture, el, input, type, model: fixture.componentInstance.model };
    }

    it("usa teclado numérico, one-time-code y el correo en el texto", () => {
        const { el, input } = render();
        expect(input.getAttribute("inputmode")).toBe("numeric");
        expect(input.getAttribute("autocomplete")).toBe("one-time-code");
        expect(input.hasAttribute("maxlength")).toBe(false);
        expect(spacedText(el)).toContain("Te enviamos un código a ana@example.com.");
    });

    it.each([
        ["123 456", "123456"],
        ["123-456", "123456"],
        ["012345", "012345"],
        ["12345678", "123456"],
        ["abc", ""],
    ])("al escribir o pegar %j queda %j", (typed, expected) => {
        const { input, type, model } = render();
        type(typed);
        expect(input.value).toBe(expected);
        expect(model().code).toBe(expected);
    });

    it("no guarda el código en el almacenamiento ni en la URL", () => {
        const { type } = render();
        type("482913");
        const stored = [sessionStorage, localStorage].flatMap((storage) =>
            Object.keys(storage).map((key) => storage.getItem(key)),
        );
        expect(JSON.stringify(stored)).not.toContain("482913");
        expect(location.href).not.toContain("482913");
    });

    it("con espera de reenvío bloquea el botón y la cuenta atrás no se anuncia cada segundo", () => {
        const { fixture, el } = render();
        fixture.componentInstance.cooldown.start(60, "sent");
        fixture.detectChanges();
        expect(query(el, "[data-testid=resend-code]").getAttribute("aria-disabled")).toBe("true");
        expect(query(el, "[data-testid=code-clock]").closest("[aria-live]")).toBeNull();
        fixture.componentInstance.cooldown.clear();
    });

    it.each([
        [59, "00:59"],
        [3599, "59:59"],
        [3600, "1 h 0 min"],
        [7260, "2 h 1 min"],
        [86_400, "24 h 0 min"],
    ])("formatWait(%d) = %s", (seconds, expected) => {
        expect(formatWait(seconds)).toBe(expected);
    });
});
