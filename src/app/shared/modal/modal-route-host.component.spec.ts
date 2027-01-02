import { DIALOG_DATA, Dialog } from "@angular/cdk/dialog";
import { BreakpointObserver } from "@angular/cdk/layout";
import { Location } from "@angular/common";
import { provideLocationMocks } from "@angular/common/testing";
import { ApplicationRef, Component, ErrorHandler, inject, signal, type Type } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter, Router, RouterOutlet } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { BROWSER_WINDOW } from "@app/core/install/browser-window";
import { clearChunkReloadMark } from "@app/core/install/chunk-reload";
import { of } from "rxjs";
import { ConfirmDialogService } from "../dialog/confirm-dialog.service";
import { ModalFrameComponent } from "./modal-frame.component";
import { ModalOutcome, type ModalEvent } from "./modal-outcome.service";
import { modalLeaveGuard } from "./modal-leave.guard";
import { ModalRouteHostComponent, type ModalRouteData } from "./modal-route-host.component";
import type { ModalData } from "./modal-session";

const DISCARD = {
    discardTitle: "¿Descartar?",
    discardMessage: "Hay cambios sin guardar.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir editando",
};

let origins = 0;

@Component({ selector: "zx-test-origin", template: `<button type="button" id="opener">Abrir</button>` })
class OriginComponent {
    constructor() {
        origins += 1;
    }
}

@Component({
    selector: "zx-test-form",
    imports: [ModalFrameComponent],
    template: `
        <zx-modal-frame [session]="session" title="Formulario de prueba" subtitle="Subtítulo de prueba">
            <div data-autofocus><input aria-label="Nombre" id="name" (input)="dirty = true" /></div>
            <div zxModalFooter>
                <button type="button" id="cancel" (click)="session.requestClose()">Cancelar</button>
                <button type="button" id="save" (click)="save()">Guardar</button>
            </div>
        </zx-modal-frame>
    `,
})
class TestFormComponent {
    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    dirty = false;

    hasUnsavedChanges(): boolean {
        return this.dirty;
    }

    protected save(): void {
        void this.session.complete({ type: "account-saved", id: "abc" });
    }
}

@Component({
    selector: "zx-test-root",
    imports: [RouterOutlet],
    template: `<router-outlet /><router-outlet name="modal" />`,
})
class RootComponent {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface SetupOptions {
    mobile?: boolean;
    confirm?: boolean;
    status?: string;
    load?: ModalRouteData["load"];
    view?: unknown;
}

function setup(options: SetupOptions = {}) {
    origins = 0;
    const handleError = vi.fn();
    const confirm = vi.fn().mockResolvedValue(options.confirm ?? true);
    const modal: ModalRouteData = {
        load: options.load ?? (() => Promise.resolve(TestFormComponent)),
        size: "xl",
        discard: DISCARD,
    };
    TestBed.configureTestingModule({
        providers: [
            provideRouter([
                { path: "", pathMatch: "full", component: OriginComponent },
                { path: "origen", component: OriginComponent },
                {
                    path: "formulario",
                    outlet: "modal",
                    component: ModalRouteHostComponent,
                    canDeactivate: [modalLeaveGuard],
                    data: { modal },
                },
            ]),
            provideLocationMocks(),
            { provide: AuthService, useValue: { status: signal(options.status ?? "authenticated") } },
            { provide: ConfirmDialogService, useValue: { confirm } },
            ...(options.view ? [{ provide: BROWSER_WINDOW, useValue: options.view }] : []),
            { provide: ErrorHandler, useValue: { handleError } },
            {
                provide: BreakpointObserver,
                useValue: {
                    isMatched: () => options.mobile ?? false,
                    observe: () => of({ matches: options.mobile ?? false, breakpoints: {} }),
                },
            },
        ],
    });
    const fixture = TestBed.createComponent(RootComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    const router = TestBed.inject(Router);
    router.initialNavigation();
    const app = TestBed.inject(ApplicationRef);
    const settle = async () => {
        for (let index = 0; index < 4; index += 1) {
            app.tick();
            await wait(0);
        }
    };
    return {
        fixture,
        router,
        confirm,
        handleError,
        settle,
        location: TestBed.inject(Location),
        outcome: TestBed.inject(ModalOutcome),
    };
}

const container = () => document.querySelector<HTMLElement>(".cdk-dialog-container");
const press = (key: string) => {
    container()?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
};

async function openModal(env: ReturnType<typeof setup>, fromOrigin = true) {
    await env.router.navigateByUrl(fromOrigin ? "/origen" : "/");
    await env.settle();
    const opener = document.querySelector<HTMLButtonElement>("#opener");
    opener?.focus();
    await env.router.navigate([{ outlets: { modal: ["formulario"] } }]);
    await env.settle();
    return { opener };
}

async function afterClose(env: ReturnType<typeof setup>, fixture: ComponentFixture<unknown>) {
    await wait(260);
    await env.settle();
    fixture.detectChanges();
}

afterEach(() => {
    document.body.replaceChildren();
});

describe("ModalRouteHostComponent", () => {
    it("abre el formulario como diálogo modal con título y subtítulo enlazados y velo", async () => {
        const env = setup();
        await openModal(env);
        const dialog = container();
        expect(dialog?.getAttribute("role")).toBe("dialog");
        expect(dialog?.getAttribute("aria-modal")).toBe("true");
        const title = document.querySelector("zx-modal-frame h2");
        expect(dialog?.getAttribute("aria-labelledby")).toBe(title?.id);
        expect(document.getElementById(dialog?.getAttribute("aria-describedby") ?? "")?.textContent.trim()).toBe(
            "Subtítulo de prueba",
        );
        expect(document.querySelector(".cdk-overlay-backdrop")?.classList.contains("zx-scrim")).toBe(true);
        expect(env.router.url).toBe("/origen(modal:formulario)");
    });

    it("el foco inicial va al primer campo y el origen no se vuelve a crear", async () => {
        const env = setup();
        await openModal(env);
        expect(document.activeElement?.id).toBe("name");
        expect(origins).toBe(1);
    });

    it("el foco queda atrapado en el diálogo: hay anclas de captura antes y después del contenido", async () => {
        const env = setup();
        await openModal(env);
        const anchors = document.querySelectorAll(".cdk-focus-trap-anchor");
        expect(anchors.length).toBe(2);
    });

    it("sin cambios, Escape cierra sobre el origen intacto y devuelve el foco al control que lo abrió", async () => {
        const env = setup();
        const { opener } = await openModal(env);
        press("Escape");
        await afterClose(env, env.fixture);
        expect(env.router.url).toBe("/origen");
        expect(container()).toBeNull();
        expect(origins).toBe(1);
        expect(document.activeElement).toBe(opener);
        expect(env.confirm).not.toHaveBeenCalled();
    });

    it.each([
        ["el velo", () => document.querySelector<HTMLElement>(".cdk-overlay-backdrop")?.click()],
        ["la «x»", () => document.querySelector<HTMLButtonElement>("zx-modal-frame header button")?.click()],
        ["«Cancelar»", () => document.querySelector<HTMLButtonElement>("#cancel")?.click()],
    ])("%s cierra el modal sobre el origen", async (_name, close) => {
        const env = setup();
        await openModal(env);
        close();
        await afterClose(env, env.fixture);
        expect(env.router.url).toBe("/origen");
        expect(container()).toBeNull();
    });

    it("con cambios pregunta con los textos de descarte y, si el usuario sigue editando, el modal permanece", async () => {
        const env = setup({ confirm: false });
        await openModal(env);
        const input = document.querySelector<HTMLInputElement>("#name");
        input?.dispatchEvent(new Event("input"));
        press("Escape");
        await afterClose(env, env.fixture);
        expect(env.confirm).toHaveBeenCalledExactlyOnceWith({
            title: "¿Descartar?",
            message: "Hay cambios sin guardar.",
            confirmLabel: "Descartar",
            cancelLabel: "Seguir editando",
            destructive: true,
        });
        expect(env.router.url).toBe("/origen(modal:formulario)");
        expect(container()).not.toBeNull();
    });

    it("la pregunta de descarte queda a la vista del formulario, también al salir con Atrás", async () => {
        const env = setup({ confirm: true });
        await openModal(env);
        document.querySelector<HTMLInputElement>("#name")?.dispatchEvent(new Event("input"));
        const data = TestBed.inject(Dialog).openDialogs[0].config.data as ModalData;
        expect(data.session.leaveDecision).toBeNull();
        env.location.back();
        await env.settle();
        await expect(data.session.leaveDecision).resolves.toBe(true);
    });

    it("con cambios y descarte confirmado cierra el modal", async () => {
        const env = setup({ confirm: true });
        await openModal(env);
        document.querySelector<HTMLInputElement>("#name")?.dispatchEvent(new Event("input"));
        document.querySelector<HTMLButtonElement>("#cancel")?.click();
        await afterClose(env, env.fixture);
        expect(env.confirm).toHaveBeenCalledOnce();
        expect(env.router.url).toBe("/origen");
    });

    it("Atrás con cambios también pasa por la confirmación y, si se rechaza, la URL del modal se conserva", async () => {
        const env = setup({ confirm: false });
        await openModal(env);
        document.querySelector<HTMLInputElement>("#name")?.dispatchEvent(new Event("input"));
        env.location.back();
        await afterClose(env, env.fixture);
        expect(env.confirm).toHaveBeenCalledOnce();
        expect(container()).not.toBeNull();
        expect(env.router.url).toBe("/origen(modal:formulario)");
    });

    it("Atrás sin cambios cierra el modal sin preguntar", async () => {
        const env = setup();
        await openModal(env);
        env.location.back();
        await afterClose(env, env.fixture);
        expect(env.confirm).not.toHaveBeenCalled();
        expect(env.router.url).toBe("/origen");
        expect(container()).toBeNull();
    });

    it("abierto desde el origen, cerrar retrocede una entrada del historial en lugar de apilar otra", async () => {
        const env = setup();
        await openModal(env);
        const back = vi.spyOn(env.location, "back");
        press("Escape");
        await afterClose(env, env.fixture);
        expect(back).toHaveBeenCalledOnce();
        expect(env.router.url).toBe("/origen");
    });

    it("abierto con enlace directo (sin origen previo) el fondo es Inicio y cerrar reemplaza la URL", async () => {
        const env = setup();
        await env.router.navigateByUrl("/(modal:formulario)");
        await env.settle();
        expect(container()).not.toBeNull();
        const back = vi.spyOn(env.location, "back");
        press("Escape");
        await afterClose(env, env.fixture);
        expect(back).not.toHaveBeenCalled();
        expect(env.router.url).toBe("/");
        expect(container()).toBeNull();
    });

    it("guardar emite el resultado hacia el origen una vez cerrado el modal", async () => {
        const env = setup();
        await openModal(env);
        const seen: { event: ModalEvent; url: string }[] = [];
        env.outcome.events.subscribe((event) => seen.push({ event, url: env.router.url }));
        document.querySelector<HTMLButtonElement>("#save")?.click();
        await afterClose(env, env.fixture);
        expect(seen).toEqual([{ event: { type: "account-saved", id: "abc" }, url: "/origen" }]);
        expect(env.outcome.last()).toEqual({ type: "account-saved", id: "abc" });
        expect(env.confirm).not.toHaveBeenCalled();
    });

    it("tras guardar con cambios sin pasar por Descartar: el cierre del guardado no pregunta", async () => {
        const env = setup();
        await openModal(env);
        document.querySelector<HTMLInputElement>("#name")?.dispatchEvent(new Event("input"));
        document.querySelector<HTMLButtonElement>("#save")?.click();
        await afterClose(env, env.fixture);
        expect(env.confirm).not.toHaveBeenCalled();
        expect(env.router.url).toBe("/origen");
    });

    it("la salida usa la animación de superficie y el velo sale con zx-scrim-out", async () => {
        const env = setup();
        await openModal(env);
        const frame = document.querySelector("zx-modal-frame");
        expect(frame?.classList.contains("zx-surface-in")).toBe(true);
        press("Escape");
        await env.settle();
        expect(frame?.classList.contains("zx-surface-out")).toBe(true);
        expect(document.querySelector(".cdk-overlay-backdrop")?.classList.contains("zx-scrim-out")).toBe(true);
        await afterClose(env, env.fixture);
    });

    it("bajo 640 px se presenta como hoja inferior que se adapta a su contenido", async () => {
        const env = setup({ mobile: true });
        await openModal(env);
        const frame = document.querySelector<HTMLElement>("zx-modal-frame");
        expect(frame?.classList.contains("zx-sheet-panel")).toBe(true);
        expect(frame?.classList.contains("zx-surface-in")).toBe(false);
        expect(frame?.classList.contains("rounded-t-lg")).toBe(true);
        expect(frame?.style.maxHeight).toContain("92dvh");
        expect(frame?.classList.contains("zx-sheet-fit")).toBe(true);
        const pane = document.querySelector<HTMLElement>(".cdk-global-overlay-wrapper");
        expect(pane?.style.alignItems).toBe("flex-end");
    });

    it("en escritorio se centra y no fija altura", async () => {
        const env = setup();
        await openModal(env);
        const frame = document.querySelector<HTMLElement>("zx-modal-frame");
        expect(frame?.style.height).toBe("");
        expect(frame?.style.maxHeight).toContain("100dvh");
        expect(document.querySelector<HTMLElement>(".cdk-global-overlay-wrapper")?.style.alignItems).toBe("center");
    });
});

describe("contenido del modal ausente tras un despliegue", () => {
    const missing = new TypeError("Failed to fetch dynamically imported module: https://x/chunk-A.js");

    function deploy(results: (Error | null)[], online = true) {
        const marks = new Map<string, string>();
        const reload = vi.fn();
        const view = {
            navigator: { onLine: online },
            location: { reload },
            sessionStorage: {
                getItem: (key: string) => marks.get(key) ?? null,
                setItem: (key: string, value: string) => marks.set(key, value),
                removeItem: (key: string) => marks.delete(key),
            },
        };
        const load = (): Promise<Type<unknown>> => {
            const error = results.shift();
            return error ? Promise.reject(error) : Promise.resolve(TestFormComponent);
        };
        const env = setup({ load, view });
        TestBed.runInInjectionContext(clearChunkReloadMark);
        const open = async () => {
            await env.router.navigate([{ outlets: { modal: ["formulario"] } }]);
            await env.settle();
        };
        const close = async () => {
            await env.router.navigate([{ outlets: { modal: null } }]);
            await env.settle();
        };
        return { ...env, reload, open, close };
    }

    it("falla dos veces, recarga una: navegar no borra la marca (R13)", async () => {
        const env = deploy([missing, missing]);
        await env.open();
        expect(env.reload).toHaveBeenCalledTimes(1);
        expect(env.handleError).not.toHaveBeenCalled();
        await env.close();
        await env.open();
        expect(env.reload).toHaveBeenCalledTimes(1);
        expect(env.handleError).toHaveBeenCalledExactlyOnceWith(missing);
        expect(container()).toBeNull();
    });

    it("un modal que carga borra la marca y un despliegue posterior vuelve a recargar (R13)", async () => {
        const env = deploy([missing, null, missing]);
        await env.open();
        await env.close();
        await env.open();
        expect(container()).not.toBeNull();
        await env.close();
        await env.open();
        expect(env.reload).toHaveBeenCalledTimes(2);
    });

    it.each([
        ["sin conexión", missing, false],
        ["con otro error", new Error("Cannot read properties of undefined"), true],
    ])("%s no recarga y el error llega al manejador (R14)", async (_case, error, online) => {
        const env = deploy([error], online);
        await env.open();
        expect(env.reload).not.toHaveBeenCalled();
        expect(env.handleError).toHaveBeenCalledExactlyOnceWith(error);
    });
});

describe("modalLeaveGuard", () => {
    const run = (status: string, dirty: boolean) => {
        const confirm = vi.fn().mockResolvedValue(false);
        TestBed.configureTestingModule({
            providers: [
                { provide: AuthService, useValue: { status: signal(status) } },
                { provide: ConfirmDialogService, useValue: { confirm } },
            ],
        });
        const host = { confirmLeave: (): unknown => (dirty ? confirm() : true) } as unknown as ModalRouteHostComponent;
        return {
            confirm,
            result: TestBed.runInInjectionContext(() =>
                modalLeaveGuard(host, undefined as never, undefined as never, undefined as never),
            ),
        };
    };

    it("sin sesión no pregunta aunque haya cambios", () => {
        const { result, confirm } = run("anonymous", true);
        expect(result).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });

    it("con sesión delega en la confirmación del anfitrión", async () => {
        const { result } = run("authenticated", true);
        await expect(result).resolves.toBe(false);
    });
});
