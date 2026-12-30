import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import { AuthMethodsStore } from "@app/core/auth/auth-methods";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";
import { EmailStatusComponent } from "@app/shared/account/email-status.component";
import { LegalLinksComponent } from "@app/shared/legal-links/legal-links.component";
import {
    AvatarComponent,
    buttonClasses,
    DatePipe,
    ErrorStateComponent,
    modalLink,
    SkeletonComponent,
    ToastService,
} from "@app/shared";
import { GoogleSectionComponent } from "./google-section.component";
import { PreferencesSectionComponent } from "./preferences-section.component";
import { ProfileCategoriesComponent } from "./profile-categories.component";
import { ProfileFormComponent } from "./profile-form.component";
import { ProfileSectionComponent } from "./profile-section.component";
import { RemindersSectionComponent } from "./reminders-section.component";
import { REMINDER_TEXTS } from "./reminders-texts";
import { PROFILE_TEXTS } from "./profile-texts";

@Component({
    selector: "zx-profile-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        DatePipe,
        EmailStatusComponent,
        ErrorStateComponent,
        GoogleSectionComponent,
        LegalLinksComponent,
        PreferencesSectionComponent,
        ProfileCategoriesComponent,
        ProfileFormComponent,
        ProfileSectionComponent,
        RemindersSectionComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[53rem] flex-col gap-5 sm:gap-gutter-lg">
            <h1 class="font-headline text-headline-lg text-balance text-on-surface max-sm:sr-only">
                {{ texts.title }}
            </h1>

            <section
                class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 rounded-lg border border-outline-variant bg-surface p-5 max-sm:shadow-sm sm:gap-x-gutter-lg sm:p-gutter-lg"
                [attr.aria-label]="texts.identityLabel"
            >
                <zx-avatar
                    class="self-center font-headline! max-sm:bg-primary-container max-sm:font-bold max-sm:text-on-primary-container"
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
            </section>

            <zx-profile-section [title]="texts.personalData">
                <zx-email-status />
                <zx-profile-form />
            </zx-profile-section>

            <zx-profile-section [title]="texts.preferences">
                <zx-preferences-section />
            </zx-profile-section>

            <zx-profile-section [title]="reminders.title" [description]="reminders.note">
                <zx-reminders-section />
            </zx-profile-section>

            <zx-profile-categories />

            <zx-profile-section [title]="account.security" [tight]="true">
                @if (methods()) {
                    <div class="zx-content-in">
                        <a
                            class="inline-flex min-h-11 w-full items-center justify-center gap-gutter-sm rounded-full border border-outline-variant bg-surface px-gutter-lg font-label text-label-lg text-primary transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:w-auto sm:gap-gutter-xs"
                            [routerLink]="passwordLink"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">lock_reset</span>
                            @for (label of [passwordLabel()]; track label) {
                                <span class="zx-content-in">{{ label }}</span>
                            }
                        </a>
                    </div>
                } @else if (methodsError()) {
                    <zx-error-state [error]="methodsError()" [retryable]="true" (retry)="loadMethods()" />
                } @else {
                    <zx-skeleton [rows]="1" [label]="account.methodsLoading" />
                }
            </zx-profile-section>

            <zx-google-section />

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

            <zx-profile-section [title]="texts.deleteAccount" [tight]="true">
                <p class="text-body-md text-on-surface-variant">{{ texts.deleteAccountNotice }}</p>
                <div>
                    <a [class]="danger" routerLink="/perfil/eliminar-cuenta" queryParamsHandling="preserve">
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">delete_forever</span>
                        <span>{{ texts.deleteAccount }}</span>
                    </a>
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

    private readonly store = inject(AuthMethodsStore);
    protected readonly methods = this.store.methods;
    protected readonly methodsError = this.store.error;
    protected readonly passwordLabel = computed(() =>
        this.methods()?.hasPassword === false ? ACCOUNT_TEXTS.createTitle : ACCOUNT_TEXTS.changeTitle,
    );
    protected readonly texts = PROFILE_TEXTS;
    protected readonly reminders = REMINDER_TEXTS;
    protected readonly account = ACCOUNT_TEXTS;
    protected readonly passwordLink = modalLink("contrasena");
    protected readonly danger = `${buttonClasses("destructive")} w-full sm:w-auto`;
    protected readonly user = this.auth.user;
    protected readonly roleLabel = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : "";
    });

    constructor() {
        this.loadMethods();
    }

    protected loadMethods(): void {
        void this.store.load();
    }

    hasUnsavedChanges(): boolean {
        return (this.form()?.hasUnsavedChanges() ?? false) || (this.preferences()?.hasUnsavedChanges() ?? false);
    }

    discardChanges(): void {
        this.preferences()?.discardChanges();
    }

    protected signOut(): void {
        void this.auth.logout();
        this.toasts.show({ variant: "success", message: PROFILE_TEXTS.signedOut });
    }
}
