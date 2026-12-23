import { ApplicationRef, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { ApiError } from "@app/core/api";
import { UnreadCountService, type UnreadStatus } from "@app/core/notifications";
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

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function setup() {
    const unread = new FakeUnread();
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "perfil", component: HostComponent },
                { path: "notificaciones", outlet: "modal", component: HostComponent },
            ]),
            { provide: UnreadCountService, useValue: unread },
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
    return { fixture, unread, flush, root, bell };
}

const badge = (bell: HTMLElement) => bell.querySelector(".bg-error");

describe("NotificationBellComponent", () => {
    afterEach(() => {
        document.body.replaceChildren();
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

    it("el botón mide 44×44 y anuncia que abre un diálogo", async () => {
        const { bell } = await setup();
        expect(bell.classList.contains("h-11")).toBe(true);
        expect(bell.classList.contains("w-11")).toBe(true);
        expect(bell.getAttribute("aria-haspopup")).toBe("dialog");
    });

    it("un clic abre el modal sobre la vista actual con su query y vuelve a pedir el contador", async () => {
        const { unread, flush, bell } = await setup();
        const router = TestBed.inject(Router);
        await router.navigateByUrl("/perfil?x=1");
        await flush();
        bell.click();
        await flush();
        expect(router.url).toBe("/perfil(modal:notificaciones)?x=1");
        expect(unread.refresh).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[data-popover-panel]")).toBeNull();
    });

    it("la insignia se anima al cambiar", async () => {
        const { unread, flush, bell } = await setup();
        unread.count.set(3);
        await flush();
        expect(badge(bell)?.classList.contains("zx-value-flash")).toBe(false);
        unread.count.set(4);
        await flush();
        expect(badge(bell)?.classList.contains("zx-value-flash")).toBe(true);
    });
});
