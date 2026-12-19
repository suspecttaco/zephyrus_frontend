import { provideHttpClient } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { AuthService } from "@app/core/auth";
import { NoticeWatcher, UnreadCountService } from "@app/core/notifications";
import { LiveNotices, RealtimeClient, WEBSOCKET_FACTORY } from "@app/core/realtime";
import { HOUSEHOLD_STORAGE } from "@app/core/groups";
import { group, groupPage } from "@app/core/groups/group-fixtures";
import { ShellComponent } from "./shell.component";
import { query } from "@app/testing/dom";

@Component({ template: "<p id='page'>Página</p>" })
class PageComponent {}

const URL = "/api/v1/notificaciones/unread-count";

async function setup(paths: string[] = ["", "perfil", "cuentas"], role = signal<string>("MEMBER")) {
    const children = paths.map((path) => ({
        path,
        ...(path === "" ? { pathMatch: "full" as const } : {}),
        component: PageComponent,
    }));
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideRouter([
                {
                    path: "",
                    component: ShellComponent,
                    children: [
                        ...children,
                        { path: "ancho", component: PageComponent, data: { layout: "wide" } },
                        { path: "**", component: PageComponent },
                    ],
                },
            ]),
            {
                provide: AuthService,
                useValue: {
                    user: signal({ name: "Ana", email: "a@b.c", role: "MEMBER" }),
                    role,
                    accessToken: () => null,
                },
            },
        ],
    });
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl("/");
    harness.fixture.detectChanges();
    http.expectOne(URL).flush({ unreadCount: 0 });
    const root = harness.fixture.nativeElement as HTMLElement;
    return { harness, http, root };
}

const main = (root: HTMLElement) => query(root, "main");
const container = (root: HTMLElement) => query(main(root), ":scope > div");

describe("ShellComponent", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("compone barra lateral, cabecera, main#contenido y el contenido de la ruta", async () => {
        const { root } = await setup();
        expect(root.querySelector("zx-sidebar")).not.toBeNull();
        expect(root.querySelector("zx-app-header")).not.toBeNull();
        expect(root.querySelector("zx-bottom-nav")).toBeNull();
        const content = main(root);
        expect(content.id).toBe("contenido");
        expect(content.getAttribute("tabindex")).toBe("-1");
        expect(content.classList.contains("max-w-content")).toBe(true);
        expect(content.className).toContain("p-gutter-md");
        expect(content.className).toContain("lg:p-gutter-xl");
        expect(content.className).toContain("pt-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)]");
        expect(content.className).toContain("env(safe-area-inset-bottom)");
        expect(content.querySelector("#page")).not.toBeNull();
    });

    it("una ruta con layout «wide» cambia el tope y el relleno lateral del main y las demás conservan los de siempre", async () => {
        const { harness, root } = await setup();
        expect(main(root).getAttribute("data-layout")).toBe("default");
        await harness.navigateByUrl("/ancho");
        harness.fixture.detectChanges();
        const content = main(root);
        expect(content.getAttribute("data-layout")).toBe("wide");
        for (const name of ["max-w-wide", "px-3", "sm:px-gutter-md", "lg:px-gutter-lg", "lg:py-gutter-xl"]) {
            expect(content.classList.contains(name)).toBe(true);
        }
        expect(content.classList.contains("max-w-content")).toBe(false);
        expect(content.className).toContain("pt-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)]");
        expect(content.className).toContain("env(safe-area-inset-bottom)");
        await harness.navigateByUrl("/perfil");
        harness.fixture.detectChanges();
        expect(main(root).getAttribute("data-layout")).toBe("default");
        expect(main(root).classList.contains("max-w-content")).toBe(true);
        expect(main(root).classList.contains("max-w-wide")).toBe(false);
    });

    it("el shell suma el aviso de conexión al relleno superior y descuenta su altura del alto mínimo", async () => {
        const { root } = await setup();
        expect(query(root, "zx-shell").classList.contains("zx-below-banner-pad")).toBe(true);
        expect(root.querySelector(".zx-below-banner-min-h")).not.toBeNull();
    });

    it("el primer elemento enfocable es «Saltar al contenido» y lleva el foco a main", async () => {
        const { root } = await setup();
        const first = root.querySelector<HTMLElement>("a[href], button");
        expect(first?.textContent.trim()).toBe("Saltar al contenido");
        first?.click();
        expect(document.activeElement).toBe(main(root));
    });

    it("el menú lateral lista solo Inicio y Cuentas y no hay barra inferior", async () => {
        const { root } = await setup();
        const side = [...(root.querySelector("zx-sidebar nav")?.querySelectorAll("a") ?? [])].map((a) =>
            a.getAttribute("href"),
        );
        expect(side).toEqual(["/", "/cuentas"]);
        expect(root.querySelector("zx-bottom-nav")).toBeNull();
    });

    it("«Administración» aparece y desaparece en el menú al cambiar el rol de la sesión", async () => {
        const role = signal<string>("MEMBER");
        const { harness, root } = await setup(["", "perfil", "cuentas", "administracion"], role);
        const hrefs = () =>
            [...(root.querySelector("zx-sidebar nav")?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"));
        expect(hrefs()).toEqual(["/", "/cuentas"]);
        role.set("HOUSEHOLD_ADMIN");
        harness.fixture.detectChanges();
        expect(hrefs()).toEqual(["/", "/cuentas", "/administracion"]);
        role.set("READER");
        harness.fixture.detectChanges();
        expect(hrefs()).toEqual(["/", "/cuentas"]);
    });

    it("sin la ruta de administración ni el administrador ve el ítem", async () => {
        const { root } = await setup(["", "perfil", "cuentas"], signal<string>("HOUSEHOLD_ADMIN"));
        const hrefs = [...(root.querySelector("zx-sidebar nav")?.querySelectorAll("a") ?? [])].map((a) =>
            a.getAttribute("href"),
        );
        expect(hrefs).toEqual(["/", "/cuentas"]);
    });

    it("la primera activación no anima ni mueve el foco", async () => {
        const { root } = await setup();
        expect(container(root).classList.contains("zx-route-enter")).toBe(false);
        expect(document.activeElement).not.toBe(main(root));
    });

    it("al cambiar de ruta anima el contenedor y pasa el foco a main", async () => {
        const { harness, http, root } = await setup();
        const before = container(root).getAttribute("data-route-key");
        await harness.navigateByUrl("/perfil");
        harness.fixture.detectChanges();
        expect(container(root).getAttribute("data-route-key")).not.toBe(before);
        expect(container(root).classList.contains("zx-route-enter")).toBe(true);
        expect(document.activeElement).toBe(main(root));
        http.verify();
    });

    it("un cambio solo de parámetros de consulta no anima ni mueve el foco", async () => {
        const { harness, root } = await setup();
        const key = container(root).getAttribute("data-route-key");
        (document.activeElement as HTMLElement | null)?.blur();
        await harness.navigateByUrl("/?x=1");
        harness.fixture.detectChanges();
        expect(container(root).getAttribute("data-route-key")).toBe(key);
        expect(container(root).classList.contains("zx-route-enter")).toBe(false);
        expect(document.activeElement).not.toBe(main(root));
    });

    it("pide el contador al crearse y al volver a ser visible la pestaña tras 60 s oculta, no antes", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const { http } = await setup();
        const hide = () => {
            Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
            document.dispatchEvent(new Event("visibilitychange"));
        };
        const show = () => {
            Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
            document.dispatchEvent(new Event("visibilitychange"));
        };
        hide();
        vi.advanceTimersByTime(10_000);
        show();
        http.expectNone(URL);
        hide();
        vi.advanceTimersByTime(61_000);
        show();
        http.expectOne(URL).flush({ unreadCount: 2 });
        Reflect.deleteProperty(document, "visibilityState");
    });
});

describe("ShellComponent: hogar activo", () => {
    const USER = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa1b2", name: "Ana", email: "a@b.c", role: "MEMBER" };

    async function setupHousehold(groups: ReturnType<typeof group>[]) {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                provideRouter([
                    { path: "", component: ShellComponent, children: [{ path: "**", component: PageComponent }] },
                ]),
                {
                    provide: AuthService,
                    useValue: { user: signal(USER), role: signal("MEMBER"), accessToken: () => null },
                },
                { provide: HOUSEHOLD_STORAGE, useValue: null },
            ],
        });
        const http = TestBed.inject(HttpTestingController);
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/");
        harness.fixture.detectChanges();
        http.expectOne(URL).flush({ unreadCount: 0 });
        const request = http.expectOne((r) => r.url === "/api/v1/grupohogares");
        request.flush(groupPage(groups));
        await harness.fixture.whenStable();
        harness.fixture.detectChanges();
        return { root: harness.fixture.nativeElement as HTMLElement, request };
    }

    it("pide los grupos del usuario al montar (100 por nombre) y proyecta el selector en el hueco", async () => {
        const { root, request } = await setupHousehold([group({ name: "Familia Gómez" })]);
        expect(request.request.params.get("limit")).toBe("100");
        expect(request.request.params.get("sortBy")).toBe("name");
        const slot = query(root, "[data-testid='household-slot']");
        expect(slot.querySelector("zx-household-switcher select")).not.toBeNull();
        expect(slot.textContent).toContain("Familia Gómez");
    });

    it("sin grupos el hueco queda vacío", async () => {
        const { root } = await setupHousehold([]);
        const slot = query(root, "[data-testid='household-slot']");
        expect(slot.querySelector("select")).toBeNull();
        expect(slot.textContent.trim()).toBe("");
    });

    it("la cabecera móvil conserva pointer-events-none y el selector reactiva el puntero", async () => {
        const { root } = await setupHousehold([group()]);
        expect(query(root, "zx-app-header header").classList.contains("pointer-events-none")).toBe(true);
        const select = query(root, "[data-testid='household-slot'] select");
        expect(select.closest(".pointer-events-auto")).not.toBeNull();
    });
});

describe("ShellComponent: canal en vivo, avisos y sondeo", () => {
    class FakeSocket {
        static all: FakeSocket[] = [];
        onmessage: ((event: MessageEvent) => void) | null = null;
        onclose: ((event: CloseEvent) => void) | null = null;
        closedWith: number | null = null;

        constructor(
            readonly url: string,
            readonly protocols: string[],
        ) {
            FakeSocket.all.push(this);
        }

        close(code?: number): void {
            this.closedWith = code ?? 1005;
        }
    }

    async function setupLive(token: string | null) {
        FakeSocket.all = [];
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(),
                provideHttpClientTesting(),
                provideRouter([
                    { path: "", component: ShellComponent, children: [{ path: "**", component: PageComponent }] },
                ]),
                {
                    provide: AuthService,
                    useValue: {
                        user: signal({ id: "u1", name: "Ana", email: "a@b.c", role: "MEMBER" }),
                        role: signal("MEMBER"),
                        accessToken: () => token,
                    },
                },
                { provide: HOUSEHOLD_STORAGE, useValue: null },
                { provide: WEBSOCKET_FACTORY, useValue: (url: string, p: string[]) => new FakeSocket(url, p) },
            ],
        });
        const spies = {
            realtimeStart: vi.spyOn(TestBed.inject(RealtimeClient), "start"),
            realtimeStop: vi.spyOn(TestBed.inject(RealtimeClient), "stop"),
            noticesStart: vi.spyOn(TestBed.inject(LiveNotices), "start"),
            noticesStop: vi.spyOn(TestBed.inject(LiveNotices), "stop"),
            watcherStart: vi.spyOn(TestBed.inject(NoticeWatcher), "start"),
            watcherStop: vi.spyOn(TestBed.inject(NoticeWatcher), "stop"),
            pollStart: vi.spyOn(TestBed.inject(UnreadCountService), "startPolling"),
            pollStop: vi.spyOn(TestBed.inject(UnreadCountService), "stopPolling"),
        };
        const http = TestBed.inject(HttpTestingController);
        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl("/");
        harness.fixture.detectChanges();
        http.expectOne(URL).flush({ unreadCount: 0 });
        return { harness, http, spies };
    }

    it("al crearse arranca el canal, los avisos en vivo, el vigilante y el sondeo, y al destruirse los detiene", async () => {
        const { harness, spies } = await setupLive("tok");
        expect(spies.realtimeStart).toHaveBeenCalledTimes(1);
        expect(spies.noticesStart).toHaveBeenCalledTimes(1);
        expect(spies.watcherStart).toHaveBeenCalledTimes(1);
        expect(spies.pollStart).toHaveBeenCalledTimes(1);
        expect(spies.realtimeStop).not.toHaveBeenCalled();
        harness.fixture.destroy();
        expect(spies.realtimeStop).toHaveBeenCalledTimes(1);
        expect(spies.noticesStop).toHaveBeenCalledTimes(1);
        expect(spies.watcherStop).toHaveBeenCalledTimes(1);
        expect(spies.pollStop).toHaveBeenCalledTimes(1);
    });

    it("abre una sola conexión con el token de la sesión y la cierra con 1000 al destruirse sin dejar el canal activo", async () => {
        const { harness } = await setupLive("tok-sesion");
        expect(FakeSocket.all).toHaveLength(1);
        expect(FakeSocket.all[0]?.protocols).toEqual(["bearer", "tok-sesion"]);
        harness.fixture.destroy();
        expect(FakeSocket.all[0]?.closedWith).toBe(1000);
        expect(TestBed.inject(RealtimeClient).status()).toBe("idle");
    });

    it("sin token de acceso no abre ninguna conexión y el canal queda en reposo", async () => {
        await setupLive(null);
        expect(FakeSocket.all).toHaveLength(0);
        expect(TestBed.inject(RealtimeClient).status()).toBe("idle");
    });
});
