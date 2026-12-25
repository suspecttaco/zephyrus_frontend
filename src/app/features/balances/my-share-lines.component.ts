import type { AnimationCallbackEvent, ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { ApiError } from "@app/core/api";
import {
    BalancesApi,
    DIRECTION_LABELS,
    lineKey,
    ORIGIN_LABELS,
    ORIGINS,
    type MyShareLine,
    type MyShareLinePage,
} from "@app/core/balances";
import { ActiveGroup, MemberDirectory, withEmailOnDuplicates } from "@app/core/groups";
import {
    ButtonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    leaveItem,
    MovementsPagerComponent,
    SelectShellComponent,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { BalancesSkeletonComponent } from "./balances-skeleton.component";
import { BalancesState } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";
import { MyShareLineRowComponent } from "./my-share-line-row.component";
import {
    clampPage,
    hasFilters,
    NO_FILTERS,
    parseMyShareParams,
    serializeMyShareParams,
    type MyShareParams,
} from "./my-share-params";

const MAX_STAGGER = 8;

interface Option {
    value: string;
    label: string;
}

const SELECT =
    "min-h-11 w-full min-w-0 appearance-none pr-10 rounded border border-outline-variant bg-surface-container-low px-gutter-md font-body text-body-md text-on-surface focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-10";
const LABEL = "font-label text-label-sm text-on-surface-variant";

@Component({
    selector: "zx-my-share-lines",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        SelectShellComponent,
        BalancesSkeletonComponent,
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        MyShareLineRowComponent,
    ],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="overflow-hidden rounded-lg border border-outline-variant bg-surface"
            [attr.aria-label]="texts.detailTitle"
            [attr.aria-busy]="data() === null && error() === null"
        >
            <div
                class="flex flex-col gap-gutter-sm border-b border-outline-variant px-gutter-md py-gutter-md md:gap-gutter-md md:px-gutter-lg"
            >
                <h2
                    #heading
                    id="detail-heading"
                    tabindex="-1"
                    class="font-headline text-title-lg text-on-surface focus:outline-none"
                >
                    {{ texts.detailTitle }}
                </h2>
                <div
                    class="flex flex-col gap-gutter-sm md:grid md:grid-cols-3 md:gap-gutter-md"
                    role="group"
                    [attr.aria-label]="texts.filtersLabel"
                >
                    <div class="flex min-w-0 flex-col gap-1">
                        <label [class]="labelClasses" for="share-origin">{{ texts.originFilter }}</label>
                        <zx-select-shell
                            ><select
                                id="share-origin"
                                [class]="selectClasses"
                                data-testid="filter-origin"
                                (change)="changeFilters({ origin: toOrigin(value($event)) })"
                            >
                                @for (option of originOptions; track option.value) {
                                    <option
                                        [value]="option.value"
                                        [selected]="option.value === (params().origin ?? '')"
                                    >
                                        {{ option.label }}
                                    </option>
                                }
                            </select></zx-select-shell
                        >
                    </div>
                    <div class="grid grid-cols-2 gap-gutter-sm md:contents">
                        <div class="flex min-w-0 flex-col gap-1">
                            <label [class]="labelClasses" for="share-direction">{{ texts.directionFilter }}</label>
                            <zx-select-shell
                                ><select
                                    id="share-direction"
                                    [class]="selectClasses"
                                    data-testid="filter-direction"
                                    (change)="changeFilters({ direction: toDirection(value($event)) })"
                                >
                                    @for (option of directionOptions; track option.value) {
                                        <option
                                            [value]="option.value"
                                            [selected]="option.value === (params().direction ?? '')"
                                        >
                                            {{ option.label }}
                                        </option>
                                    }
                                </select></zx-select-shell
                            >
                        </div>
                        <div class="flex min-w-0 flex-col gap-1">
                            <label [class]="labelClasses" for="share-person">{{ texts.personFilter }}</label>
                            <zx-select-shell
                                ><select
                                    id="share-person"
                                    [class]="selectClasses"
                                    data-testid="filter-person"
                                    (change)="
                                        changeFilters({ counterpartyId: value($event) === '' ? null : value($event) })
                                    "
                                >
                                    @for (option of personOptions(); track option.value) {
                                        <option
                                            [value]="option.value"
                                            [selected]="option.value === (params().counterpartyId ?? '')"
                                        >
                                            {{ option.label }}
                                        </option>
                                    }
                                </select></zx-select-shell
                            >
                        </div>
                    </div>
                </div>
            </div>

            @if (error() !== null) {
                <div class="p-gutter-md md:p-gutter-lg">
                    <zx-error-state [error]="error()" (retry)="load()" />
                </div>
            } @else if (data(); as page) {
                @if (page.data.length === 0) {
                    <div class="zx-content-in p-gutter-md md:p-gutter-lg">
                        @if (filtered()) {
                            <zx-empty-state
                                icon="filter_alt_off"
                                [title]="texts.detailFilteredTitle"
                                [message]="texts.detailFilteredMessage"
                            >
                                <button zxButton type="button" variant="secondary" (click)="clearFilters()">
                                    {{ texts.clearFilters }}
                                </button>
                            </zx-empty-state>
                        } @else {
                            <zx-empty-state
                                icon="handshake"
                                [title]="texts.detailEmptyTitle"
                                [message]="texts.detailEmptyMessage"
                            />
                        }
                    </div>
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.detailRegion"
                    >
                        @for (line of page.data; track keyOf(line); let index = $index) {
                            <li
                                class="zx-item-in min-w-0"
                                [style.--zx-index]="stagger(index)"
                                (animate.leave)="leave($event)"
                            >
                                <zx-my-share-line-row [line]="line" />
                            </li>
                        }
                    </ul>
                }
            } @else {
                <zx-balances-skeleton kind="lines" />
            }
        </section>
        @if (data(); as page) {
            @if (page.totalPages > 1) {
                <div class="mt-gutter-lg flex justify-end" data-testid="detail-pager">
                    <zx-movements-pager
                        [page]="page.page"
                        [totalPages]="page.totalPages"
                        (pageChange)="goToPage($event)"
                    />
                </div>
            }
        }
    `,
})
export class MyShareLinesComponent {
    private readonly api = inject(BalancesApi);
    private readonly active = inject(ActiveGroup);
    private readonly directory = inject(MemberDirectory);
    private readonly state = inject(BalancesState);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private readonly seen = signal<readonly string[]>([]);
    private attempt = 0;
    private focusOnArrival = false;
    private lastGroup: string | null = null;
    private lastTick = this.state.detailTick();
    private lastLiveTick = this.state.liveTick();

    protected readonly texts = BALANCE_TEXTS;
    protected readonly selectClasses = SELECT;
    protected readonly labelClasses = LABEL;
    protected readonly data = signal<MyShareLinePage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly params = computed(() => parseMyShareParams(this.query()));
    protected readonly filtered = computed(() => hasFilters(this.params()));
    protected readonly originOptions: Option[] = [
        { value: "", label: BALANCE_TEXTS.allMasculine },
        ...ORIGINS.map((origin) => ({ value: origin, label: ORIGIN_LABELS[origin] })),
    ];
    protected readonly directionOptions: Option[] = [
        { value: "", label: BALANCE_TEXTS.allFeminine },
        { value: "owed_to_me", label: DIRECTION_LABELS.owed_to_me },
        { value: "i_owe", label: DIRECTION_LABELS.i_owe },
    ];
    protected readonly personOptions = computed<Option[]>(() => {
        const ids = new Set<string>([
            ...(this.state.myShare.state().data?.counterparties.map((entry) => entry.userId) ?? []),
            ...this.seen(),
        ]);
        const selected = this.params().counterpartyId;
        if (selected !== null) {
            ids.add(selected);
        }
        return [
            { value: "", label: this.texts.allFeminine },
            ...withEmailOnDuplicates(
                [...ids].map((id) => ({ value: id, label: this.directory.nameOf(id) })),
                (userId) => this.directory.emailOf(userId),
            ),
        ];
    });

    constructor() {
        effect(() => {
            const groupId = this.active.activeId();
            const params = this.params();
            if (groupId === null) {
                return;
            }
            untracked(() => {
                const changedGroup = this.lastGroup !== null && this.lastGroup !== groupId;
                this.lastGroup = groupId;
                if (changedGroup) {
                    this.seen.set([]);
                    if (hasFilters(params) || params.page > 1) {
                        void this.navigate(NO_FILTERS, true);
                        return;
                    }
                }
                void this.fetch(groupId, params);
            });
        });
        effect(() => {
            const tick = this.state.detailTick();
            untracked(() => {
                if (tick === this.lastTick) {
                    return;
                }
                this.lastTick = tick;
                this.load();
            });
        });
        effect(() => {
            const tick = this.state.liveTick();
            untracked(() => {
                const groupId = this.active.activeId();
                if (tick !== this.lastLiveTick && groupId !== null && this.data() !== null) {
                    this.lastLiveTick = tick;
                    void this.fetch(groupId, this.params(), true, true);
                }
            });
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected keyOf(line: MyShareLine): string {
        return lineKey(line);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected value(event: Event): string {
        return (event.target as HTMLSelectElement).value;
    }

    protected toOrigin(value: string): MyShareParams["origin"] {
        return ORIGINS.find((origin) => origin === value) ?? null;
    }

    protected toDirection(value: string): MyShareParams["direction"] {
        return value === "owed_to_me" || value === "i_owe" ? value : null;
    }

    protected load(): void {
        const groupId = this.active.activeId();
        if (groupId !== null) {
            void this.fetch(groupId, this.params(), true);
        }
    }

    protected changeFilters(change: Partial<Omit<MyShareParams, "page">>): void {
        void this.navigate({ ...this.params(), ...change, page: 1 });
    }

    protected clearFilters(): void {
        void this.navigate(NO_FILTERS);
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    private navigate(params: MyShareParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeMyShareParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    // `silent` es la recarga en vivo: no marca ocupado, no muestra error y conserva lo que se está leyendo.
    private async fetch(groupId: string, params: MyShareParams, keepData = false, silent = false): Promise<void> {
        const current = ++this.attempt;
        if (!silent) {
            this.error.set(null);
        }
        if (!keepData) {
            this.data.set(null);
        }
        if (!silent) {
            this.state.detailBusy.set(true);
        }
        try {
            const result = await firstValueFrom(
                this.api.myShareDetail(groupId, {
                    page: params.page,
                    origin: params.origin,
                    direction: params.direction,
                    counterpartyId: params.counterpartyId,
                }),
            );
            if (current !== this.attempt) {
                return;
            }
            this.state.detailBusy.set(false);
            const target = clampPage(params.page, result.totalPages);
            if (target !== params.page) {
                await this.navigate({ ...params, page: target }, true);
                return;
            }
            this.remember(result.data);
            this.data.set(result);
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                queueMicrotask(() => {
                    this.heading()?.nativeElement.focus();
                });
            }
        } catch (error) {
            if (current !== this.attempt) {
                return;
            }
            this.state.detailBusy.set(false);
            if (silent) {
                return;
            }
            this.focusOnArrival = false;
            if (error instanceof ApiError && error.status === 403) {
                this.state.detailDenied.set(true);
                return;
            }
            this.error.set(error);
        }
    }

    private remember(lines: readonly MyShareLine[]): void {
        this.seen.update((ids) => {
            const next = new Set(ids);
            for (const line of lines) {
                next.add(line.counterpartyUserId);
            }
            return [...next];
        });
    }
}
