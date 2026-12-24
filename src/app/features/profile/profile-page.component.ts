import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { EmailStatusComponent } from "@app/shared/account/email-status.component";
import { LegalLinksComponent } from "@app/shared/legal-links/legal-links.component";
import { AvatarComponent, DatePipe, modalLink, ToastService } from "@app/shared";
import { PreferencesSectionComponent } from "./preferences-section.component";
import { ProfileFormComponent } from "./profile-form.component";
import { ProfileSectionComponent } from "./profile-section.component";
import { PROFILE_TEXTS } from "./profile-texts";

@Component({
    selector: "zx-profile-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        DatePipe,
        EmailStatusComponent,
        LegalLinksComponent,
        PreferencesSectionComponent,
        ProfileFormComponent,
        ProfileSectionComponent,
        RouterLink,
    ],
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[53rem] flex-col gap-5 sm:gap-gutter-lg">
            <h1 class="font-headline text-headline-lg text-balance text-on-surface max-sm:sr-only">
                {{ texts.title }}
            </h1>

            <section
                class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-gutter-md rounded-lg border border-outline-variant bg-surface p-5 max-sm:shadow-sm sm:gap-x-gutter-lg sm:gap-y-gutter-sm sm:p-gutter-lg"
                [attr.aria-label]="texts.identityLabel"
            >
                <zx-avatar
                    class="self-center font-headline! max-sm:bg-primary-container max-sm:font-bold max-sm:text-on-primary-container sm:row-span-2"
                    size="profile"
                    [name]="user()?.name"
                />
                <div
                    class="flex min-w-0 flex-wrap content-center items-center gap-x-gutter-sm gap-y-0.5 sm:gap-y-gutter-xs"
                >
                    <h2
                        id="profile-name"
                        class="order-1 min-w-0 font-headline text-title-lg text-on-surface [overflow-wrap:anywhere] sm:w-full sm:font-title sm:text-title-md"
                    >
                        {{ user()?.name }}
                    </h2>
                    <p
                        class="order-3 w-full text-body-md text-on-surface-variant max-sm:truncate sm:order-2 sm:break-all"
                        data-testid="profile-email"
                    >
                        {{ user()?.email }}
                    </p>
                    <span
                        class="order-2 inline-flex items-center rounded-full bg-primary-container px-2.5 py-0.5 font-label text-label-md text-on-primary-container sm:order-3 sm:mt-gutter-xs sm:border sm:border-outline-variant sm:bg-surface-container sm:px-gutter-sm sm:text-label-sm sm:text-on-surface-variant"
                        data-testid="profile-role"
                        >{{ roleLabel() }}</span
                    >
                    <p
                        class="order-4 w-full font-label text-label-md tabular-nums text-on-surface-variant sm:mt-gutter-xs sm:w-auto"
                    >
                        {{ texts.createdOn(user()?.createdAt | zxDate: "medium") }}
                    </p>
                </div>

                <div
                    class="col-span-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-gutter-sm max-sm:rounded-lg max-sm:border max-sm:border-outline-variant max-sm:bg-surface-container-low max-sm:p-3.5 sm:col-span-1 sm:col-start-2 sm:grid-cols-[minmax(0,max-content)_minmax(0,1fr)] sm:gap-y-gutter-xs sm:pt-gutter-xs"
                    data-testid="profile-identifier"
                >
                    <span
                        id="profile-identifier-label"
                        class="font-label text-label-md text-on-surface-variant sm:col-span-2"
                        >{{ texts.identifier }}</span
                    >
                    <code
                        class="min-w-0 select-all break-all font-mono text-label-md text-on-surface tabular-nums max-sm:col-span-2 max-sm:row-start-2 sm:rounded-md sm:border sm:border-outline-variant sm:bg-surface-container-low sm:px-gutter-sm sm:py-1.5 sm:text-body-md"
                        aria-labelledby="profile-identifier-label"
                        >{{ user()?.id }}</code
                    >
                    <button
                        type="button"
                        class="inline-flex min-h-11 items-center justify-center gap-1.5 justify-self-start whitespace-nowrap rounded-lg border border-outline-variant bg-surface px-3 font-label text-label-lg text-primary transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary max-sm:col-start-2 max-sm:row-start-1 sm:min-h-9 sm:gap-gutter-xs sm:rounded-full sm:px-gutter-md sm:text-label-md sm:text-on-surface"
                        (click)="copyIdentifier()"
                    >
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">content_copy</span>
                        <span>{{ texts.copy }}</span>
                    </button>
                    <span
                        class="col-span-2 font-label text-label-md text-pretty text-on-surface-variant sm:text-label-sm"
                    >
                        <span class="max-sm:hidden">{{ texts.identifierHint }}</span>
                        <span class="sm:hidden">{{ texts.identifierHintNarrow }}</span>
                    </span>
                </div>
            </section>

            <zx-profile-section [title]="texts.personalData">
                <zx-email-status />
                <zx-profile-form />
            </zx-profile-section>

            <zx-profile-section [title]="texts.preferences">
                <zx-preferences-section />
            </zx-profile-section>

            <zx-profile-section [title]="account.security" [tight]="true">
                <div>
                    <a
                        class="inline-flex min-h-11 w-full items-center justify-center gap-gutter-sm rounded-full border border-outline-variant bg-surface px-gutter-lg font-label text-label-lg text-primary transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto sm:gap-gutter-xs"
                        [routerLink]="passwordLink"
                        [relativeTo]="null"
                        queryParamsHandling="preserve"
                    >
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">lock_reset</span>
                        <span>{{ account.changeTitle }}</span>
                    </a>
                </div>
            </zx-profile-section>

            <zx-profile-section [title]="texts.session" [tight]="true">
                <div>
                    <button
                        type="button"
                        class="inline-flex min-h-11 w-full items-center justify-center gap-gutter-sm rounded-full bg-error-container px-gutter-lg font-label text-label-lg text-on-error-container transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto sm:gap-gutter-xs sm:border sm:border-outline-variant sm:bg-surface sm:text-error sm:hover:bg-error-container/40"
                        (click)="signOut()"
                    >
                        <span class="material-symbols-outlined text-[20px] sm:text-[18px]" aria-hidden="true"
                            >logout</span
                        >
                        <span>{{ texts.signOut }}</span>
                    </button>
                </div>
            </zx-profile-section>

            <zx-legal-links />
        </div>
    `,
})
export class ProfilePageComponent {
    private readonly auth = inject(AuthService);
    private readonly toasts = inject(ToastService);
    private readonly form = viewChild(ProfileFormComponent);
    private readonly preferences = viewChild(PreferencesSectionComponent);

    protected readonly texts = PROFILE_TEXTS;
    protected readonly account = ACCOUNT_TEXTS;
    protected readonly passwordLink = modalLink("contrasena");
    protected readonly user = this.auth.user;
    protected readonly roleLabel = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : "";
    });

    hasUnsavedChanges(): boolean {
        return (this.form()?.hasUnsavedChanges() ?? false) || (this.preferences()?.hasUnsavedChanges() ?? false);
    }

    discardChanges(): void {
        this.preferences()?.discardChanges();
    }

    protected async copyIdentifier(): Promise<void> {
        const id = this.user()?.id;
        if (id === undefined) {
            return;
        }
        try {
            await navigator.clipboard.writeText(id);
            this.toasts.show({ variant: "success", message: PROFILE_TEXTS.copied });
        } catch {
            this.toasts.show({ variant: "info", message: PROFILE_TEXTS.copyFallback });
        }
    }

    protected signOut(): void {
        void this.auth.logout();
        this.toasts.show({ variant: "success", message: PROFILE_TEXTS.signedOut });
    }
}
