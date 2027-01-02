import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { NotificationMutations, type AppNotification } from "@app/core/notifications";
import { CARD_ID, DEBT_ID, notification, SETTLEMENT_ID } from "@app/core/notifications/notifications-fixtures";
import { NOW, TIME_ZONE } from "@app/shared";
import { query } from "@app/testing/dom";
import { NotificationRowComponent } from "./notification-row.component";

@Component({
    imports: [NotificationRowComponent],
    template: `<zx-notification-row [notification]="item()" [groupName]="group()" [canMark]="canMark()" />`,
})
class HostComponent {
    readonly item = signal<AppNotification>(notification("SETTLEMENT_NOTIFIED"));
    readonly group = signal<string | null>(null);
    readonly canMark = signal(true);
}

@Component({ template: "" })
class StubComponent {}

async function setup(markRead: () => Promise<string> = () => Promise.resolve("ok")) {
    const mutations = { markRead: vi.fn(markRead) };
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "", component: HostComponent },
                { path: "liquidaciones/:id", component: StubComponent },
                { path: "deudas/:id", component: StubComponent },
                { path: "cuentas/:id", component: StubComponent },
                { path: "novedades", component: StubComponent },
            ]),
            { provide: NotificationMutations, useValue: mutations },
            { provide: NOW, useValue: () => new Date("2026-12-15T18:00:00Z") },
            { provide: TIME_ZONE, useValue: "America/Mexico_City" },
        ],
    });
    const harness = await RouterTestingHarness.create();
    const host = await harness.navigateByUrl("/", HostComponent);
    TestBed.tick();
    harness.fixture.detectChanges();
    const root = harness.fixture.nativeElement as HTMLElement;
    const update = (change: (host: HostComponent) => void) => {
        change(host);
        TestBed.tick();
        harness.fixture.detectChanges();
    };
    return { harness, host, root, mutations, update, router: TestBed.inject(Router) };
}

describe("NotificationRowComponent", () => {
    it("un aviso sin leer muestra icono, título, mensaje, hora y el texto accesible «Sin leer»", async () => {
        const { root } = await setup();
        expect(query(root, "h4").textContent).toContain("Liquidación pendiente de pago");
        expect(query(root, "[data-testid='message']").textContent.trim()).toBe(
            "Tienes una liquidación por $300.00 pendiente de pago.",
        );
        expect(query(root, "[data-testid='stamp']").textContent).toBe("Hoy 14:20");
        expect(query(root, "h4 .sr-only").textContent).toBe("Sin leer");
        expect(query(root, "[data-testid='unread-dot']").classList.contains("opacity-0")).toBe(false);
        expect(query(root, "[data-testid='notification']").getAttribute("data-read")).toBe("false");
        expect(root.querySelector("[data-testid='read-mark']")).toBeNull();
        expect(query(root, ".material-symbols-outlined").textContent).toBe("payments");
    });

    it("el botón «Marcar como leída» mide 44 px de alto y llama a markRead con el id", async () => {
        const { root, mutations } = await setup();
        const button = query(root, "[data-testid='mark-read']");
        expect(button.textContent.trim()).toBe("Marcar como leída");
        expect(button.className).toContain("min-h-11");
        button.click();
        expect(mutations.markRead).toHaveBeenCalledWith(notification("SETTLEMENT_NOTIFIED").id);
    });

    it("un aviso leído muestra «Leída», atenúa el punto y no ofrece marcar ni anuncia «Sin leer»", async () => {
        const { root, update } = await setup();
        update((host) => {
            host.item.set(notification("SETTLEMENT_NOTIFIED", { read: true, readAt: "2026-12-15T19:00:00.000Z" }));
        });
        expect(query(root, "[data-testid='read-mark']").textContent).toContain("Leída");
        expect(query(root, "[data-testid='unread-dot']").classList.contains("opacity-0")).toBe(true);
        expect(query(root, "[data-testid='unread-dot']").classList.contains("scale-0")).toBe(true);
        expect(root.querySelector("[data-testid='mark-read']")).toBeNull();
        expect(root.querySelector("h4 .sr-only")).toBeNull();
        expect(query(root, "[data-testid='read-mark']").classList.contains("zx-surface-in")).toBe(true);
    });

    it("el título es un enlace con nombre accesible «Abrir: {título}» hacia la liquidación", async () => {
        const { root } = await setup();
        const link = query(root, "[data-testid='notification-link']");
        expect(link.getAttribute("href")).toBe(`/liquidaciones/${SETTLEMENT_ID}`);
        expect(link.getAttribute("aria-label")).toBe("Abrir: Liquidación pendiente de pago");
    });

    it.each([
        ["HOUSEHOLD_DEBT_CREATED", `/deudas/${DEBT_ID}`],
        ["CARD_CUTOFF_REMINDER", `/cuentas/${CARD_ID}?corte=2026-12-20`],
    ] as const)("%s enlaza a %s", async (type, href) => {
        const { root, update } = await setup();
        update((host) => {
            host.item.set(notification(type));
        });
        expect(query(root, "[data-testid='notification-link']").getAttribute("href")).toBe(href);
    });

    it("el enlace del título cubre toda la fila y «Marcar como leída» queda encima", async () => {
        const env = await setup();
        const link = query(env.root, "[data-testid=notification-link]");
        expect(link.classList.contains("after:absolute")).toBe(true);
        expect(link.classList.contains("after:inset-0")).toBe(true);
        expect(query(env.root, "[data-testid=notification]").classList.contains("relative")).toBe(true);
        const button = query(env.root, "[data-testid=mark-read]");
        expect(button.classList.contains("relative")).toBe(true);
        expect(button.classList.contains("z-10")).toBe(true);
    });

    it("la novedad se titula «Novedades», enlaza al historial sin parámetros y al abrirla se marca (R20, R21)", async () => {
        const { root, update, mutations, router, harness } = await setup();
        update((host) => {
            host.item.set(notification("RELEASE_NOTE"));
        });
        const link = query(root, "[data-testid='notification-link']");
        expect(link.textContent.trim()).toBe("Novedades");
        expect(link.getAttribute("href")).toBe("/novedades");
        expect(query(root, "[data-testid=notification] .material-symbols-outlined").textContent.trim()).toBe(
            "campaign",
        );
        expect(query(root, "[data-testid=message]").textContent.trim()).toBe(
            "Hay novedades en la app. Toca para verlas.",
        );
        expect(root.textContent).not.toContain("$");
        link.click();
        await harness.fixture.whenStable();
        expect(router.url).toBe("/novedades");
        expect(mutations.markRead).toHaveBeenCalledWith(notification("RELEASE_NOTE").id, { silent: true });
    });

    it("sin el id esperado se muestra sin enlace", async () => {
        const { root, update } = await setup();
        update((host) => {
            host.item.set(notification("SETTLEMENT_CREATED", { settlementId: null }));
        });
        expect(root.querySelector("a")).toBeNull();
        expect(query(root, "h4").textContent).toContain("Nueva liquidación");
    });

    it("abrir el aviso navega y lo marca leído en segundo plano sin esperar la respuesta", async () => {
        const { root, mutations, router, harness } = await setup(() => new Promise(() => undefined));
        query(root, "[data-testid='notification-link']").click();
        await harness.fixture.whenStable();
        expect(router.url).toBe(`/liquidaciones/${SETTLEMENT_ID}`);
        expect(mutations.markRead).toHaveBeenCalledWith(notification("SETTLEMENT_NOTIFIED").id, { silent: true });
    });

    it("si la marca falla igual se navega y no se muestra error", async () => {
        const { root, mutations, router, harness } = await setup(() => Promise.resolve("failed"));
        query(root, "[data-testid='notification-link']").click();
        await harness.fixture.whenStable();
        expect(router.url).toBe(`/liquidaciones/${SETTLEMENT_ID}`);
        expect(mutations.markRead).toHaveBeenCalledTimes(1);
        expect(document.querySelector("[role='alert']")).toBeNull();
    });

    it("abrir un aviso ya leído no envía ninguna marca", async () => {
        const { root, mutations, update, router, harness } = await setup();
        update((host) => {
            host.item.set(notification("SETTLEMENT_NOTIFIED", { read: true }));
        });
        query(root, "[data-testid='notification-link']").click();
        await harness.fixture.whenStable();
        expect(router.url).toBe(`/liquidaciones/${SETTLEMENT_ID}`);
        expect(mutations.markRead).not.toHaveBeenCalled();
    });

    it("con rol de solo lectura no hay botón y abrir el aviso no intenta marcarlo", async () => {
        const { root, mutations, update, harness } = await setup();
        update((host) => {
            host.canMark.set(false);
        });
        expect(root.querySelector("[data-testid='mark-read']")).toBeNull();
        query(root, "[data-testid='notification-link']").click();
        await harness.fixture.whenStable();
        expect(mutations.markRead).not.toHaveBeenCalled();
    });

    it("muestra el nombre del hogar solo cuando se le da", async () => {
        const { root, update } = await setup();
        expect(root.querySelector("[data-testid='group']")).toBeNull();
        update((host) => {
            host.group.set("Casa Roma 24");
        });
        expect(query(root, "[data-testid='group']").textContent).toBe("Casa Roma 24");
    });

    it("un tipo desconocido cae en un título genérico sin romper", async () => {
        const { root, update } = await setup();
        update((host) => {
            host.item.set({ ...notification("SETTLEMENT_CREATED"), type: "OTRO" as never, settlementId: null });
        });
        expect(query(root, "h4").textContent).toContain("Notificaciones");
    });
});
