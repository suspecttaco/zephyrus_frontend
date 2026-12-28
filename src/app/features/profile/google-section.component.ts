import { afterNextRender, ChangeDetectionStrategy, Component, computed, inject, Injector } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { GoogleProviders } from "@app/core/auth/google-providers";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { injectIsPhone, modalLink, ToastService } from "@app/shared";
import { GOOGLE_SECTION_TEXTS, googleLinkNotice } from "./google-texts";
import { ProfileSectionComponent } from "./profile-section.component";

type LinkState = "linked" | "unlinked" | "passwordless";

const ACTION =
    "inline-flex min-h-11 w-full items-center justify-center whitespace-nowrap rounded-full px-gutter-md font-label text-label-lg " +
    "transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:w-auto md:text-label-md";
const PRIMARY = `${ACTION} bg-primary text-on-primary hover:opacity-95 focus-visible:ring-offset-2 focus-visible:ring-offset-surface`;
const OUTLINE = `${ACTION} border border-outline-variant bg-surface`;

@Component({
    selector: "zx-google-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ProfileSectionComponent, RouterLink],
    host: { class: "block empty:hidden" },
    template: `
        @if (visible()) {
            <zx-profile-section
                class="zx-content-in"
                data-testid="google-section"
                [title]="texts.title"
                [description]="phone() ? texts.phoneDescription : texts.description"
            >
                <div
                    class="flex flex-col gap-3 rounded-md border border-outline-variant bg-surface-container-low p-3.5 md:flex-row md:items-center md:justify-between md:gap-gutter-md md:rounded-lg md:p-gutter-md"
                    data-testid="google-row"
                >
                    <div class="flex min-w-0 items-center gap-3 md:gap-gutter-md">
                        <span
                            class="flex size-10 shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface"
                            aria-hidden="true"
                        >
                            <img class="size-5 object-contain" src="/google-g.png" alt="" width="20" height="20" />
                        </span>
                        @for (key of [state()]; track key) {
                            <div class="zx-content-in flex min-w-0 flex-col md:gap-0.5">
                                <div class="flex flex-wrap items-center gap-gutter-sm md:gap-gutter-xs">
                                    <h3 class="font-label text-title-md text-on-surface md:text-label-lg">
                                        {{ texts.provider }}
                                    </h3>
                                    <span
                                        class="inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-label-md md:text-label-sm"
                                        data-testid="google-badge"
                                        [class]="
                                            google()
                                                ? 'bg-primary-container text-on-primary-container'
                                                : 'bg-surface-container text-on-surface-variant'
                                        "
                                        >{{ google() ? texts.linked : texts.notLinked }}</span
                                    >
                                </div>
                                <p
                                    class="text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
                                    data-testid="google-detail"
                                >
                                    {{ detail() }}
                                </p>
                            </div>
                        }
                    </div>
                    <div class="flex flex-col gap-gutter-sm md:shrink-0 md:flex-row md:items-center md:gap-gutter-xs">
                        <!-- Un solo enlace para los tres estados: al cerrar la ventana el foco sigue en él. -->
                        <a
                            [class]="action().classes"
                            [routerLink]="action().link"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            >{{ action().label }}</a
                        >
                        @if (state() === "passwordless") {
                            <button
                                type="button"
                                disabled
                                class="zx-content-in cursor-not-allowed text-on-surface-variant opacity-50"
                                [class]="outline"
                                [attr.aria-describedby]="hintId"
                            >
                                {{ texts.unlink }}
                            </button>
                        }
                    </div>
                </div>
                @for (key of [state()]; track key) {
                    <p
                        [id]="hintId"
                        class="zx-content-in font-label text-label-md text-on-surface-variant text-pretty md:text-label-sm"
                    >
                        {{ texts.hints[key] }}
                    </p>
                }
                @if (google() && !available()) {
                    <p class="zx-content-in text-body-md text-on-surface-variant">{{ texts.unavailable }}</p>
                }
            </zx-profile-section>
        }
    `,
})
export class GoogleSectionComponent {
    private readonly store = inject(AuthMethodsStore);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly providers = inject(GoogleProviders);

    protected readonly texts = GOOGLE_SECTION_TEXTS;
    protected readonly outline = OUTLINE;
    protected readonly hintId = "google-section-hint";
    protected readonly phone = injectIsPhone();
    protected readonly available = this.providers.available;
    protected readonly google = computed(() => this.store.methods()?.google ?? null);
    protected readonly visible = computed(
        () => this.store.methods() !== null && (this.google() !== null || this.available()),
    );

    protected readonly state = computed<LinkState>(() => {
        if (!this.google()) {
            return "unlinked";
        }
        return this.store.methods()?.hasPassword === false ? "passwordless" : "linked";
    });
    protected readonly detail = computed(() => {
        const account = this.google();
        if (!account) {
            return this.texts.empty;
        }
        return this.state() === "passwordless" ? this.texts.withoutPassword(account.email) : account.email;
    });
    protected readonly action = computed(() => {
        const actions = {
            unlinked: { link: modalLink("vincular-google"), label: this.texts.link, classes: PRIMARY },
            linked: {
                link: modalLink("desvincular-google"),
                label: this.texts.unlink,
                classes: `${OUTLINE} text-error hover:bg-error-container/40`,
            },
            passwordless: { link: modalLink("contrasena"), label: ACCOUNT_TEXTS.createTitle, classes: PRIMARY },
        };
        return actions[this.state()];
    });

    constructor() {
        void this.providers.load();
        this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
            const code = params.get("google");
            if (code !== null) {
                this.announce(code);
            }
        });
    }

    private announce(code: string): void {
        this.toasts.show(googleLinkNotice(code));
        void this.store.refresh();
        // Tras pintar: al llegar, la navegación que creó la vista aún no ha terminado.
        afterNextRender(
            () => {
                void this.router.navigate([], {
                    relativeTo: this.route,
                    queryParams: { google: null },
                    queryParamsHandling: "merge",
                    replaceUrl: true,
                });
            },
            { injector: this.injector },
        );
    }
}
