import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from "@angular/router";
import { AuthService, type ExternalSignInResult } from "@app/core/auth";
import { GoogleSignIn, type GoogleFlow } from "@app/core/auth/google-sign-in";
import { ToastService } from "@app/shared";
import { queryButton, spacedText } from "@app/testing/dom";
import { GoogleReturnPageComponent } from "./google-return-page.component";

const FLOW: GoogleFlow = { remember: true, retorno: "/cuentas", modo: "register" };

async function setup(
    params: Record<string, string>,
    options: { results?: ExternalSignInResult[]; authenticated?: boolean; flow?: GoogleFlow } = {},
) {
    const results = [...(options.results ?? ["ok" as const])];
    const completeExternalSignIn = vi.fn(() => Promise.resolve(results.shift() ?? "ok"));
    const google = { read: vi.fn(() => options.flow ?? FLOW), clear: vi.fn() };
    TestBed.configureTestingModule({
        providers: [
            provideRouter([]),
            {
                provide: AuthService,
                useValue: {
                    ready: Promise.resolve(),
                    isAuthenticated: signal(options.authenticated ?? false),
                    completeExternalSignIn,
                },
            },
            { provide: GoogleSignIn, useValue: google },
            { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(params) } } },
        ],
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
    const navigateByUrl = vi.spyOn(router, "navigateByUrl").mockResolvedValue(true);
    const fixture = TestBed.createComponent(GoogleReturnPageComponent);
    const settle = async () => {
        for (let i = 0; i < 8; i++) {
            await Promise.resolve();
            fixture.detectChanges();
        }
    };
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const before = spacedText(el);
    await settle();
    const toasts = () =>
        TestBed.inject(ToastService)
            .toasts()
            .map((toast) => toast.message);
    return { el, before, settle, navigate, navigateByUrl, completeExternalSignIn, google, toasts };
}

const replaced = (queryParams: Record<string, string | null>) => ({ queryParams, replaceUrl: true });

describe("GoogleReturnPageComponent", () => {
    it("resultado=ok: «Entrando…», abre la sesión con «mantener» y reemplaza por el retorno", async () => {
        const { before, completeExternalSignIn, navigateByUrl, google, toasts } = await setup({ resultado: "ok" });
        expect(before).toContain("Entrando…");
        expect(completeExternalSignIn).toHaveBeenCalledWith(true);
        expect(navigateByUrl).toHaveBeenCalledWith("/cuentas", { replaceUrl: true });
        expect(google.clear).toHaveBeenCalled();
        expect(toasts()).toEqual([]);
    });

    it("sin retorno guardado va a Inicio y sin «mantener» si no hay datos", async () => {
        const flow = { remember: false, retorno: null, modo: "login" as const };
        const { completeExternalSignIn, navigateByUrl } = await setup({ resultado: "ok" }, { flow });
        expect(completeExternalSignIn).toHaveBeenCalledWith(false);
        expect(navigateByUrl).toHaveBeenCalledWith("/", { replaceUrl: true });
    });

    it("nuevo=1 avisa que se creó la cuenta", async () => {
        const { toasts } = await setup({ resultado: "ok", nuevo: "1" });
        expect(toasts()).toEqual(["Creaste tu cuenta en Zaldeo."]);
    });

    it("con la sesión ya abierta lleva a Inicio sin renovar", async () => {
        const { navigate, completeExternalSignIn } = await setup({ resultado: "ok" }, { authenticated: true });
        expect(completeExternalSignIn).not.toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledWith(["/"], replaced({}));
    });

    it("sesión rechazada: vuelve al acceso con el aviso y conserva retorno y pestaña", async () => {
        const { navigate } = await setup({ resultado: "ok" }, { results: ["denied"] });
        expect(navigate).toHaveBeenCalledWith(
            ["/acceso"],
            replaced({ modo: "registro", retorno: "/cuentas", aviso: "google-sin_sesion" }),
        );
    });

    it("fallo del servidor: estado de error con «Reintentar» que vuelve a intentarlo", async () => {
        const { el, settle, completeExternalSignIn, navigateByUrl, google } = await setup(
            { resultado: "ok" },
            { results: ["failed", "ok"] },
        );
        expect(spacedText(el)).toContain("No pudimos abrir tu sesión");
        expect(google.clear).not.toHaveBeenCalled();
        const retry = queryButton(el, "button");
        expect(retry.textContent.trim()).toBe("Reintentar");
        retry.click();
        await settle();
        expect(completeExternalSignIn).toHaveBeenCalledTimes(2);
        expect(navigateByUrl).toHaveBeenCalledWith("/cuentas", { replaceUrl: true });
    });

    it.each([
        ["cancelado", "google-cancelado", "registro"],
        ["sesion_expirada", "google-sesion_expirada", "registro"],
        ["google_fallo", "google-google_fallo", "registro"],
        ["correo_no_verificado", "google-correo_no_verificado", "registro"],
        ["cuenta_existente", "google-cuenta_existente", null],
        ["cuenta_ya_vinculada", "google-cuenta_ya_vinculada", null],
        ["demasiados_intentos", "google-demasiados_intentos", "registro"],
        ["sin_sesion", "google-google_fallo", "registro"],
        ["https://otro.test", "google-google_fallo", "registro"],
    ])("error=%s vuelve al acceso con %s", async (error, aviso, modo) => {
        const { navigate, completeExternalSignIn } = await setup({ error });
        expect(completeExternalSignIn).not.toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledWith(["/acceso"], replaced({ modo, retorno: "/cuentas", aviso }));
    });

    it("cuenta_existente con una invitación pendiente conserva el retorno a /invitacion", async () => {
        const flow = { remember: true, retorno: "/invitacion", modo: "register" as const };
        const { navigate } = await setup({ error: "cuenta_existente" }, { flow });
        expect(navigate).toHaveBeenCalledWith(
            ["/acceso"],
            replaced({ modo: null, retorno: "/invitacion", aviso: "google-cuenta_existente" }),
        );
    });

    it("error con sesión abierta lleva al perfil como sesión no válida", async () => {
        const { navigate } = await setup({ error: "cancelado" }, { authenticated: true });
        expect(navigate).toHaveBeenCalledWith(["/perfil"], replaced({ google: "sesion_no_valida" }));
    });

    it.each<Record<string, string>>([{}, { resultado: "otra" }, { destino: "https://otro.test" }])(
        "sin parámetros reconocibles lleva al acceso (%o)",
        async (params) => {
            const { navigate } = await setup(params);
            expect(navigate).toHaveBeenCalledWith(["/acceso"], replaced({}));
        },
    );
});
