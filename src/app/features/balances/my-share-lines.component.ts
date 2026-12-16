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
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import {
    ButtonComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    leaveItem,
    PaginationComponent,
    SelectFieldComponent,
    SkeletonComponent,
    type SelectOption,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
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

@Component({
    selector: "zx-my-share-lines",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ButtonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MyShareLineRowComponent,
        PaginationComponent,
        SelectFieldComponent,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <h2
            #heading
            id="detail-heading"
            tabindex="-1"
            class="font-headline text-title-lg text-on-surface focus:outline-none"
        >
            {{ texts.detailTitle }}
        </h2>
        <div class="flex flex-wrap items-end gap-gutter-md" role="group" [attr.aria-label]="texts.filtersLabel">
            <zx-select-field
                class="min-w-40 flex-1 sm:max-w-xs"
                [label]="texts.originFilter"
                [options]="originOptions"
                [value]="params().origin ?? ''"
                (valueChange)="changeFilters({ origin: toOrigin($event) })"
            />
            <zx-select-field
                class="min-w-40 flex-1 sm:max-w-xs"
                [label]="texts.directionFilter"
                [options]="directionOptions"
                [value]="params().direction ?? ''"
                (valueChange)="changeFilters({ direction: toDirection($event) })"
            />
            <zx-select-field
                class="min-w-40 flex-1 sm:max-w-xs"
                [label]="texts.personFilter"
                [options]="personOptions()"
                [value]="params().counterpartyId ?? ''"
                (valueChange)="changeFilters({ counterpartyId: $event === '' ? null : $event })"
            />
            @if (filtered()) {
                <div class="zx-item-in" (animate.leave)="leave($event)">
                    <button zxButton type="button" variant="secondary" (click)="clearFilters()">
                        {{ texts.clearFilters }}
                    </button>
                </div>
            }
        </div>

        <section aria-labelledby="detail-heading" [attr.aria-busy]="data() === null && error() === null">
            @if (error() !== null) {
                <zx-error-state [error]="error()" (retry)="load()" />
            } @else if (data(); as page) {
                @if (page.data.length === 0) {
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
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.detailRegion"
                    >
                        @for (line of page.data; track keyOf(line); let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)" (animate.leave)="leave($event)">
                                <zx-my-share-line-row [line]="line" />
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-pagination
                            class="mt-gutter-lg"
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
    protected readonly data = signal<MyShareLinePage | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly params = computed(() => parseMyShareParams(this.query()));
    protected readonly filtered = computed(() => hasFilters(this.params()));
    protected readonly originOptions: SelectOption[] = [
        { value: "", label: BALANCE_TEXTS.allMasculine },
        ...ORIGINS.map((origin) => ({ value: origin, label: ORIGIN_LABELS[origin] })),
    ];
    protected readonly directionOptions: SelectOption[] = [
        { value: "", label: BALANCE_TEXTS.allFeminine },
        { value: "owed_to_me", label: DIRECTION_LABELS.owed_to_me },
        { value: "i_owe", label: DIRECTION_LABELS.i_owe },
    ];
    protected readonly personOptions = computed<SelectOption[]>(() => {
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
            ...[...ids].map((id) => ({ value: id, label: this.directory.nameOf(id) })),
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
