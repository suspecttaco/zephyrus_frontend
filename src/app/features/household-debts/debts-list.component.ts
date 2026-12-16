import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ActiveGroup } from "@app/core/groups";
import {
    buttonClasses,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    PaginationComponent,
    SkeletonComponent,
    type ChipOption,
} from "@app/shared";
import { DebtRowComponent } from "./debt-row.component";
import type { DebtsContext } from "./debts-context";
import {
    clampPage,
    parseListParams,
    PARTICIPATION_ROLE,
    serializeListParams,
    STATE_STATUS,
    type ListParams,
    type ParticipationParam,
    type StateParam,
} from "./debts-params";
import { DebtsState } from "./debts-state.service";
import { DEBT_TEXTS } from "./debts-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-debts-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ChipGroupComponent,
        DebtRowComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PaginationComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
            aria-labelledby="debts-list-heading"
            [attr.aria-busy]="state.list.state().status === 'loading'"
        >
            <h2 id="debts-list-heading" class="font-headline text-title-lg text-on-surface">{{ texts.listTitle }}</h2>
            <zx-chip-group
                [label]="texts.stateLabel"
                [options]="stateOptions"
                [value]="params().state"
                (valueChange)="changeState($event)"
            />
            <zx-chip-group
                [label]="texts.participationLabel"
                [options]="participationOptions"
                [value]="params().participation"
                (valueChange)="changeParticipation($event)"
            />
            @if (state.list.state().status === "error") {
                <zx-error-state [compact]="true" [error]="state.list.state().error" (retry)="state.reload('list')" />
            } @else if (state.list.state().data; as page) {
                @if (page.data.length === 0) {
                    @if (filtered()) {
                        <zx-empty-state
                            icon="filter_alt_off"
                            [title]="texts.emptyFiltered"
                            [message]="texts.emptyFilteredMessage"
                        >
                            <button type="button" [class]="secondaryClasses" (click)="clearFilters()">
                                {{ texts.clearFilters }}
                            </button>
                        </zx-empty-state>
                    } @else {
                        <zx-empty-state
                            icon="request_quote"
                            [title]="texts.emptyList"
                            [message]="texts.emptyListMessage"
                        >
                            @if (ctx().canWrite) {
                                <a [class]="primaryClasses" routerLink="/deudas/nueva">{{ texts.registerDebt }}</a>
                            }
                        </zx-empty-state>
                    }
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.listRegion"
                    >
                        @for (item of page.data; track item.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)">
                                <zx-debt-row [debt]="item" />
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
export class DebtsListComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly active = inject(ActiveGroup);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

    protected readonly state = inject(DebtsState);
    protected readonly texts = DEBT_TEXTS;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly stateOptions: readonly ChipOption[] = (Object.keys(DEBT_TEXTS.stateOptions) as StateParam[]).map(
        (value) => ({ value, label: DEBT_TEXTS.stateOptions[value] }),
    );
    protected readonly participationOptions: readonly ChipOption[] = (
        Object.keys(DEBT_TEXTS.participationOptions) as ParticipationParam[]
    ).map((value) => ({ value, label: DEBT_TEXTS.participationOptions[value] }));

    readonly ctx = input.required<DebtsContext>();

    protected readonly params = computed(() => parseListParams(this.query()));
    protected readonly filtered = computed(
        () => this.params().state !== "todas" || this.params().participation !== "todas",
    );

    constructor() {
        effect(() => {
            const id = this.active.activeId();
            const params = this.params();
            if (id === null) {
                return;
            }
            untracked(() => {
                this.state.loadList({
                    page: params.page,
                    status: STATE_STATUS[params.state],
                    role: PARTICIPATION_ROLE[params.participation],
                });
            });
        });
        effect(() => {
            const page = this.state.list.state();
            const params = this.params();
            if (page.status !== "ready" || page.data === null) {
                return;
            }
            const target = clampPage(params.page, page.data.totalPages);
            if (target !== params.page) {
                untracked(() => {
                    void this.navigate({ ...params, page: target }, true);
                });
            }
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected changeState(value: string): void {
        void this.navigate({ ...this.params(), state: value as StateParam, page: 1 });
    }

    protected changeParticipation(value: string): void {
        void this.navigate({ ...this.params(), participation: value as ParticipationParam, page: 1 });
    }

    protected clearFilters(): void {
        void this.navigate({ ...this.params(), state: "todas", participation: "todas", page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    private navigate(params: ListParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeListParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
