import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { RealtimeClient, REALTIME_TEXTS, type RealtimeStatus } from "@app/core/realtime";
import {
    BadgeComponent,
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    NOW,
    PaginationComponent,
    SkeletonComponent,
    type BadgeTone,
    type ChipOption,
} from "@app/shared";
import { ActivityRowComponent } from "./activity-row.component";
import {
    AGGREGATE_BY_TYPE,
    clampPage,
    parseActivityParams,
    periodToFrom,
    serializeActivityParams,
} from "./activity-params";
import type { ActivityParams, ActivityPeriod, ActivityType } from "./activity-params";
import { ActivityState } from "./activity-state.service";
import { ACTIVITY_TEXTS } from "./activity-texts";

const MAX_STAGGER = 8;

interface ChannelBadge {
    label: string;
    tone: BadgeTone;
    icon: string;
}

function channelOf(status: RealtimeStatus): ChannelBadge {
    switch (status) {
        case "live":
            return { label: REALTIME_TEXTS.status.live, tone: "success", icon: "sensors" };
        case "connecting":
        case "reconnecting":
            return { label: REALTIME_TEXTS.status.reconnecting, tone: "warning", icon: "sync" };
        default:
            return { label: REALTIME_TEXTS.status.idle, tone: "neutral", icon: "sensors_off" };
    }
}

@Component({
    selector: "zx-activity-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ActivityRowComponent,
        BadgeComponent,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PaginationComponent,
        RouterLink,
        SkeletonComponent,
    ],
    providers: [ActivityState],
    // Mismo encaje de ancho que las demás vistas rediseñadas del hogar.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <div>
                <a
                    class="inline-flex min-h-11 items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                    [routerLink]="groupLink()"
                    data-testid="back-to-group"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>{{ texts.backToGroup }}</span>
                </a>
            </div>

            <section class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    @if (kicker(); as text) {
                        <span
                            class="font-label text-label-md uppercase tracking-wider text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="kicker"
                            >{{ text }}</span
                        >
                    }
                    <h1 class="font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]">
                        {{ title() }}
                    </h1>
                    <p class="font-body text-body-md text-pretty text-on-surface-variant">{{ texts.subtitle }}</p>
                </div>
                @if (ready()) {
                    <button
                        type="button"
                        class="inline-flex min-h-11 shrink-0 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        data-testid="refresh"
                        [attr.aria-busy]="state.list.loading() ? 'true' : null"
                        (click)="state.reload()"
                    >
                        <span
                            class="material-symbols-outlined text-[18px]"
                            [class.animate-spin]="state.list.loading()"
                            [class.motion-reduce:animate-none]="state.list.loading()"
                            aria-hidden="true"
                            >refresh</span
                        >
                        <span>{{ texts.refresh }}</span>
                    </button>
                }
            </section>

            @if (active.status() === "error") {
                <zx-error-state (retry)="active.refresh()" />
            } @else if (active.status() === "idle" || active.status() === "loading") {
                <zx-skeleton kind="card" [rows]="3" />
            } @else if (active.activeId() === null) {
                <zx-empty-state icon="family_restroom" [title]="texts.noHouseTitle" [message]="texts.noHouseMessage">
                    <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.goToGroup }}</a>
                </zx-empty-state>
            } @else {
                <section [attr.aria-label]="texts.filtersLabel" class="flex flex-col gap-gutter-sm">
                    <zx-chip-group
                        [label]="texts.typeLabel"
                        [solid]="true"
                        [tight]="true"
                        [options]="typeOptions"
                        [value]="params().type"
                        (valueChange)="changeType($event)"
                    />
                    <span class="font-label text-label-sm text-on-surface-variant" data-testid="type-note">{{
                        texts.typeNote
                    }}</span>
                    <zx-chip-group
                        [label]="texts.periodLabel"
                        [solid]="true"
                        [tight]="true"
                        [short]="true"
                        [options]="periodOptions"
                        [value]="params().period"
                        (valueChange)="changePeriod($event)"
                    />
                </section>
                <section
                    class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
                    aria-labelledby="activity-heading"
                    [attr.aria-busy]="state.list.loading()"
                >
                    <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                        <h2
                            #heading
                            id="activity-heading"
                            tabindex="-1"
                            class="font-headline text-title-lg text-on-surface focus:outline-none"
                        >
                            {{ texts.recent }}
                        </h2>
                        <span role="status" data-testid="channel-status">
                            <zx-badge
                                class="py-0.5!"
                                [compact]="true"
                                [tone]="channel().tone"
                                [icon]="channel().icon"
                                >{{ channel().label }}</zx-badge
                            >
                        </span>
                    </div>
                    @if (state.list.state().status === "error") {
                        <zx-error-state [error]="state.list.state().error" (retry)="state.reload()" />
                    } @else if (state.list.state().data; as page) {
                        @if (page.data.length === 0) {
                            @if (filtered()) {
                                <zx-empty-state
                                    icon="filter_alt_off"
                                    [title]="texts.emptyFilteredTitle"
                                    [message]="texts.emptyFilteredMessage"
                                >
                                    <button type="button" [class]="secondaryClasses" (click)="clearFilters()">
                                        {{ texts.clearFilters }}
                                    </button>
                                </zx-empty-state>
                            } @else {
                                <zx-empty-state
                                    icon="history"
                                    [title]="texts.emptyTitle"
                                    [message]="texts.emptyMessage"
                                />
                            }
                        } @else {
                            <ul
                                class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                                [attr.aria-label]="texts.listRegion"
                            >
                                @for (item of page.data; track item.id; let index = $index) {
                                    <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                        <zx-activity-row [event]="item" />
                                    </li>
                                }
                            </ul>
                            @if (page.totalPages > 1) {
                                <zx-pagination
                                    class="border-t border-outline-variant pt-gutter-sm"
                                    [pill]="true"
                                    [page]="page.page"
                                    [totalPages]="page.totalPages"
                                    [label]="texts.paginationLabel"
                                    (pageChange)="goToPage($event)"
                                />
                            }
                        }
                    } @else {
                        <zx-skeleton kind="list" [rows]="4" />
                    }
                </section>
            }
        </div>
    `,
})
export class ActivityPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly directory = inject(MemberDirectory);
    private readonly realtime = inject(RealtimeClient);
    private readonly now = inject(NOW);
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly state = inject(ActivityState);
    protected readonly active = inject(ActiveGroup);
    protected readonly texts = ACTIVITY_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly typeOptions: readonly ChipOption[] = (
        Object.keys(ACTIVITY_TEXTS.typeOptions) as ActivityType[]
    ).map((value) => ({ value, label: ACTIVITY_TEXTS.typeOptions[value] }));
    protected readonly periodOptions: readonly ChipOption[] = (
        Object.keys(ACTIVITY_TEXTS.periodOptions) as ActivityPeriod[]
    ).map((value) => ({ value, label: ACTIVITY_TEXTS.periodOptions[value] }));

    protected readonly params = computed(() => parseActivityParams(this.queryParams()));
    protected readonly filtered = computed(() => this.params().type !== "todos" || this.params().period !== "todo");
    protected readonly ready = computed(() => this.active.status() === "ready" && this.active.activeId() !== null);
    protected readonly kicker = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? null : ACTIVITY_TEXTS.kicker(name);
    });
    protected readonly groupLink = computed(() => {
        const id = this.active.activeId();
        return id === null ? ["/grupo"] : ["/grupo", id];
    });
    protected readonly channel = computed(() => channelOf(this.realtime.status()));
    protected readonly title = computed(() => {
        const name = this.active.active()?.name;
        return name === undefined ? ACTIVITY_TEXTS.fallbackTitle : ACTIVITY_TEXTS.title(name);
    });

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            if (id === null || !this.ready()) {
                return;
            }
            untracked(() => {
                this.directory.requestRosters([id]);
                this.state.load({
                    grupo: id,
                    agregado: AGGREGATE_BY_TYPE[params.type],
                    from: periodToFrom(params.period, this.now()),
                    page: params.page,
                });
            });
        });
        effect(() => {
            const current = this.state.list.state();
            const params = this.params();
            if (current.status !== "ready" || current.data === null) {
                return;
            }
            const target = clampPage(params.page, current.data.totalPages);
            untracked(() => {
                if (target !== params.page) {
                    void this.navigate({ ...params, page: target }, true);
                } else if (this.focusOnArrival) {
                    this.focusOnArrival = false;
                    queueMicrotask(() => {
                        this.heading()?.nativeElement.focus();
                    });
                }
            });
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected changeType(value: string): void {
        void this.navigate({ ...this.params(), type: value as ActivityType, page: 1 });
    }

    protected changePeriod(value: string): void {
        void this.navigate({ ...this.params(), period: value as ActivityPeriod, page: 1 });
    }

    protected clearFilters(): void {
        void this.navigate({ type: "todos", period: "todo", page: 1 });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    private navigate(params: ActivityParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeActivityParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
