import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { errorInterceptor } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, HOUSEHOLD_STORAGE } from "@app/core/groups";
import { group, GROUP_ID, groupPage } from "@app/core/groups/group-fixtures";
import { INVITATION_STORAGE_KEY } from "@app/core/invitations/pending-code";
import { LimitsService } from "@app/core/limits/limits.service";
import { ToastService } from "@app/shared";
import { query, queryInput, spacedText } from "@app/testing/dom";
import { InvitationPageComponent } from "./invitation-page.component";

const CODE = "ABCD-EFGH-JKMN";
const PREVIEW_URL = "/api/v1/invitaciones/consultar";
const ACCEPT_URL = "/api/v1/invitaciones/aceptar";
const PREVIEW = {
    household: { name: "Familia Gómez" },
    invitedBy: { name: "Ana Gómez" },
    role: "MEMBER",
    expiresAt: "2027-01-05T12:00:00.000Z",
    alreadyMember: false,
};
const UNAVAILABLE =
    "Esta invitación no está disponible. Puede que el código esté mal escrito, haya vencido, se haya usado o se haya revocado. Pide una nueva.";

const toasts = () =>
    TestBed.inject(ToastService)
        .toasts()
        .map((toast) => toast.message);

async function settle(harness: RouterTestingHarness): Promise<void> {
    for (let i = 0; i < 4; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        harness.detectChanges();
    }
}

async function setup(url = `/invitacion#codigo=${CODE}`, authenticated = true) {
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "invitacion", component: InvitationPageComponent },
                { path: "grupo", children: [] },
                { path: "grupo/:id", children: [] },
                { path: "acceso", children: [] },
            ]),
            provideHttpClient(withInterceptors([errorInterceptor])),
            provideHttpClientTesting(),
            { provide: HOUSEHOLD_STORAGE, useValue: null },
            {
                provide: AuthService,
                useValue: {
                    ready: Promise.resolve(),
                    isAuthenticated: signal(authenticated),
                    user: signal(authenticated ? { id: "u1" } : null),
                    role: signal("MEMBER"),
                },
            },
        ],
    });
    const logs = (["log", "warn", "error", "info", "debug"] as const).map((name) =>
        vi.spyOn(console, name).mockImplementation(() => undefined),
    );
    const harness = await RouterTestingHarness.create();
    document.body.append(harness.fixture.nativeElement as HTMLElement);
    await harness.navigateByUrl(url);
    await settle(harness);
    const el = harness.fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    return {
        harness,
        el,
        http,
        logs,
        router: TestBed.inject(Router),
        state: () => query(el, "[data-state]").getAttribute("data-state"),
        text: () => spacedText(query(el, "zx-invitation-flow")),
        button: (label: string) => {
            const found = [...el.querySelectorAll<HTMLElement>("button, a")].find(
                (b) => b.textContent.trim() === label,
            );
            if (!found) {
                throw new Error(`Sin botón ${label}`);
            }
            return found;
        },
        async reply(path: string, body: object | null, status = 200, headers: Record<string, string> = {}) {
            http.expectOne(path).flush(body, { status, statusText: "s", headers });
            await settle(harness);
        },
        async type(value: string) {
            const input = queryInput(el, "input");
            input.value = value;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            query(el, "form").dispatchEvent(new Event("submit", { cancelable: true }));
            await settle(harness);
        },
    };
}

type Env = Awaited<ReturnType<typeof setup>>;

const failure = (code: string, details?: object[]) => ({
    error: { code, message: "server text", ...(details ? { details } : {}) },
});

// Los topes propios se consultan al mostrar la vista previa.
async function preview(env: Env, limits: object = { resources: [], writes: null }) {
    await env.reply(PREVIEW_URL, PREVIEW);
    env.http.match("/api/v1/limites").forEach((request) => {
        request.flush(limits);
    });
    await settle(env.harness);
}

const stored = () => sessionStorage.getItem(INVITATION_STORAGE_KEY);

beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
});

afterEach(() => {
    TestBed.inject(ToastService).clear();
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

describe("InvitationPageComponent: llegada con código", () => {
    it("guarda el código y quita el fragmento antes de consultar, sin dejarlo en ningún otro sitio", async () => {
        const env = await setup();
        expect(env.router.url).toBe("/invitacion");
        expect(stored()).toContain(CODE);
        const request = env.http.expectOne(PREVIEW_URL);
        expect(request.request.body).toEqual({ code: CODE });
        expect(request.request.urlWithParams).toBe(PREVIEW_URL);
        request.flush(PREVIEW);
        await settle(env.harness);
        expect(env.router.url).toBe("/invitacion");
        expect(window.location.href).not.toContain(CODE);
        expect(JSON.stringify(window.history.state)).not.toContain(CODE);
        expect(JSON.stringify(Object.entries(localStorage))).not.toContain(CODE);
        expect(sessionStorage.getItem("zx.google-flow")).toBeNull();
        expect(document.title).not.toContain(CODE);
        expect(document.cookie).not.toContain(CODE);
        expect(env.el.textContent).not.toContain(CODE);
        for (const log of env.logs) {
            expect(JSON.stringify(log.mock.calls)).not.toContain(CODE);
        }
    });

    it("un código en la consulta se descarta y se quita", async () => {
        const env = await setup(`/invitacion?codigo=${CODE}`);
        expect(env.router.url).toBe("/invitacion");
        expect(stored()).toBeNull();
        env.http.expectNone(PREVIEW_URL);
        expect(env.state()).toBe("entry");
    });

    it("un fragmento que llega con la página abierta reinicia el flujo", async () => {
        const env = await setup("/invitacion");
        await env.harness.navigateByUrl("/invitacion#codigo=WXYZ");
        await settle(env.harness);
        expect(env.router.url).toBe("/invitacion");
        expect(env.http.expectOne(PREVIEW_URL).request.body).toEqual({ code: "WXYZ" });
    });

    it("sin sesión explica la invitación, lleva a acceso con retorno y no llama a la API", async () => {
        const env = await setup(`/invitacion#codigo=${CODE}`, false);
        expect(env.state()).toBe("anonymous");
        expect(env.text()).toContain(
            "Tienes una invitación a un hogar. Inicia sesión o crea tu cuenta para ver de quién es.",
        );
        expect(env.button("Iniciar sesión").getAttribute("href")).toBe("/acceso?retorno=%2Finvitacion");
        expect(env.button("Crear cuenta").getAttribute("href")).toBe("/acceso?modo=registro&retorno=%2Finvitacion");
        env.http.expectNone(() => true);
        expect(stored()).toContain(CODE);
    });
});

describe("InvitationPageComponent: código escrito", () => {
    it("ofrece el campo, exige un valor y consulta con el código extraído de un enlace pegado", async () => {
        const env = await setup("/invitacion");
        expect(env.state()).toBe("entry");
        expect(env.el.querySelector("label")?.textContent.trim()).toBe("Código de invitación");
        expect(env.button("Continuar")).toBeDefined();
        await env.type("   ");
        expect(env.text()).toContain("Escribe el código.");
        await env.type("A".repeat(41));
        expect(env.text()).toContain("El código admite hasta 40 caracteres.");
        env.http.expectNone(PREVIEW_URL);
        await env.type(`https://app.example/invitacion#codigo=${CODE}`);
        expect(env.http.expectOne(PREVIEW_URL).request.body).toEqual({ code: CODE });
        expect(stored()).toContain(CODE);
    });

    it("sin sesión guarda el código y muestra la invitación pendiente", async () => {
        const env = await setup("/invitacion", false);
        await env.type(CODE);
        expect(env.state()).toBe("anonymous");
        expect(stored()).toContain(CODE);
        env.http.expectNone(() => true);
    });
});

describe("InvitationPageComponent: ver y aceptar", () => {
    it("muestra esqueleto mientras consulta y luego la vista previa completa sin aceptar", async () => {
        const env = await setup();
        expect(env.state()).toBe("loading");
        expect(env.el.querySelector("zx-skeleton")).not.toBeNull();
        await preview(env);
        const text = env.text();
        expect(query(env.el, "h1").textContent.trim()).toBe("Te invitaron a Familia Gómez");
        expect(document.activeElement).toBe(query(env.el, "h1"));
        expect(text).toContain("Ana Gómez te invita como Miembro.");
        expect(text).toContain("Miembro: registra y consulta.");
        expect(text).toMatch(/Vence el 5 ene\.? 2027\./);
        expect(text).toContain("Los miembros del hogar verán tu nombre y tu correo.");
        expect(env.button("Aceptar y unirme")).toBeDefined();
        expect(env.button("Ahora no")).toBeDefined();
        env.http.expectNone(ACCEPT_URL);
    });

    it("aceptar envía una sola vez, activa el hogar, avisa, olvida el código y lleva al grupo", async () => {
        const env = await setup();
        await preview(env);
        const accept = env.button("Aceptar y unirme");
        accept.click();
        accept.click();
        await settle(env.harness);
        expect(accept.getAttribute("aria-busy")).toBe("true");
        const requests = env.http.match(ACCEPT_URL);
        expect(requests).toHaveLength(1);
        expect(requests[0]?.request.body).toEqual({ code: CODE });
        requests[0]?.flush(group());
        await settle(env.harness);
        expect(TestBed.inject(ActiveGroup).activeId()).toBe(GROUP_ID);
        env.http
            .match((r) => r.url === "/api/v1/grupohogares")
            .at(-1)
            ?.flush(groupPage([group()]));
        expect(toasts()).toContain("Ya formas parte de Familia Gómez.");
        expect(stored()).toBeNull();
        expect(env.router.url).toBe(`/grupo/${GROUP_ID}`);
    });

    it("«Ahora no» olvida el código sin llamar al servidor y vuelve a Grupo familiar", async () => {
        const env = await setup();
        await preview(env);
        env.button("Ahora no").click();
        await settle(env.harness);
        env.http.expectNone(ACCEPT_URL);
        expect(stored()).toBeNull();
        expect(env.router.url).toBe("/grupo");
    });

    it("alreadyMember dice que ya forma parte y ofrece ir a los grupos sin botón de aceptar", async () => {
        const env = await setup();
        await env.reply(PREVIEW_URL, { ...PREVIEW, alreadyMember: true });
        expect(query(env.el, "h1").textContent.trim()).toBe("Ya formas parte de este hogar.");
        expect(env.text()).not.toContain("Aceptar y unirme");
        expect(stored()).toBeNull();
        env.button("Ir a mis grupos").click();
        await settle(env.harness);
        expect(env.router.url).toBe("/grupo");
    });

    it("un 409 conflict al aceptar dice que ya forma parte", async () => {
        const env = await setup();
        await preview(env);
        env.button("Aceptar y unirme").click();
        await env.reply(ACCEPT_URL, failure("conflict"), 409);
        expect(env.state()).toBe("member");
        expect(stored()).toBeNull();
    });

    it.each(["consultar", "aceptar"])("un 404 al %s no distingue la causa y deja escribir otro", async (step) => {
        const env = await setup();
        if (step === "aceptar") {
            await preview(env);
            env.button("Aceptar y unirme").click();
        }
        await env.reply(step === "aceptar" ? ACCEPT_URL : PREVIEW_URL, failure("invitation_not_available"), 404);
        expect(env.state()).toBe("unavailable");
        expect(env.text()).toContain(UNAVAILABLE);
        expect(stored()).toBeNull();
        expect(queryInput(env.el, "input").value).toBe("");
        await env.type("WXYZ");
        expect(env.http.expectOne(PREVIEW_URL).request.body).toEqual({ code: "WXYZ" });
    });

    it.each([
        [{ "Retry-After": "125" }, "en 02:05"],
        [{}, "más tarde"],
    ])("un 429 too_many_requests (%j) conserva el código y no reintenta solo", async (headers, wait) => {
        const env = await setup();
        await env.reply(PREVIEW_URL, failure("too_many_requests"), 429, headers);
        expect(env.text()).toContain(`Demasiados intentos con códigos de invitación. Podrás intentarlo ${wait}.`);
        expect(stored()).toContain(CODE);
        env.http.expectNone(PREVIEW_URL);
        env.button("Reintentar").click();
        await settle(env.harness);
        env.http.expectOne(PREVIEW_URL);
    });

    it("un 429 write_quota_exceeded al aceptar conserva la vista previa", async () => {
        const env = await setup();
        await preview(env);
        env.button("Aceptar y unirme").click();
        await env.reply(ACCEPT_URL, failure("write_quota_exceeded"), 429);
        expect(env.state()).toBe("preview");
        expect(env.text()).toContain("Llegaste al máximo de cambios de hoy y no se guardó nada.");
        expect(stored()).toContain(CODE);
    });

    it.each([
        ["households", 10, "Ya perteneces a 10 hogares, el máximo. Sal de uno para crear o unirte a otro."],
        ["household_members", 20, "El hogar llegó al máximo de 20 miembros."],
    ])("un 409 limit_reached de %s conserva vista y código", async (resource, limit, message) => {
        const env = await setup();
        await preview(env);
        env.button("Aceptar y unirme").click();
        await env.reply(
            ACCEPT_URL,
            failure("limit_reached", [{ field: "limit", message: "x", resource, limit, reason: "limit_reached" }]),
            409,
        );
        expect(env.state()).toBe("preview");
        expect(env.text()).toContain(message);
        expect(stored()).toContain(CODE);
    });

    it("con 10 hogares la vista previa lo dice y «Aceptar y unirme» queda con aria-disabled", async () => {
        TestBed.overrideProvider(LimitsService, { useFactory: () => new LimitsService(), deps: [] });
        const env = await setup();
        await preview(env, { resources: [{ resource: "households", used: 10, limit: 10 }], writes: null });
        const notice = query(env.el, "[data-testid='limit-notice']");
        expect(notice.textContent).toContain("Ya perteneces a 10 hogares, el máximo.");
        const accept = env.button("Aceptar y unirme");
        expect(accept.getAttribute("aria-disabled")).toBe("true");
        expect(accept.getAttribute("aria-describedby")).toBe(notice.parentElement?.closest("[id]")?.id);
        accept.click();
        env.http.expectNone(ACCEPT_URL);
    });

    it.each([0, 500, 503])("un %i al consultar conserva el código y ofrece «Reintentar»", async (status) => {
        const env = await setup();
        const request = env.http.expectOne(PREVIEW_URL);
        if (status === 0) {
            request.error(new ProgressEvent("error"));
        } else {
            request.flush(failure("internal_server_error"), { status, statusText: "e" });
        }
        await settle(env.harness);
        expect(env.state()).toBe("failed");
        expect(stored()).toContain(CODE);
        env.button("Reintentar").click();
        await settle(env.harness);
        env.http.expectOne(PREVIEW_URL);
    });

    it("un 500 al aceptar conserva la vista previa y «Reintentar» vuelve a aceptar", async () => {
        const env = await setup();
        await preview(env);
        env.button("Aceptar y unirme").click();
        await env.reply(ACCEPT_URL, failure("internal_server_error"), 500);
        expect(env.state()).toBe("preview");
        env.button("Reintentar").click();
        await settle(env.harness);
        env.http.expectOne(ACCEPT_URL);
        expect(stored()).toContain(CODE);
    });

    it("un 400 con detalle se muestra en el campo del código", async () => {
        const env = await setup();
        await env.reply(
            PREVIEW_URL,
            failure("invalid_request", [{ field: "code", message: "Must be at most 40 characters." }]),
            400,
        );
        expect(env.state()).toBe("entry");
        expect(queryInput(env.el, "input").getAttribute("aria-invalid")).toBe("true");
        expect(env.text()).toContain("El código admite hasta 40 caracteres.");
    });
});
