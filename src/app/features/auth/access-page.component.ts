import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    linkedSignal,
    viewChildren,
    type AnimationCallbackEvent,
    type ElementRef,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AlertComponent } from "@app/shared";
import { AUTH_TEXTS } from "./auth-texts";
import { LoginFormComponent } from "./login-form.component";
import { RegisterFormComponent } from "./register-form.component";

type AccessMode = "login" | "register";
type PaneDirection = "forward" | "backward";

const MODES: readonly AccessMode[] = ["login", "register"];

@Component({
    selector: "zx-access-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, LoginFormComponent, RegisterFormComponent],
    host: { class: "block" },
    template: `
        <div
            class="bg-background text-on-background font-body text-body-md flex min-h-screen flex-col justify-between p-gutter-md lg:p-gutter-xl"
        >
            <main class="py-gutter-lg flex flex-1 items-center justify-center">
                <div
                    class="bg-surface border-outline-variant p-gutter-lg lg:p-gutter-xl flex w-full max-w-md flex-col gap-gutter-lg rounded border"
                >
                    <header class="flex flex-col gap-gutter-sm">
                        <div class="flex items-center gap-gutter-sm">
                            <div class="bg-primary text-on-primary flex h-9 w-9 items-center justify-center rounded">
                                <span
                                    class="material-symbols-outlined text-title-lg"
                                    data-testid="brand-icon"
                                    aria-hidden="true"
                                    >account_balance_wallet</span
                                >
                            </div>
                            <h1 class="font-headline text-headline-md text-on-surface">Zephyrus</h1>
                        </div>
                        <p class="text-body-md text-on-surface-variant">{{ texts.tagline }}</p>
                    </header>

                    <div
                        class="bg-surface-container-low p-gutter-xs relative grid grid-cols-2 gap-gutter-xs rounded"
                        role="tablist"
                        aria-label="Modo de acceso"
                    >
                        <span
                            class="bg-surface border-outline-variant pointer-events-none absolute inset-y-gutter-xs left-gutter-xs w-[calc((100%-12px)/2)] rounded border transition-transform duration-base ease-standard"
                            data-testid="tab-indicator"
                            aria-hidden="true"
                            [style.translate]="mode() === 'register' ? 'calc(100% + 4px) 0' : '0 0'"
                        ></span>
                        @for (tab of tabs; track tab.mode) {
                            <button
                                #tabButton
                                type="button"
                                role="tab"
                                class="font-label text-label-lg relative z-10 min-h-11 rounded border border-transparent transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                [class]="
                                    mode() === tab.mode
                                        ? 'text-primary'
                                        : 'text-on-surface-variant hover:text-on-surface'
                                "
                                [id]="'tab-' + tab.mode"
                                [attr.aria-selected]="mode() === tab.mode ? 'true' : 'false'"
                                aria-controls="access-panel"
                                [attr.tabindex]="mode() === tab.mode ? 0 : -1"
                                (click)="select(tab.mode)"
                                (keydown)="onKeydown($event)"
                            >
                                {{ tab.label }}
                            </button>
                        }
                    </div>

                    @if (expired()) {
                        <zx-alert variant="warning">{{ texts.expired }}</zx-alert>
                    }

                    <div id="access-panel" role="tabpanel" class="grid" [attr.aria-labelledby]="'tab-' + mode()">
                        @if (mode() === "login") {
                            <div [class]="paneClass()" (animate.leave)="leave($event)">
                                <div class="min-h-0">
                                    <zx-login-form [returnTo]="returnTo()" />
                                </div>
                            </div>
                        } @else {
                            <div [class]="paneClass()" (animate.leave)="leave($event)">
                                <div class="min-h-0">
                                    <zx-register-form [returnTo]="returnTo()" />
                                </div>
                            </div>
                        }
                    </div>
                </div>
            </main>
        </div>
    `,
})
export class AccessPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly params = toSignal(this.route.queryParamMap, {
        initialValue: this.route.snapshot.queryParamMap,
    });
    private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>("tabButton");

    protected readonly texts = AUTH_TEXTS;
    protected readonly tabs: readonly { mode: AccessMode; label: string }[] = [
        { mode: "login", label: "Iniciar sesión" },
        { mode: "register", label: "Crear cuenta" },
    ];
    protected readonly mode = computed<AccessMode>(() =>
        this.params().get("modo") === "registro" ? "register" : "login",
    );
    protected readonly direction = linkedSignal<AccessMode, PaneDirection | null>({
        source: this.mode,
        computation: (mode, previous) => (previous ? (mode === "register" ? "forward" : "backward") : null),
    });
    protected readonly paneClass = computed(() => {
        const direction = this.direction();
        return direction ? `zx-pane zx-pane-in-${direction}` : "zx-pane";
    });
    protected readonly expired = computed(() => this.params().get("motivo") === "expirada");
    protected readonly returnTo = computed(() => this.params().get("retorno"));

    protected leave({ target, animationComplete }: AnimationCallbackEvent): void {
        const pane = target as HTMLElement;
        pane.inert = true;
        pane.setAttribute("aria-hidden", "true");
        pane.classList.add(`zx-pane-out-${this.direction() ?? "forward"}`);
        pane.addEventListener("animationend", animationComplete, { once: true });
    }

    protected select(mode: AccessMode): void {
        if (mode === this.mode()) {
            return;
        }
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { modo: mode === "register" ? "registro" : null },
            queryParamsHandling: "merge",
            replaceUrl: true,
        });
    }

    protected onKeydown(event: KeyboardEvent): void {
        const current = MODES.indexOf(this.mode());
        const next = {
            ArrowLeft: (current + MODES.length - 1) % MODES.length,
            ArrowRight: (current + 1) % MODES.length,
            Home: 0,
            End: MODES.length - 1,
        }[event.key];
        if (next === undefined) {
            return;
        }
        event.preventDefault();
        this.select(MODES[next]);
        this.tabButtons()[next]?.nativeElement.focus();
    }
}
