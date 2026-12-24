import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { query, queryButton, spacedText } from "@app/testing/dom";
import { fakeAuth, httpProviders, problem, settle, USER } from "./account-testing";
import { ResendVerificationComponent } from "./resend-verification.component";

const URL = "/api/v1/auth/email-verification";

function setup() {
    TestBed.configureTestingModule({ providers: httpProviders(fakeAuth()) });
    const fixture = TestBed.createComponent(ResendVerificationComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = () => queryButton(el, "[data-testid=resend-verification]");
    return {
        fixture,
        el,
        button,
        http: TestBed.inject(HttpTestingController),
        press: async () => {
            button().click();
            await settle(fixture);
        },
    };
}

describe("ResendVerificationComponent", () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("envía una sola vez, anuncia el correo con el aviso de spam e impide reenviar 60 s", async () => {
        const { el, button, http, press, fixture } = setup();
        await press();
        await press();
        const request = http.expectOne(URL);
        expect(request.request.method).toBe("POST");
        request.flush(null, { status: 202, statusText: "Accepted" });
        await settle(fixture);
        expect(spacedText(el)).toContain(
            "Te enviamos un correo. Revisa también la carpeta de spam. Si llega ahí, márcalo como deseado.",
        );
        expect(query(el, "[data-testid=cooldown-clock]").textContent.trim()).toBe("01:00");
        expect(button().getAttribute("aria-disabled")).toBe("true");
        await press();
        http.expectNone(URL);
        await vi.advanceTimersByTimeAsync(60_000);
        await settle(fixture);
        expect(button().hasAttribute("aria-disabled")).toBe(false);
    });

    it("con 429 bloquea los segundos de Retry-After con cuenta atrás", async () => {
        const { el, button, http, press, fixture } = setup();
        await press();
        const { body, init } = problem(429, "too_many_requests", [], { "Retry-After": "95" });
        http.expectOne(URL).flush(body, init);
        await settle(fixture);
        expect(spacedText(el)).toContain("Ya pediste varios correos. Vuelve a intentarlo en 01:35 .");
        expect(button().getAttribute("aria-disabled")).toBe("true");
    });

    it("con otro error muestra el mensaje y deja el botón disponible", async () => {
        const { el, button, http, press, fixture } = setup();
        await press();
        const { body, init } = problem(500, "internal_server_error");
        http.expectOne(URL).flush(body, init);
        await settle(fixture);
        expect(el.querySelector("[role=alert]")).not.toBeNull();
        expect(button().hasAttribute("aria-disabled")).toBe(false);
    });

    it("al recargar restaura la espera guardada y sigue bloqueado", () => {
        const until = Date.now() + 40_000;
        sessionStorage.setItem(`zx.email-cooldown.verify.${USER.id}`, JSON.stringify({ until, kind: "limited" }));
        const { el, button } = setup();
        expect(spacedText(el)).toContain("Vuelve a intentarlo en 00:40");
        expect(button().getAttribute("aria-disabled")).toBe("true");
    });
});
