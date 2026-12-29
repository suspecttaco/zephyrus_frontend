import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    Injector,
    linkedSignal,
    signal,
    viewChildren,
    ViewEncapsulation,
    type AnimationCallbackEvent,
    type ElementRef,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { GoogleProviders } from "@app/core/auth/google-providers";
import { ServerWake } from "@app/core/connection";
import { AlertComponent, injectIsPhone, leavePane, TAB_LIST, tabClass } from "@app/shared";
import { AUTH_TEXTS } from "./auth-texts";
import { BalancePreviewComponent } from "./balance-preview.component";
import { FeatureCardsComponent } from "./feature-cards.component";
import { ACCESS_LEADS, googleNotice } from "./google-texts";
import { LandingSectionsComponent } from "./landing-sections.component";
import { LoginFormComponent } from "./login-form.component";
import { PublicHeaderComponent } from "./public-header.component";
import { RecoverFormComponent } from "./recover-form.component";
import { RegisterFormComponent } from "./register-form.component";
import { showCard } from "./scroll";

type AccessMode = "login" | "register" | "recover";
type PaneDirection = "forward" | "backward";

const MODES: readonly AccessMode[] = ["login", "register"];
const ORDER: Record<AccessMode, number> = { login: 0, register: 1, recover: 2 };
const QUERY: Record<AccessMode, string | null> = { login: null, register: "registro", recover: "recuperar" };

@Component({
    selector: "zx-access-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BalancePreviewComponent,
        FeatureCardsComponent,
        LandingSectionsComponent,
        LoginFormComponent,
        PublicHeaderComponent,
        RecoverFormComponent,
        RegisterFormComponent,
        RouterLink,
    ],
    encapsulation: ViewEncapsulation.None,
    // Medidas propias de esta vista perezosa: en la hoja global engordarían el arranque.
    styleUrls: ["./access-layout.css", "./access-fields.css", "./access-fields-phone.css"],
    host: { class: "zx-below-banner-pad block" },
    template: `
        <div
            class="bg-background text-on-background font-body text-body-md zx-below-banner-min-h flex min-h-screen flex-col"
            [class.zxa-phone]="phone()"
        >
            <zx-public-header />
            <main class="flex flex-1 flex-col">
                <section class="zxa-hero">
                    <div class="zxa-intro zx-content-in">
                        <span class="zxa-badge rounded-full bg-primary-container text-on-primary-container">
                            <span class="zxa-dot bg-primary" aria-hidden="true"></span>
                            <span class="zxa-dot zxa-dot-second bg-secondary" aria-hidden="true"></span>
                            <span class="font-label text-label-md">Dos partes en equilibrio · Finanzas del hogar</span>
                        </span>
                        <div class="zxa-headline">
                            <h1 class="font-headline text-headline-lg text-on-surface text-balance">
                                Cuentas claras, <span class="zxa-calm text-primary">hogar en calma.</span>
                            </h1>
                            <p class="zxa-lead text-body-lg text-on-surface-variant text-pretty">
                                Mantén tus cuentas personales en privado y organiza los gastos que compartes en casa.
                                Cada número explica quién pagó, cuánto toca y cómo quedar a mano sin enredos.
                            </p>
                        </div>
                        <zx-balance-preview />
                        <zx-feature-cards />
                    </div>

                    <div class="zxa-side">
                        <section
                            id="acceso-card"
                            tabindex="-1"
                            class="zxa-card bg-surface border-outline-variant rounded-lg border shadow-sm focus:outline-none"
                            [attr.aria-labelledby]="mode() + '-title'"
                        >
                            @if (mode() !== "recover") {
                                <div class="relative" [class]="tabList" role="tablist" aria-label="Acceso a Zaldeo">
                                    <span
                                        class="pointer-events-none absolute -bottom-px left-0 h-0.5 w-[calc((100%-4px)/2)] bg-primary transition-transform duration-base ease-standard"
                                        data-testid="tab-indicator"
                                        aria-hidden="true"
                                        [style.translate]="thumbOffset()"
                                    ></span>
                                    @for (tab of tabs; track tab.mode) {
                                        <button
                                            #tabButton
                                            type="button"
                                            role="tab"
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
                            }

                            <div class="sr-only" aria-live="polite" data-testid="access-announcement">
                                {{ announcement() }}
                            </div>
                            @if (invited()) {
                                <zx-alert class="zx-content-in" variant="info" icon="mail">{{
                                    invitationNotice
                                }}</zx-alert>
                            }
                            @if (notice(); as notice) {
                                <zx-alert class="zx-content-in" [variant]="notice.variant" [icon]="notice.icon">{{
                                    notice.text
                                }}</zx-alert>
                            }

                            <div
                                id="access-panel"
                                class="grid"
                                [attr.role]="mode() === 'recover' ? null : 'tabpanel'"
                                [attr.aria-labelledby]="mode() === 'recover' ? null : 'tab-' + mode()"
                            >
                                @if (mode() === "login") {
                                    <div [class]="paneClass()" (animate.leave)="leave($event)">
                                        <div class="flex min-h-0 flex-col gap-gutter-lg">
                                            <div class="flex flex-col gap-gutter-xs">
                                                <h2
                                                    id="login-title"
                                                    tabindex="-1"
                                                    class="font-headline text-headline-md text-on-surface focus:outline-none"
                                                >
                                                    Bienvenido a Zaldeo
                                                </h2>
                                                <p class="text-body-md text-on-surface-variant">
                                                    {{ google() ? leads.login : leads.loginEmail }}
                                                </p>
                                            </div>
                                            <zx-login-form
                                                [returnTo]="returnTo()"
                                                [initialEmail]="email()"
                                                (forgot)="recover($event)"
                                            />
                                        </div>
                                    </div>
                                } @else if (mode() === "register") {
                                    <div [class]="paneClass()" (animate.leave)="leave($event)">
                                        <div class="flex min-h-0 flex-col gap-gutter-lg">
                                            <div class="flex flex-col gap-gutter-xs">
                                                <h2
                                                    id="register-title"
                                                    class="font-headline text-headline-md text-on-surface"
                                                >
                                                    Crea tu cuenta en Zaldeo
                                                </h2>
                                                <p class="text-body-md text-on-surface-variant">
                                                    {{ google() ? leads.register : leads.registerEmail }}
                                                </p>
                                            </div>
                                            <zx-register-form [returnTo]="returnTo()" />
                                        </div>
                                    </div>
                                } @else {
                                    <div [class]="paneClass()" (animate.leave)="leave($event)">
                                        <div class="flex min-h-0 flex-col gap-gutter-lg">
                                            <div class="flex flex-col gap-gutter-xs">
                                                <h2
                                                    id="recover-title"
                                                    tabindex="-1"
                                                    class="font-headline text-headline-md text-on-surface focus:outline-none"
                                                >
                                                    Recupera tu contraseña
                                                </h2>
                                                <p class="text-body-md text-on-surface-variant">
                                                    Escribe el correo de tu cuenta y te enviamos un enlace.
                                                </p>
                                            </div>
                                            <zx-recover-form [initialEmail]="email()" (back)="backToLogin($event)" />
                                        </div>
                                    </div>
                                }
                            </div>
                        </section>
                        <p class="mt-gutter-sm flex justify-center">
                            <a
                                class="inline-flex min-h-11 items-center rounded px-gutter-sm font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                routerLink="/invitacion"
                                >{{ invitationLinkText }}</a
                            >
                        </p>
                    </div>
                </section>
            </main>
            <zx-landing-sections />
        </div>
    `,
})
export class AccessPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly injector = inject(Injector);
    private readonly params = toSignal(this.route.queryParamMap, {
        initialValue: this.route.snapshot.queryParamMap,
    });
    private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>("tabButton");

    private readonly providers = inject(GoogleProviders);
    protected readonly google = this.providers.available;
    protected readonly leads = ACCESS_LEADS;
    protected readonly phone = injectIsPhone();
    protected readonly email = signal("");
    protected readonly announcement = signal("");
    // En escritorio el hueco entre columnas suma al desplazamiento del indicador.
    protected readonly thumbOffset = computed(() => (this.mode() === "login" ? "0 0" : "calc(100% + 4px) 0"));
    protected readonly tabs: readonly { mode: AccessMode; label: string }[] = [
        { mode: "login", label: "Iniciar sesión" },
        { mode: "register", label: "Crear cuenta" },
    ];
    protected readonly mode = computed<AccessMode>(() => {
        const mode = this.params().get("modo");
        return mode === "registro" ? "register" : mode === "recuperar" ? "recover" : "login";
    });
    protected readonly direction = linkedSignal<AccessMode, PaneDirection | null>({
        source: this.mode,
        computation: (mode, previous) =>
            previous ? (ORDER[mode] > ORDER[previous.source] ? "forward" : "backward") : null,
    });
    protected readonly paneClass = computed(() => {
        const direction = this.direction();
        return direction ? `zx-pane zx-pane-in-${direction}` : "zx-pane";
    });
    // El aviso se conserva aunque se quite de la URL: recargar no debe repetirlo.
    private readonly arrived = linkedSignal<string | null, ReturnType<typeof googleNotice>>({
        source: () => this.params().get("aviso"),
        computation: (aviso, previous) => (aviso === null ? (previous?.value ?? null) : googleNotice(aviso)),
    });
    protected readonly notice = computed(() => {
        const external = this.arrived();
        if (external) {
            return external;
        }
        switch (this.params().get("motivo")) {
            case "expirada":
                return { variant: "warning" as const, icon: "warning", text: AUTH_TEXTS.expired };
            case "terminada":
                return { variant: "warning" as const, icon: "warning", text: AUTH_TEXTS.ended };
            case "restablecida":
                return { variant: "info" as const, icon: "check_circle", text: AUTH_TEXTS.passwordReset };
            default:
                return null;
        }
    });
    protected readonly returnTo = computed(() => this.params().get("retorno"));
    protected readonly invited = computed(() => this.returnTo() === "/invitacion");
    protected readonly invitationNotice = AUTH_TEXTS.invitationWaiting;
    protected readonly invitationLinkText = AUTH_TEXTS.haveInvitationCode;

    constructor() {
        // El servidor empieza a despertar mientras se escriben las credenciales; si falla no se avisa.
        // Con el servidor dormido la consulta fallaría: se hace cuando ya respondió.
        void inject(ServerWake)
            .ensureAwake()
            .then(() => this.providers.load());
        // En móvil el formulario queda bajo la propuesta: al llegar ya en «Crear cuenta» se desplaza hasta él.
        afterNextRender(() => {
            // La región ya está en la página al recibir el texto: así se lee. Los errores ya son «alert».
            const arrival = this.arrived();
            if (arrival && arrival.variant !== "error") {
                this.announcement.set(arrival.text);
            }
            if (arrival) {
                void this.router.navigate([], {
                    relativeTo: this.route,
                    queryParams: { aviso: null },
                    queryParamsHandling: "merge",
                    replaceUrl: true,
                });
            }
            if (this.phone() && this.mode() !== "login") {
                showCard();
            }
        });
    }

    protected readonly tabList = TAB_LIST;

    protected tabClass(mode: AccessMode): string {
        // Las dos mitades iguales permiten deslizar la línea en vez de pintarla en cada pestaña.
        return `${tabClass(this.mode() === mode, false)} flex-1! min-w-0`;
    }

    protected leave(event: AnimationCallbackEvent): void {
        leavePane(event, this.direction() ?? "forward");
    }

    protected select(mode: AccessMode): void {
        if (mode !== this.mode()) {
            void this.go(mode);
        }
    }

    protected recover(email: string): void {
        this.email.set(email);
        void this.go("recover").then(() => {
            this.focusTitle("recover-title");
        });
    }

    protected backToLogin(email: string): void {
        this.email.set(email);
        void this.go("login").then(() => {
            this.focusTitle("login-title");
        });
    }

    private go(mode: AccessMode): Promise<boolean> {
        if (mode === "recover") {
            this.arrived.set(null);
        }
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { modo: QUERY[mode], ...(mode === "recover" ? { motivo: null } : {}) },
            queryParamsHandling: "merge",
            replaceUrl: true,
        });
    }

    private focusTitle(id: string): void {
        afterNextRender(
            () => {
                document.getElementById(id)?.focus({ preventScroll: true });
            },
            { injector: this.injector },
        );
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
