import { NgTemplateOutlet } from "@angular/common";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    contentChild,
    effect,
    inject,
    input,
    output,
    TemplateRef,
    untracked,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatTime,
    PageHeaderComponent,
    SkeletonComponent,
} from "@app/shared";
import { contextFor, roleStateOf } from "./shopping-context";
import { SHOPPING_TEXTS } from "./shopping-texts";

// «household»: sin hogar activo no hay nada que ver (índice); «none»: la lista trae su propio hogar (detalle).
export type ShoppingGate = "household" | "none";

@Component({
    selector: "zx-shopping-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        NgTemplateOutlet,
        PageHeaderComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="title()" [subtitle]="subtitle()">
            @if (ready()) {
                <button
                    zxPageActions
                    type="button"
                    data-testid="refresh"
                    [class]="secondaryClasses"
                    [attr.aria-busy]="busy() ? 'true' : null"
                    (click)="onRefresh()"
                >
                    <span
                        class="material-symbols-outlined text-title-md"
                        [class.animate-spin]="busy()"
                        [class.motion-reduce:animate-none]="busy()"
                        aria-hidden="true"
                        >refresh</span
                    >
                    {{ texts.refresh }}
                </button>
            }
            @if (ready() && canCreate()) {
                <button
                    zxPageActions
                    type="button"
                    data-testid="new-list"
                    [class]="primaryClasses"
                    (click)="newList.emit()"
                >
                    {{ texts.index.newList }}
                </button>
            }
        </zx-page-header>

        @if (gate() === "household" && active.status() === "error") {
            <zx-error-state (retry)="active.refresh()" />
        } @else if (gate() === "household" && (active.status() === "idle" || active.status() === "loading")) {
            <zx-skeleton kind="card" [rows]="3" />
        } @else if (gate() === "household" && active.activeId() === null) {
            <zx-empty-state icon="family_restroom" [title]="texts.noHouseTitle" [message]="texts.noHouseMessage">
                <a [class]="secondaryClasses" routerLink="/grupo/nuevo">{{ texts.goToGroup }}</a>
            </zx-empty-state>
        } @else {
            @if (help(); as text) {
                <p class="m-0 text-body-md text-on-surface-variant [overflow-wrap:anywhere]" data-testid="help">
                    {{ text }}
                </p>
            }
            <div class="flex flex-wrap items-baseline justify-between gap-gutter-sm" aria-live="polite">
                <p class="m-0 text-body-md text-on-surface-variant" data-testid="refresh-help">
                    {{ texts.refreshHelp }}
                </p>
                @if (updated(); as time) {
                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="updated-at">
                        {{ texts.updatedAt(time) }}
                    </p>
                }
            </div>
            <div class="grid empty:hidden" aria-live="polite">
                @if (note(); as message) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="info" icon="visibility" data-testid="role-note">{{ message }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            <ng-container [ngTemplateOutlet]="content()" />
        }
    `,
})
export class ShoppingFrameComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly title = input.required<string>();
    readonly subtitle = input<string>();
    readonly help = input<string>();
    readonly gate = input<ShoppingGate>("household");
    readonly rosterGroupId = input<string | null>(null);
    readonly busy = input(false);
    readonly updatedAt = input<Date | null>(null);
    readonly showNewList = input(false);
    readonly refresh = output();
    readonly newList = output();
    protected readonly content = contentChild.required(TemplateRef);

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = SHOPPING_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");

    protected readonly ready = computed(
        () => this.gate() === "none" || (this.active.status() === "ready" && this.active.activeId() !== null),
    );
    protected readonly ctx = computed(() => contextFor(this.auth, this.directory, this.rosterGroupId()));
    protected readonly roleState = computed(() => roleStateOf(this.directory, this.rosterGroupId()));
    protected readonly canCreate = computed(() => this.showNewList() && this.ctx().canWrite);
    protected readonly updated = computed(() => {
        const at = this.updatedAt();
        return at === null ? null : formatTime(at);
    });
    protected readonly note = computed<string | null>(() => {
        if (!this.ready() || this.auth.role() === null || this.auth.role() === "HOUSEHOLD_ADMIN") {
            return null;
        }
        if (this.auth.role() === "READER") {
            return this.texts.notes.readOnly;
        }
        if (this.rosterGroupId() === null) {
            return null;
        }
        switch (this.roleState()) {
            case "pending":
                return this.texts.notes.rolePending;
            case "failed":
                return this.texts.notes.roleFailed;
            case "ready":
                return this.ctx().canWrite ? null : this.texts.notes.readOnly;
        }
    });

    constructor() {
        effect(() => {
            const id = this.rosterGroupId();
            if (this.ready() && id !== null) {
                untracked(() => {
                    this.directory.requestRosters([id]);
                });
            }
        });
    }

    protected onRefresh(): void {
        const id = this.rosterGroupId();
        if (id !== null && this.roleState() === "failed") {
            this.directory.invalidateRoster(id);
            this.directory.requestRosters([id]);
        }
        this.refresh.emit();
    }
}
