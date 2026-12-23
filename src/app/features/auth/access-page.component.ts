import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    linkedSignal,
    viewChildren,
    ViewEncapsulation,
    type AnimationCallbackEvent,
    type ElementRef,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AlertComponent, injectIsPhone, leavePane } from "@app/shared";
import { AUTH_TEXTS } from "./auth-texts";
import { FeatureCardsComponent } from "./feature-cards.component";
import { LandingSectionsComponent } from "./landing-sections.component";
import { LoginFormComponent } from "./login-form.component";
import { PublicHeaderComponent } from "./public-header.component";
import { RegisterFormComponent } from "./register-form.component";

type AccessMode = "login" | "register";
type PaneDirection = "forward" | "backward";

const MODES: readonly AccessMode[] = ["login", "register"];

@Component({
    selector: "zx-access-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        FeatureCardsComponent,
        LandingSectionsComponent,
        LoginFormComponent,
        PublicHeaderComponent,
        RegisterFormComponent,
    ],
    encapsulation: ViewEncapsulation.None,
    // Medidas propias de esta vista perezosa: en la hoja global engordarían el arranque.
    styleUrls: ["./access-layout.css", "./access-tabs.css", "./access-fields.css", "./access-fields-phone.css"],
    host: { class: "zx-below-banner-pad block" },
    template: `
        <div
            class="bg-background text-on-background font-body text-body-md zx-below-banner-min-h flex min-h-screen flex-col"
            [class.zxa-phone]="phone()"
            [class.zxa-register]="mode() === 'register'"
        >
            <zx-public-header [register]="mode() === 'register'" [phone]="phone()" />
            <main class="flex flex-1 flex-col">
                <section class="zxa-hero">
                    @if (mode() === "login") {
                        <div class="zxa-intro">
                            <span class="zxa-badge rounded-full bg-primary-container text-on-primary-container">
                                @if (!phone()) {
                                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true"
                                        >auto_awesome</span
                                    >
                                }
                                <span class="font-label text-label-md">Finanzas personales y del hogar</span>
                            </span>
                            <div class="flex flex-col gap-gutter-md">
                                <h1
                                    class="font-headline text-on-surface text-balance"
                                    [class]="phone() ? 'text-display-lg-mobile leading-tight' : 'text-headline-lg'"
                                >
                                    Claridad editorial para tu dinero y los gastos que comparten en casa.
                                </h1>
                                <p
                                    class="text-on-surface-variant max-w-2xl text-pretty"
                                    [class]="phone() ? 'text-body-md leading-relaxed' : 'text-body-lg'"
                                >
                                    Lleva tus cuentas privadas sin mezclarlas con nadie y organiza los gastos, balances
                                    y presupuestos de tu grupo familiar en un solo lugar.
                                </p>
                            </div>
                            @if (!phone()) {
                                <zx-feature-cards [phone]="false" />
                            }
                        </div>
                    }

                    <div class="zxa-side">
                        <section
                            id="acceso-card"
                            tabindex="-1"
                            class="zxa-card bg-surface border-outline-variant rounded-lg border shadow-sm focus:outline-none"
                            [attr.aria-labelledby]="mode() === 'login' ? 'login-title' : 'register-title'"
                        >
                            <div
                                class="zxa-tabs bg-surface-container border-outline-variant relative border"
                                role="tablist"
                                aria-label="Acceso a Zephyrus"
                            >
                                <span
                                    class="zxa-thumb pointer-events-none transition-transform duration-base ease-standard"
                                    [class]="phone() ? 'bg-surface shadow-sm' : 'bg-primary-container'"
                                    data-testid="tab-indicator"
                                    aria-hidden="true"
                                    [style.translate]="thumbOffset()"
                                ></span>
                                @for (tab of tabs; track tab.mode) {
                                    <button
                                        #tabButton
                                        type="button"
                                        role="tab"
                                        class="font-label text-label-lg relative z-10 px-gutter-sm transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        [class]="tabClass(tab.mode)"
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

                            @if (notice(); as message) {
                                <zx-alert variant="warning">{{ message }}</zx-alert>
                            }

                            <div
                                id="access-panel"
                                role="tabpanel"
                                class="grid"
                                [attr.aria-labelledby]="'tab-' + mode()"
                            >
                                @if (mode() === "login") {
                                    <div [class]="paneClass()" (animate.leave)="leave($event)">
                                        <div
                                            class="flex min-h-0 flex-col"
                                            [class]="phone() ? 'gap-5' : 'gap-gutter-lg'"
                                        >
                                            <div class="flex flex-col gap-gutter-xs">
                                                <h2
                                                    id="login-title"
                                                    class="font-headline text-headline-md text-on-surface"
                                                >
                                                    Bienvenido de vuelta
                                                </h2>
                                                <p class="text-body-md text-on-surface-variant">
                                                    Ingresa con tu correo y contraseña para continuar.
                                                </p>
                                            </div>
                                            <zx-login-form [returnTo]="returnTo()" />
                                        </div>
                                    </div>
                                } @else {
                                    <div [class]="paneClass()" (animate.leave)="leave($event)">
                                        <div
                                            class="flex min-h-0 flex-col"
                                            [class]="phone() ? 'gap-5' : 'gap-gutter-lg'"
                                        >
                                            <div class="flex flex-col gap-gutter-xs">
                                                <h1
                                                    id="register-title"
                                                    class="font-headline text-headline-md text-on-surface"
                                                >
                                                    Crear cuenta
                                                </h1>
                                                <p class="text-body-md text-on-surface-variant">
                                                    Empieza a organizar tus cuentas privadas y los gastos de tu hogar.
                                                </p>
                                            </div>
                                            <zx-register-form [returnTo]="returnTo()" />
                                        </div>
                                    </div>
                                }
                            </div>
                        </section>
                    </div>

                    @if (mode() === "login" && phone()) {
                        <zx-feature-cards [phone]="true" />
                    }
                </section>
            </main>
            @if (mode() === "login") {
                <zx-landing-sections [phone]="phone()" />
            }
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

    protected readonly phone = injectIsPhone();
    // En escritorio el hueco entre columnas suma al desplazamiento del indicador.
    protected readonly thumbOffset = computed(() =>
        this.mode() === "login" ? "0 0" : this.phone() ? "100% 0" : "calc(100% + 4px) 0",
    );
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
    protected readonly notice = computed(() => {
        const reason = this.params().get("motivo");
        return reason === "expirada" ? AUTH_TEXTS.expired : reason === "terminada" ? AUTH_TEXTS.ended : null;
    });
    protected readonly returnTo = computed(() => this.params().get("retorno"));

    protected tabClass(mode: AccessMode): string {
        const height = this.phone() ? "min-h-11" : "min-h-9";
        if (this.mode() !== mode) {
            return `${height} ${this.phone() ? "font-medium " : ""}text-on-surface-variant hover:text-on-surface`;
        }
        return `${height} ${this.phone() ? "text-on-surface" : "text-on-primary-container"}`;
    }

    protected leave(event: AnimationCallbackEvent): void {
        leavePane(event, this.direction() ?? "forward");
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
