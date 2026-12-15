import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from "@angular/core";
import { AuthService, ROLE_LABELS, type GlobalRole } from "@app/core/auth";
import { ThemeService } from "@app/core/theme";
import {
    AvatarComponent,
    ButtonComponent,
    CardDirective,
    DatePipe,
    PageHeaderComponent,
    SwitchComponent,
    ToastService,
} from "@app/shared";
import { ProfileFormComponent } from "./profile-form.component";
import { ProfileSectionComponent } from "./profile-section.component";
import { PROFILE_TEXTS } from "./profile-texts";

const ROLE_CLASSES: Record<GlobalRole, string> = {
    HOUSEHOLD_ADMIN: "bg-surface-container-low text-primary",
    MEMBER: "bg-surface-container text-on-surface",
    READER: "bg-surface-container-low text-on-surface-variant",
};

@Component({
    selector: "zx-profile-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        ButtonComponent,
        CardDirective,
        DatePipe,
        PageHeaderComponent,
        ProfileFormComponent,
        ProfileSectionComponent,
        SwitchComponent,
    ],
    host: { class: "flex w-full max-w-2xl flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.title" />

        <section zxCard class="flex items-center gap-gutter-md" aria-labelledby="profile-name">
            <zx-avatar size="lg" [name]="user()?.name" />
            <div class="flex min-w-0 flex-col gap-gutter-xs">
                <p id="profile-name" class="truncate font-title text-title-lg text-on-surface">{{ user()?.name }}</p>
                <p class="truncate text-body-md text-on-surface-variant">{{ user()?.email }}</p>
                <p>
                    <span
                        class="inline-flex items-center rounded-full px-gutter-sm py-gutter-xs font-label text-label-md"
                        [class]="roleClasses()"
                        >{{ roleLabel() }}</span
                    >
                </p>
                <p class="text-label-md text-on-surface-variant">
                    {{ texts.createdOn(user()?.createdAt | zxDate: "medium") }}
                </p>
                <div class="flex flex-col gap-gutter-xs pt-gutter-xs" data-testid="profile-identifier">
                    <span id="profile-identifier-label" class="font-label text-label-md text-on-surface-variant">{{
                        texts.identifier
                    }}</span>
                    <div class="flex flex-wrap items-center gap-gutter-sm">
                        <code
                            class="min-w-0 select-all break-all font-mono text-mono-md text-on-surface"
                            aria-labelledby="profile-identifier-label"
                            >{{ user()?.id }}</code
                        >
                        <button zxButton type="button" variant="secondary" (click)="copyIdentifier()">
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">content_copy</span>
                            {{ texts.copy }}
                        </button>
                    </div>
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.identifierHint }}</span>
                </div>
            </div>
        </section>

        <zx-profile-section [title]="texts.personalData">
            <zx-profile-form />
        </zx-profile-section>

        <zx-profile-section [title]="texts.preferences">
            <ul class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                <li class="py-gutter-xs first:pt-0 last:pb-0">
                    <zx-switch
                        [label]="texts.darkMode"
                        [hint]="texts.darkModeHint"
                        [checked]="theme.isDark()"
                        (checkedChange)="setDark($event)"
                    />
                </li>
            </ul>
        </zx-profile-section>

        <zx-profile-section [title]="texts.session">
            <div>
                <button zxButton type="button" variant="secondary" (click)="signOut()">
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">logout</span>
                    {{ texts.signOut }}
                </button>
            </div>
        </zx-profile-section>
    `,
})
export class ProfilePageComponent {
    private readonly auth = inject(AuthService);
    private readonly toasts = inject(ToastService);
    private readonly form = viewChild(ProfileFormComponent);

    protected readonly theme = inject(ThemeService);
    protected readonly texts = PROFILE_TEXTS;
    protected readonly user = this.auth.user;
    protected readonly roleLabel = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : "";
    });
    protected readonly roleClasses = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_CLASSES[role] : "";
    });

    hasUnsavedChanges(): boolean {
        return this.form()?.hasUnsavedChanges() ?? false;
    }

    protected setDark(dark: boolean): void {
        this.theme.set(dark ? "dark" : "light");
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
