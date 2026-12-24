import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import type { Type } from "@angular/core";
import type { SessionUser } from "@app/core/auth";
import { query, spacedText } from "@app/testing/dom";
import { fakeAuth, httpProviders, setVisibility, settle, USER } from "./account-testing";
import { EmailStatusComponent } from "./email-status.component";
import { BANNER_KEY, VerifyBannerComponent } from "./verify-banner.component";

const ME = "/api/v1/auth/me";

function setup<T>(component: Type<T>, user: SessionUser = USER) {
    const auth = fakeAuth(user);
    TestBed.configureTestingModule({ providers: httpProviders(auth) });
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return { fixture, auth, el: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
}

describe("aviso y estado del correo", () => {
    beforeEach(() => {
        sessionStorage.clear();
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    });
    afterEach(() => {
        vi.useRealTimers();
        Reflect.deleteProperty(document, "visibilityState");
    });

    it("sin confirmar: título, correo, sin afirmar un envío, enviar y «Ahora no» que lo oculta en la pestaña", async () => {
        const { el, fixture } = setup(VerifyBannerComponent);
        const banner = query(el, "[data-testid=verify-banner]");
        expect(spacedText(banner)).toContain("Confirma tu correo");
        expect(spacedText(banner)).toContain("ana@example.com");
        expect(spacedText(banner)).toContain("Si no ves el enlace, revisa tu carpeta de spam o pídelo.");
        expect(spacedText(banner)).not.toContain("Te enviamos");
        expect(spacedText(banner)).toContain("Enviar correo");
        [...banner.querySelectorAll("button")].find((b) => b.textContent.trim() === "Ahora no")?.click();
        await settle(fixture);
        expect(sessionStorage.getItem(BANNER_KEY)).toBe("off");
    });

    it("no aparece si ya se cerró en la pestaña ni con el correo confirmado", () => {
        sessionStorage.setItem(BANNER_KEY, "off");
        expect(setup(VerifyBannerComponent).el.querySelector("section")).toBeNull();
        sessionStorage.clear();
        TestBed.resetTestingModule();
        expect(setup(VerifyBannerComponent, { ...USER, emailVerified: true }).el.querySelector("section")).toBeNull();
    });

    it("el estado del perfil es fijo: sin confirmar con reenviar, o confirmado sin él", () => {
        const pending = setup(EmailStatusComponent).el;
        expect(spacedText(pending)).toContain("Correo sin confirmar");
        expect(pending.querySelector("[data-testid=resend-verification]")).not.toBeNull();
        TestBed.resetTestingModule();
        const done = setup(EmailStatusComponent, { ...USER, emailVerified: true }).el;
        expect(spacedText(done)).toContain("Correo confirmado");
        expect(done.querySelector("button")).toBeNull();
    });

    it("al volver a primer plano pide /auth/me como mucho cada 30 s y retira el aviso confirmado", async () => {
        const { el, fixture, http, auth } = setup(VerifyBannerComponent);
        setVisibility("hidden");
        http.expectNone(ME);
        setVisibility("visible");
        http.expectOne(ME).flush(USER);
        await settle(fixture);
        await vi.advanceTimersByTimeAsync(29_000);
        setVisibility("visible");
        http.expectNone(ME);
        await vi.advanceTimersByTimeAsync(1000);
        setVisibility("visible");
        http.expectOne(ME).flush({ ...USER, emailVerified: true });
        await settle(fixture);
        expect(auth.updateUser).toHaveBeenLastCalledWith({ ...USER, emailVerified: true });
        expect(el.querySelector("[data-testid=verify-banner]:not([inert])")).toBeNull();
        await vi.advanceTimersByTimeAsync(60_000);
        setVisibility("visible");
        http.expectNone(ME);
    });
});
