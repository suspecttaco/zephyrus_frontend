import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitsService } from "@app/core/limits/limits.service";
import { query, spacedText } from "@app/testing/dom";
import { modalLink } from "../modal/modal-link";
import { CreateLinkComponent } from "./create-link.component";
import { LimitNoticeComponent } from "./limit-notice.component";

const HOME = "b0000000-0000-4000-8000-000000000001";
const OTHER = "b0000000-0000-4000-8000-000000000002";

@Component({
    imports: [CreateLinkComponent, LimitNoticeComponent],
    template: `
        <zx-limit-notice [usage]="limit" />
        <zx-create-link [link]="link" linkClass="cta" [blockedBy]="limit.blockedBy()" testId="create"
            >Nueva</zx-create-link
        >
    `,
})
class HostComponent {
    readonly group = signal<string | null>(HOME);
    readonly allowed = signal(true);
    readonly link = modalLink("lista", "nueva");
    readonly limit = limitUsage({
        resources: ["shopping_lists"],
        groupId: () => this.group(),
        enabled: () => this.allowed(),
        writes: true,
    });
}

type Reply = Promise<unknown>;

function setup(used: number | (() => Reply), writes: object | null = null) {
    const household = vi.fn<(id: string) => Reply>((id) =>
        typeof used === "function"
            ? used()
            : Promise.resolve({
                  resources: [{ resource: "shopping_lists", used: id === OTHER ? 0 : used, limit: 100 }],
              }),
    );
    const mine = vi.fn(() => Promise.resolve({ writes, resources: [] }));
    const changes = signal(0);
    TestBed.overrideProvider(LimitsService, {
        useValue: { version: changes.asReadonly(), household, mine },
    });
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HostComponent);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
        for (let i = 0; i < 5; i++) {
            fixture.detectChanges();
            await Promise.resolve();
        }
        fixture.detectChanges();
    };
    const notice = () => el.querySelector("[data-testid='limit-notice']");
    const create = () => query(el, "[data-testid='create']");
    return { fixture, host: fixture.componentInstance, el, settle, notice, create, household, mine, changes };
}

describe("aviso de tope", () => {
    it("por debajo del 80 % no pinta aviso ni bloquea", async () => {
        const env = setup(79);
        await env.settle();
        expect(env.notice()).toBeNull();
        expect(env.create().tagName).toBe("A");
    });

    it("al 80 % avisa con role status sin bloquear", async () => {
        const env = setup(80);
        await env.settle();
        expect(spacedText(query(env.el, "[data-testid='limit-notice']"))).toContain(
            "80 de 100 listas abiertas. Quedan 20.",
        );
        expect(env.notice()?.getAttribute("role")).toBe("status");
        expect(env.notice()?.closest(".zx-pane")?.classList.contains("zx-pane-in-forward")).toBe(true);
        expect(env.create().tagName).toBe("A");
    });

    it("al 100 % avisa como alerta y el enlace pasa a botón inactivo que señala el motivo", async () => {
        const env = setup(100);
        await env.settle();
        expect(env.notice()?.getAttribute("role")).toBe("alert");
        const button = env.create();
        expect(button.tagName).toBe("BUTTON");
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect(button.hasAttribute("disabled")).toBe(false);
        expect(button.classList.contains("zx-limit-blocked")).toBe(true);
        expect(spacedText(query(env.el, `#${button.getAttribute("aria-describedby") ?? "-"}`))).toContain(
            "El hogar llegó al máximo de 100 listas abiertas.",
        );
    });

    it("mientras carga y si la consulta falla no hay aviso ni bloqueo", async () => {
        const loading = setup(() => new Promise(() => undefined));
        await loading.settle();
        expect(loading.notice()).toBeNull();
        expect(loading.create().tagName).toBe("A");
        TestBed.resetTestingModule();
        const failing = setup(() => Promise.reject(new Error("x")));
        await failing.settle();
        expect(failing.notice()).toBeNull();
        expect(failing.create().tagName).toBe("A");
    });

    it("al cambiar de hogar recalcula sin mostrar las cifras del anterior", async () => {
        const env = setup(100);
        await env.settle();
        env.host.group.set(OTHER);
        await env.settle();
        expect(env.household).toHaveBeenLastCalledWith(OTHER);
        expect(env.create().tagName).toBe("A");
    });

    it("vuelve a consultar con cada escritura", async () => {
        const env = setup(10);
        await env.settle();
        env.changes.set(1);
        await env.settle();
        expect(env.household).toHaveBeenCalledTimes(2);
    });

    it("quien no puede crear no consulta ni ve avisos", async () => {
        const env = setup(100);
        env.host.allowed.set(false);
        await env.settle();
        expect(env.household).not.toHaveBeenCalled();
        expect(env.notice()).toBeNull();
    });

    it("el cupo se avisa aparte y no bloquea", async () => {
        const env = setup(0, { used: 500, limit: 500, resetInSeconds: 90 });
        await env.settle();
        expect(spacedText(query(env.el, "[data-testid='write-quota-notice']"))).toContain("Podrás guardar en 01:30.");
        expect(env.create().tagName).toBe("A");
    });
});
