import { Dialog } from "@angular/cdk/dialog";
import { HttpTestingController } from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import type { OwnEmailChange } from "@app/core/account-support/support-model";
import { query, spacedText } from "@app/testing/dom";
import { NOW, TIME_ZONE } from "../format/clock";
import { ToastService } from "../toast/toast.service";
import { fakeAuth, httpProviders, problem, setVisibility, settle, USER } from "./account-testing";
import { EmailChangeBannerComponent } from "./email-change-banner.component";

const URL = "/api/v1/auth/email-change";
function must<T>(value: T | null): T {
    if (value === null) {
        throw new Error("Se esperaba el aviso");
    }
    return value;
}

const AWAITING: OwnEmailChange = {
    newEmailMasked: "n***@example.com",
    status: "AWAITING_CONFIRMATION",
    appliesAt: null,
    createdAt: "2026-12-28T12:00:00.000Z",
};

async function setup(pending: OwnEmailChange | null, role: "MEMBER" | "READER" = "MEMBER") {
    let now = new Date("2026-12-28T12:00:00Z").getTime();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "**", children: [] }]),
            ...httpProviders(fakeAuth({ ...USER, role })),
            { provide: NOW, useValue: () => new Date(now) },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(EmailChangeBannerComponent);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
    http.expectOne(URL).flush({ pending });
    await settle(fixture);
    const banner = () => el.querySelector<HTMLElement>("[data-testid=email-change-banner]");
    const dialogButton = (label: string) =>
        [...document.querySelectorAll<HTMLButtonElement>("zx-confirm-dialog button")].find(
            (button) => button.textContent.trim() === label,
        );
    return {
        http,
        fixture,
        el,
        banner,
        advance: (ms: number) => {
            now += ms;
        },
        toasts: () =>
            TestBed.inject(ToastService)
                .toasts()
                .map((toast) => toast.message),
        confirm: async (label = "Cancelar cambio") => {
            query(el, "button").click();
            await settle(fixture);
            dialogButton(label)?.click();
            await vi.waitFor(() => {
                expect(TestBed.inject(Dialog).openDialogs).toHaveLength(0);
            });
            await settle(fixture);
        },
    };
}

describe("aviso de cambio de correo", () => {
    afterEach(() => {
        document.body.replaceChildren();
        Reflect.deleteProperty(document, "visibilityState");
    });

    it("R15: sin solicitud no hay aviso ni contenido", async () => {
        const { banner, el } = await setup(null);
        expect(banner()).toBeNull();
        expect(el.children).toHaveLength(0);
        expect(el.className).toContain("empty:hidden");
    });

    it.each([
        [AWAITING, "Está pendiente de confirmarse."],
        [
            { ...AWAITING, status: "SCHEDULED" as const, appliesAt: "2026-12-29T18:30:00.000Z" },
            "Se aplicará a partir del 29 dic 2026, 12:30.",
        ],
        [{ ...AWAITING, status: "SCHEDULED" as const }, "En cuanto te enviemos el aviso correrán 24 horas."],
    ])("R15: estado %#, sin botón de descartar, también para un lector", async (pending, state) => {
        const { banner } = await setup(pending, "READER");
        const region = banner();
        expect(region?.getAttribute("role")).toBe("region");
        expect(spacedText(must(region))).toContain("Hay un cambio de correo en curso");
        expect(spacedText(must(region))).toContain(
            `Alguien de soporte pidió cambiar tu correo a n***@example.com. ${state}`,
        );
        expect([...(region?.querySelectorAll("button") ?? [])].map((b) => b.textContent.trim())).toEqual([
            "Cancelar cambio",
        ]);
    });

    it("R16: vuelve a leer al regresar a la pestaña y al navegar pasados 60 s, sin sondeo", async () => {
        const { http, advance, fixture } = await setup(AWAITING);
        setVisibility("hidden");
        http.expectNone(URL);
        setVisibility("visible");
        http.expectOne(URL).flush({ pending: AWAITING });
        await TestBed.inject(Router).navigateByUrl("/uno");
        http.expectNone(URL);
        advance(60_000);
        await TestBed.inject(Router).navigateByUrl("/dos");
        await settle(fixture);
        http.expectOne(URL).flush({ pending: AWAITING });
        http.verify();
    });

    it("R17: pide confirmar y «Volver» no llama a la API", async () => {
        const { confirm, http, banner } = await setup(AWAITING);
        await confirm("Volver");
        http.expectNone(URL);
        expect(banner()).not.toBeNull();
    });

    it("R17: 204 retira el aviso y lo confirma", async () => {
        const { confirm, http, banner, toasts, fixture } = await setup(AWAITING);
        await confirm();
        const request = http.expectOne(URL);
        expect(request.request.method).toBe("DELETE");
        request.flush(null, { status: 204, statusText: "No Content" });
        await settle(fixture);
        expect(banner()).toBeNull();
        expect(toasts()).toContain("Cambio de correo cancelado");
    });

    it("R17: 404 lo retira y dice que ya no había nada", async () => {
        const { confirm, http, banner, toasts, fixture } = await setup(AWAITING);
        await confirm();
        const { body, init } = problem(404, "not_found");
        http.expectOne(URL).flush(body, init);
        await settle(fixture);
        expect(banner()).toBeNull();
        expect(toasts()).toContain("Ya no había un cambio pendiente");
    });

    it("R17: un 500 deja el aviso con el mensaje", async () => {
        const { confirm, http, banner, fixture, el } = await setup(AWAITING);
        await confirm();
        const { body, init } = problem(500, "internal_server_error");
        http.expectOne(URL).flush(body, init);
        await settle(fixture);
        expect(banner()).not.toBeNull();
        expect(query(el, "[data-testid=email-change-error]").textContent.trim()).toBe(
            "Algo salió mal de nuestro lado. Inténtalo más tarde.",
        );
    });
});
