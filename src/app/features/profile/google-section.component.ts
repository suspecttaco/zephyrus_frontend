import { afterNextRender, ChangeDetectionStrategy, Component, computed, inject, Injector } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { GoogleProviders } from "@app/core/auth/google-providers";
import { DatePipe, modalLink, ToastService } from "@app/shared";
import { GOOGLE_SECTION_TEXTS, googleLinkNotice } from "./google-texts";

@Component({
    selector: "zx-google-section",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, RouterLink],
    host: { class: "block empty:hidden" },
    template: `
        @if (visible()) {
            <div
                class="zx-content-in flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-md"
                data-testid="google-section"
            >
                @if (google(); as account) {
                    <div class="zx-content-in flex min-w-0 flex-col gap-gutter-xs">
                        <h3 class="font-label text-label-lg text-on-surface">{{ texts.linkedTitle }}</h3>
                        <p class="text-body-md text-on-surface [overflow-wrap:anywhere]">{{ account.email }}</p>
                        <p class="font-label text-label-md tabular-nums text-on-surface-variant">
                            {{ texts.linkedOn(account.linkedAt | zxDate: "medium") }}
                        </p>
                    </div>
                } @else {
                    <div class="zx-content-in flex min-w-0 flex-col gap-gutter-xs">
                        <h3 class="font-label text-label-lg text-on-surface">{{ texts.title }}</h3>
                        <p class="text-body-md text-on-surface-variant">{{ texts.description }}</p>
                    </div>
                }
                @if (google() && !available()) {
                    <p class="zx-content-in text-body-md text-on-surface-variant">{{ texts.unavailable }}</p>
                }
                <!-- Un solo enlace para los dos estados: al cerrar la ventana el foco sigue en él. -->
                <a
                    class="inline-flex min-h-11 w-full items-center justify-center gap-gutter-sm rounded-full border border-outline-variant bg-surface px-gutter-lg font-label text-label-lg text-primary transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto sm:gap-gutter-xs sm:self-start"
                    [routerLink]="google() ? unlinkLink : linkLink"
                    [relativeTo]="null"
                    queryParamsHandling="preserve"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">{{
                        google() ? "link_off" : "link"
                    }}</span>
                    <span>{{ google() ? texts.unlink : texts.link }}</span>
                </a>
            </div>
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
    protected readonly linkLink = modalLink("vincular-google");
    protected readonly unlinkLink = modalLink("desvincular-google");
    protected readonly available = this.providers.available;
    protected readonly google = computed(() => this.store.methods()?.google ?? null);
    protected readonly visible = computed(
        () => this.store.methods() !== null && (this.google() !== null || this.available()),
    );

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
