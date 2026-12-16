import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    computed,
    effect,
    inject,
    signal,
    untracked,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
    buttonClasses,
    CardDirective,
    ChipGroupComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    PaginationComponent,
    SkeletonComponent,
    TextFieldComponent,
    type ChipOption,
} from "@app/shared";
import { canWritePeople, summaryEntry } from "./people-model";
import { PeopleOverview } from "./people-overview.service";
import { PeopleListState } from "./people-list-state.service";
import { clampPage, cleanSearch, parseListParams, serializeListParams, type ListParams } from "./people-params";
import { PEOPLE_TEXTS } from "./people-texts";
import { PersonRowComponent, type SummaryStatus } from "./person-row.component";

const MAX_STAGGER = 8;
const SEARCH_DELAY_MS = 300;

@Component({
    selector: "zx-people-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardDirective,
        ChipGroupComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        PaginationComponent,
        PersonRowComponent,
        RouterLink,
        SkeletonComponent,
        TextFieldComponent,
    ],
    host: { class: "block" },
    template: `
        <section
            zxCard
            class="flex flex-col gap-gutter-md"
            aria-labelledby="people-list-heading"
            [attr.aria-busy]="state.people.state().status === 'loading'"
        >
            <h2 id="people-list-heading" class="font-headline text-title-lg text-on-surface">{{ texts.title }}</h2>
            <zx-chip-group
                [label]="texts.stateLabel"
                [options]="stateOptions"
                [value]="params().state"
                (valueChange)="changeState($event)"
            />
            <zx-text-field
                [label]="texts.searchLabel"
                [hint]="texts.searchHint"
                autocomplete="off"
                [value]="searchText()"
                (valueChange)="onSearch($event)"
            />
            @if (state.people.state().status === "error") {
                <zx-error-state [compact]="true" [error]="state.people.state().error" (retry)="state.load(params())" />
            } @else if (state.people.state().data; as page) {
                @if (page.data.length === 0) {
                    @if (params().search !== "") {
                        <zx-empty-state
                            icon="search_off"
                            [title]="texts.emptySearchTitle"
                            [message]="texts.emptySearchMessage"
                        >
                            <button
                                type="button"
                                [class]="secondaryClasses"
                                data-testid="clear-search"
                                (click)="clearSearch()"
                            >
                                {{ texts.clearSearch }}
                            </button>
                        </zx-empty-state>
                    } @else if (params().state === "archivadas") {
                        <zx-empty-state
                            icon="inventory_2"
                            [title]="texts.emptyArchivedTitle"
                            [message]="texts.emptyArchivedMessage"
                        />
                    } @else {
                        <zx-empty-state icon="group" [title]="texts.emptyTitle" [message]="texts.emptyMessage">
                            @if (canWrite()) {
                                <a
                                    [class]="primaryClasses"
                                    routerLink="/personas/nueva"
                                    data-testid="empty-add-person"
                                    >{{ addLabel }}</a
                                >
                            }
                        </zx-empty-state>
                    }
                } @else {
                    <ul
                        class="zx-content-in m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        [attr.aria-label]="texts.region"
                    >
                        @for (item of page.data; track item.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)" data-testid="person-item">
                                <zx-person-row
                                    [contact]="item"
                                    [entry]="entryOf(item.id)"
                                    [summary]="summaryStatus()"
                                    [canWrite]="canWrite()"
                                    (acted)="onActed()"
                                />
                            </li>
                        }
                    </ul>
                    @if (page.totalPages > 1) {
                        <zx-pagination
                            [page]="page.page"
                            [totalPages]="page.totalPages"
                            [label]="texts.pagination"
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
export class PeopleListPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly auth = inject(AuthService);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private timer: ReturnType<typeof setTimeout> | null = null;

    protected readonly state = inject(PeopleListState);
    protected readonly overview = inject(PeopleOverview);
    protected readonly texts = PEOPLE_TEXTS.list;
    protected readonly addLabel = PEOPLE_TEXTS.addPerson;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly stateOptions: readonly ChipOption[] = [
        { value: "activas", label: PEOPLE_TEXTS.list.active },
        { value: "archivadas", label: PEOPLE_TEXTS.list.archived },
    ];
    protected readonly params = computed(() => parseListParams(this.query()));
    protected readonly canWrite = computed(() => canWritePeople(this.auth.role()));
    protected readonly searchText = signal(parseListParams(this.query()).search);
    protected readonly summaryStatus = computed<SummaryStatus>(() => {
        const status = this.overview.summary.state().status;
        if (status === "ready") {
            return "ready";
        }
        return status === "error" ? "failed" : "pending";
    });

    private seenRefreshes = this.overview.refreshes();

    constructor() {
        inject(DestroyRef).onDestroy(() => {
            this.cancelTimer();
        });
        effect(() => {
            const params = this.params();
            untracked(() => {
                this.state.load(params);
            });
        });
        effect(() => {
            const count = this.overview.refreshes();
            if (count !== this.seenRefreshes) {
                this.seenRefreshes = count;
                untracked(() => {
                    if (!this.state.people.loading()) {
                        this.state.load(this.params());
                    }
                });
            }
        });
        effect(() => {
            const search = this.params().search;
            untracked(() => {
                if (cleanSearch(this.searchText()) !== search) {
                    this.searchText.set(search);
                }
            });
        });
        effect(() => {
            const page = this.state.people.state();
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

    protected entryOf(contactId: string) {
        return summaryEntry(this.overview.summary.state().data, contactId);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected changeState(value: string): void {
        void this.navigate({ ...this.params(), state: value === "archivadas" ? "archivadas" : "activas", page: 1 });
    }

    protected onSearch(text: string): void {
        this.searchText.set(text);
        this.cancelTimer();
        this.timer = setTimeout(() => {
            this.timer = null;
            const search = cleanSearch(text);
            if (search !== this.params().search) {
                void this.navigate({ ...this.params(), search, page: 1 });
            }
        }, SEARCH_DELAY_MS);
    }

    protected clearSearch(): void {
        this.cancelTimer();
        this.searchText.set("");
        void this.navigate({ ...this.params(), search: "", page: 1 });
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    // Restaurar cambia el resumen y la lista: se piden de nuevo los dos bloques.
    protected onActed(): void {
        this.overview.load();
        this.state.load(this.params());
    }

    private cancelTimer(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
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
