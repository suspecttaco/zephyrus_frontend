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
    BackToGroupComponent,
} from "@app/shared";
import { contextFor, roleStateOf } from "./shopping-context";
import { ShoppingSkeletonComponent } from "./shopping-skeleton.component";
import { SHOPPING_TEXTS } from "./shopping-texts";

// «household»: sin hogar activo no hay nada que ver (índice); «none»: la lista trae su propio hogar (detalle).
export type ShoppingGate = "household" | "none";
export type ShoppingKind = "index" | "detail";

const PILL =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const OUTLINE = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
const PRIMARY = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;
const BACK_LINK =
    "inline-flex min-h-10 w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-shopping-frame",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BackToGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        NgTemplateOutlet,
        RouterLink,
        ShoppingSkeletonComponent,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div
            class="mx-auto flex w-full flex-col gap-gutter-lg"
            [class]="kind() === 'index' ? 'max-w-[69rem]' : 'max-w-[53rem]'"
        >
            @if (kind() === "index") {
                <zx-back-to-group />
            } @else {
                <div class="max-md:hidden">
                    <a [class]="backClasses" routerLink="/listas" data-testid="back">
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                        <span>{{ texts.detail.back }}</span>
                    </a>
                </div>
            }
            @if (gate() === "household" && (active.status() === "idle" || active.status() === "loading")) {
                <zx-shopping-skeleton kind="opening" />
                <zx-shopping-skeleton kind="cards" />
            } @else {
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:flex-row sm:items-center sm:justify-between sm:p-gutter-xl"
                    data-testid="shopping-opening"
                >
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="shopping-kicker"
                            >{{ kicker() }}</span
                        >
                        <h1
                            class="font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]"
                            data-testid="shopping-title"
                        >
                            {{ title() }}
                        </h1>
                        @if (kind() === "index") {
                            <p
                                class="font-body text-body-md text-pretty text-on-surface-variant [overflow-wrap:anywhere]"
                                data-testid="help"
                            >
                                {{ texts.help }}
                            </p>
                        } @else {
                            <p
                                class="font-body text-body-md text-pretty text-on-surface-variant"
                                aria-live="polite"
                                data-testid="help"
                            >
                                <span data-testid="refresh-help">{{ texts.refreshHelp }}</span>
                                @if (updated(); as time) {
                                    ·
                                    <span data-testid="updated-at">{{ texts.updatedAt(time) }}</span>
                                }
                            </p>
                        }
                    </div>
                    @if (ready()) {
                        <div
                            class="flex shrink-0 flex-wrap items-center gap-gutter-sm"
                            [class]="kind() === 'detail' ? 'self-start sm:self-center' : ''"
                        >
                            <button
                                type="button"
                                data-testid="refresh"
                                [class]="outlineClasses"
                                [attr.aria-busy]="busy() ? 'true' : null"
                                (click)="onRefresh()"
                            >
                                <span
                                    class="material-symbols-outlined text-[18px]"
                                    [class.animate-spin]="busy()"
                                    [class.motion-reduce:animate-none]="busy()"
                                    aria-hidden="true"
                                    >refresh</span
                                >
                                <span>{{ texts.refresh }}</span>
                            </button>
                            @if (canCreate()) {
                                <button
                                    type="button"
                                    data-testid="new-list"
                                    [class]="primaryClasses"
                                    [class.zx-limit-blocked]="newListBlockedBy() !== null"
                                    [attr.aria-disabled]="newListBlockedBy() !== null ? 'true' : null"
                                    [attr.aria-describedby]="newListBlockedBy()"
                                    (click)="newListBlockedBy() === null && newList.emit()"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                                    <span>{{ texts.index.newList }}</span>
                                </button>
                            }
                        </div>
                    }
                </section>

                @if (gate() === "household" && active.status() === "error") {
                    <zx-error-state (retry)="active.refresh()" />
                } @else if (gate() === "household" && active.activeId() === null) {
                    <zx-empty-state
                        icon="family_restroom"
                        [title]="texts.noHouseTitle"
                        [message]="texts.noHouseMessage"
                    >
                        <a [class]="secondaryClasses" routerLink="/grupo/nuevo">{{ texts.goToGroup }}</a>
                    </zx-empty-state>
                } @else {
                    <div class="grid empty:hidden" aria-live="polite">
                        @if (note(); as message) {
                            <div class="zx-pane zx-pane-in-forward">
                                <div class="min-h-0">
                                    <zx-alert variant="info" icon="visibility" data-testid="role-note">{{
                                        message
                                    }}</zx-alert>
                                </div>
                            </div>
                        }
                    </div>
                    <ng-container [ngTemplateOutlet]="content()" />
                }
            }
        </div>
    `,
})
export class ShoppingFrameComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly kind = input<ShoppingKind>("index");
    readonly kicker = input.required<string>();
    readonly title = input.required<string>();
    readonly gate = input<ShoppingGate>("household");
    readonly rosterGroupId = input<string | null>(null);
    readonly busy = input(false);
    readonly updatedAt = input<Date | null>(null);
    readonly showNewList = input(false);
    readonly newListBlockedBy = input<string | null>(null);
    readonly refresh = output();
    readonly newList = output();
    protected readonly content = contentChild.required(TemplateRef);

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = SHOPPING_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly outlineClasses = OUTLINE;
    protected readonly primaryClasses = PRIMARY;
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
        if (!this.ready() || this.auth.role() === null) {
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
