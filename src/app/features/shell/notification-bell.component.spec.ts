import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService, type GlobalRole } from "@app/core/auth";
import { NotificationMutations, UnreadCountService, type UnreadStatus } from "@app/core/notifications";
import { NotificationBellComponent } from "./notification-bell.component";
import { query } from "@app/testing/dom";

@Component({ imports: [NotificationBellComponent], template: `<zx-notification-bell />` })
class HostComponent {}

class FakeUnread {
    readonly count = signal<number | null>(null);
    readonly status = signal<UnreadStatus>("idle");
    readonly error = signal<unknown>(null);
    readonly refresh = vi.fn(() => Promise.resolve());
}

class FakeMutations {
    readonly markingAll = signal(false);
    readonly markAll = vi.fn(() => Promise.resolve("ok"));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup(role: GlobalRole = "MEMBER") {
    const unread = new FakeUnread();
    const mutations = new FakeMutations();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([{ path: "notificaciones", component: HostComponent }]),
            { provide: UnreadCountService, useValue: unread },
            { provide: NotificationMutations, useValue: mutations },
            { provide: AuthService, useValue: { role: signal(role) } },
        ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const app = TestBed.inject(ApplicationRef);
    const flush = async () => {
        app.tick();
        await wait(0);
        app.tick();
    };
    await flush();
    const root = fixture.nativeElement as HTMLElement;
    const bell = query(root, "button");
    return { fixture, unread, mutations, flush, root, bell };
}

const badge = (bell: HTMLElement) => bell.querySelector(".bg-error");
const panel = () => document.querySelector<HTMLElement>("[data-popover-panel]");

describe("NotificationBellComponent", () => {
    afterEach(() => {
        document.querySelectorAll(".cdk-overlay-container").forEach((node) => {
            node.replaceChildren();
        });
    });

    it("sin contador, con 0 y mientras carga no hay insignia y el nombre es «Notificaciones»", async () => {
        const { unread, flush, bell } = await setup();
        for (const count of [null, 0]) {
            unread.count.set(count);
            await flush();
            expect(badge(bell)).toBeNull();
            expect(bell.getAttribute("aria-label")).toBe("Notificaciones");
        }
        unread.status.set("loading");
        await flush();
        expect(badge(bell)).toBeNull();
    });

    it("con 3 muestra la insignia (aria-hidden) y el nombre accesible lo dice", async () => {
        const { unread, flush, bell } = await setup();
        unread.count.set(3);
        await flush();
        const circle = badge(bell);
        expect(circle?.textContent.trim()).toBe("3");
        expect(circle?.getAttribute("aria-hidden")).toBe("true");
        expect(circle?.classList.contains("text-on-error")).toBe(true);
        expect(bell.getAttribute("aria-label")).toBe("Notificaciones, 3 sin leer");
    });

    it.each([
        [99, "99"],
        [100, "99+"],
        [150, "99+"],
    ])("con %i la insignia dice %s", async (count, text) => {
        const { unread, flush, bell } = await setup();
        unread.count.set(count);
        await flush();
        expect(badge(bell)?.textContent.trim()).toBe(text);
    });

    it("un refresco fallido tras un conteo conocido quita la insignia y el sufijo; al recuperarse vuelven", async () => {
        const { unread, flush, bell } = await setup();
        unread.count.set(3);
        await flush();
        expect(badge(bell)?.textContent.trim()).toBe("3");
        unread.status.set("error");
        unread.error.set(new ApiError(0, "network_error", "x"));
        await flush();
        expect(badge(bell)).toBeNull();
        expect(bell.getAttribute("aria-label")).toBe("Notificaciones");
        unread.status.set("idle");
        await flush();
        expect(badge(bell)?.textContent.trim()).toBe("3");
        expect(bell.getAttribute("aria-label")).toBe("Notificaciones, 3 sin leer");
    });

    it("el botón mide 44×44, abre un diálogo no modal y abrir vuelve a pedir el contador", async () => {
        const { unread, flush, bell } = await setup();
        expect(bell.classList.contains("h-11")).toBe(true);
        expect(bell.classList.contains("w-11")).toBe(true);
        expect(bell.getAttribute("aria-haspopup")).toBe("dialog");
        expect(bell.getAttribute("aria-expanded")).toBe("false");
        bell.click();
        await flush();
        expect(unread.refresh).toHaveBeenCalledTimes(1);
        expect(bell.getAttribute("aria-expanded")).toBe("true");
        expect(panel()?.textContent).toContain("Notificaciones");
    });

    it.each([
        [0, "No tienes avisos sin leer."],
        [1, "Tienes 1 aviso sin leer."],
        [5, "Tienes 5 avisos sin leer."],
    ])("panel con %i: «%s»", async (count, text) => {
        const { unread, flush, bell } = await setup();
        unread.count.set(count);
        bell.click();
        await flush();
        expect(panel()?.textContent).toContain(text);
        expect(panel()?.querySelectorAll("a")).toHaveLength(1);
        expect(panel()?.querySelector("li")).toBeNull();
    });

    it("panel cargando: esqueleto con «Cargando…»", async () => {
        const { unread, flush, bell } = await setup();
        unread.status.set("loading");
        bell.click();
        await flush();
        expect(panel()?.querySelector("zx-skeleton[aria-busy='true']")).not.toBeNull();
        expect(panel()?.textContent).toContain("Cargando…");
    });

    it("panel con error: mensaje real y «Reintentar» que vuelve a pedir", async () => {
        const { unread, flush, bell } = await setup();
        unread.status.set("error");
        unread.error.set(new ApiError(0, "network_error", "x"));
        bell.click();
        await flush();
        expect(panel()?.textContent).toContain("No hay conexión con el servidor. Revisa tu red.");
        const retry = [...(panel()?.querySelectorAll("button") ?? [])].find(
            (b) => b.textContent.trim() === "Reintentar",
        );
        expect(retry).toBeDefined();
        unread.refresh.mockClear();
        retry?.click();
        expect(unread.refresh).toHaveBeenCalledTimes(1);
    });

    it("Escape cierra el panel y devuelve el foco a la campana", async () => {
        const { flush, bell } = await setup();
        bell.focus();
        bell.click();
        await flush();
        expect(document.activeElement).toBe(panel());
        panel()?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await flush();
        expect(document.activeElement).toBe(bell);
        expect(bell.getAttribute("aria-expanded")).toBe("false");
    });

    it("volver a activar la campana cierra el panel", async () => {
        const { flush, bell } = await setup();
        bell.click();
        await flush();
        bell.click();
        await flush();
        expect(bell.getAttribute("aria-expanded")).toBe("false");
    });

    it.each([
        [0, null],
        [5, "5"],
        [100, "99+"],
    ])("la insignia con %i avisos muestra %s", async (count, text) => {
        const { unread, flush, bell } = await setup();
        unread.count.set(count);
        await flush();
        expect(badge(bell)?.textContent.trim() ?? null).toBe(text);
    });

    it("el popover trae el enlace «Ver todas las notificaciones» a la bandeja", async () => {
        const { unread, flush, bell } = await setup();
        unread.count.set(2);
        bell.click();
        await flush();
        const link = panel()?.querySelector<HTMLAnchorElement>("[data-testid='bell-view-all']");
        expect(link?.textContent.trim()).toBe("Ver todas las notificaciones");
        expect(link?.getAttribute("href")).toBe("/notificaciones");
        link?.click();
        await flush();
        expect(bell.getAttribute("aria-expanded")).toBe("false");
    });

    it("«Marcar todas como leídas» aparece solo con avisos sin leer y con rol de escritura", async () => {
        const member = await setup("MEMBER");
        member.unread.count.set(0);
        member.bell.click();
        await member.flush();
        expect(panel()?.querySelector("[data-testid='bell-mark-all']")).toBeNull();
        member.unread.count.set(3);
        await member.flush();
        expect(panel()?.querySelector("[data-testid='bell-mark-all']")?.textContent.trim()).toBe(
            "Marcar todas como leídas",
        );
    });

    it("un lector global ve el contador y el enlace pero no «Marcar todas»", async () => {
        const reader = await setup("READER");
        reader.unread.count.set(4);
        reader.bell.click();
        await reader.flush();
        expect(panel()?.querySelector("[data-testid='bell-view-all']")).not.toBeNull();
        expect(panel()?.querySelector("[data-testid='bell-mark-all']")).toBeNull();
        expect(panel()?.textContent).toContain("Tienes 4 avisos sin leer.");
    });

    it("pulsar «Marcar todas como leídas» lo ejecuta una vez y cierra el popover", async () => {
        const { unread, mutations, flush, bell } = await setup();
        unread.count.set(3);
        bell.click();
        await flush();
        panel()?.querySelector<HTMLButtonElement>("[data-testid='bell-mark-all']")?.click();
        await flush();
        expect(mutations.markAll).toHaveBeenCalledTimes(1);
        expect(bell.getAttribute("aria-expanded")).toBe("false");
    });

    it("con la bandeja abierta el popover no duplica ni el enlace ni la acción pero sigue accesible", async () => {
        const { unread, flush, bell } = await setup();
        unread.count.set(3);
        await TestBed.inject(Router).navigateByUrl("/notificaciones");
        bell.click();
        await flush();
        expect(panel()?.textContent).toContain("Tienes 3 avisos sin leer.");
        expect(panel()?.querySelector("[data-testid='bell-view-all']")).toBeNull();
        expect(panel()?.querySelector("[data-testid='bell-mark-all']")).toBeNull();
    });

    it("el mensaje de conteo se anuncia con aria-live y la insignia se anima al cambiar", async () => {
        const { unread, flush, bell } = await setup();
        unread.count.set(3);
        bell.click();
        await flush();
        expect(panel()?.querySelector("p[aria-live='polite']")?.textContent).toContain("Tienes 3 avisos sin leer.");
        expect(badge(bell)?.classList.contains("zx-value-flash")).toBe(false);
        unread.count.set(4);
        await flush();
        expect(badge(bell)?.textContent.trim()).toBe("4");
        expect(badge(bell)?.classList.contains("zx-value-flash")).toBe(true);
    });
});
