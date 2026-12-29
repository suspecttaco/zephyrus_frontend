import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChildren,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { AuthService } from "@app/core/auth";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    modalLink,
    MovementsPagerComponent,
} from "@app/shared";
import { canWritePeople, summaryEntry } from "./people-model";
import { PeopleOverview } from "./people-overview.service";
import { PeopleDebtsSkeletonComponent } from "./people-debts-skeleton.component";
import { PeopleListState } from "./people-list-state.service";
import { clampPage, cleanSearch, parseListParams, serializeListParams, type ListParams } from "./people-params";
import { PEOPLE_TEXTS } from "./people-texts";
import { PersonRowComponent, type SummaryStatus } from "./person-row.component";
import { limitUsage } from "@app/core/limits/limit-usage";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const MAX_STAGGER = 8;
const SEARCH_DELAY_MS = 300;
const CHIP =
    "min-h-11 rounded-full px-gutter-md font-label text-label-md transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-10";
const CHIP_ACTIVE = "bg-primary-container text-on-primary-container";
const CHIP_IDLE = "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface";
const SEARCH =
    "min-h-11 w-full rounded border border-outline-variant bg-surface-container-low pl-10 pr-gutter-md font-body text-body-md text-on-surface placeholder:text-outline hover:border-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary transition-colors duration-state-change";

@Component({
    selector: "zx-people-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        PeopleDebtsSkeletonComponent,
        PersonRowComponent,
        CreateLinkComponent,
    ],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            [attr.aria-label]="texts.title"
            [attr.aria-busy]="state.people.state().status === 'loading'"
        >
            <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                <h2 id="people-list-heading" class="font-headline text-title-lg text-on-surface">{{ texts.title }}</h2>
                <div
                    class="flex flex-wrap items-center gap-gutter-xs"
                    role="group"
                    [attr.aria-label]="texts.stateLabel"
                >
                    @for (option of stateOptions; track option.value) {
                        <button
                            #chip
                            type="button"
                            [class]="chipClasses(option.value)"
                            [attr.aria-pressed]="option.value === params().state ? 'true' : 'false'"
                            [attr.data-testid]="'state-' + option.value"
                            (click)="changeState(option.value)"
                            (keydown)="onChipKey($event, option.value)"
                        >
                            {{ option.label }}
                        </button>
                    }
                </div>
            </div>
            <div class="flex flex-col gap-1">
                <label for="contact-search" class="font-label text-label-md text-on-surface">{{
                    texts.searchLabel
                }}</label>
                <div class="relative flex items-center">
                    <span
                        class="material-symbols-outlined pointer-events-none absolute left-gutter-md text-[18px] text-on-surface-variant"
                        aria-hidden="true"
                        >search</span
                    >
                    <input
                        id="contact-search"
                        type="search"
                        autocomplete="off"
                        aria-describedby="contact-search-hint"
                        [class]="searchClasses"
                        [attr.placeholder]="texts.searchPlaceholder"
                        [value]="searchText()"
                        (input)="onSearch($any($event.target).value)"
                    />
                </div>
                <span id="contact-search-hint" class="font-label text-label-sm text-on-surface-variant">{{
                    texts.searchHint
                }}</span>
            </div>
            @if (state.people.state().status === "error") {
                <zx-error-state [compact]="true" [error]="state.people.state().error" (retry)="state.load(params())" />
            } @else if (state.people.state().data; as page) {
                @if (page.data.length === 0) {
                    @if (filtered()) {
                        <div class="flex flex-col items-center gap-gutter-sm py-gutter-lg">
                            <p
                                class="m-0 text-center font-body text-body-md text-on-surface-variant"
                                data-testid="people-empty"
                            >
                                {{ texts.emptyFiltered }}
                            </p>
                            @if (params().search !== "") {
                                <button
                                    type="button"
                                    class="inline-flex min-h-11 items-center rounded px-gutter-sm font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                                    data-testid="clear-search"
                                    (click)="clearSearch()"
                                >
                                    {{ texts.clearSearch }}
                                </button>
                            }
                        </div>
                    } @else {
                        <zx-empty-state icon="group" [title]="texts.emptyTitle" [message]="texts.emptyMessage">
                            @if (canWrite()) {
                                <zx-create-link
                                    [link]="contactLink"
                                    [linkClass]="primaryClasses"
                                    [blockedBy]="contactsLimit.blockedBy()"
                                    testId="empty-add-person"
                                    >{{ addLabel }}</zx-create-link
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
                            <li
                                class="zx-item-in min-w-0"
                                [style.--zx-index]="stagger(index)"
                                data-testid="person-item"
                            >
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
                        <div class="flex justify-end" data-testid="people-pager">
                            <zx-movements-pager
                                [page]="page.page"
                                [totalPages]="page.totalPages"
                                (pageChange)="goToPage($event)"
                            />
                        </div>
                    }
                }
            } @else {
                <zx-people-debts-skeleton kind="rows" />
            }
        </section>
    `,
})
export class PeopleListPageComponent {
    protected readonly contactLink = modalLink("contacto", "nuevo");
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
    protected readonly searchClasses = SEARCH;
    protected readonly stateOptions: readonly { value: "activas" | "archivadas"; label: string }[] = [
        { value: "activas", label: PEOPLE_TEXTS.list.active },
        { value: "archivadas", label: PEOPLE_TEXTS.list.archived },
    ];
    private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>("chip");
    protected readonly filtered = computed(() => this.params().search !== "" || this.params().state === "archivadas");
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

    protected readonly contactsLimit = limitUsage({
        noticeId: "limit-notice-contacts",
        resources: ["contacts_total", "contacts_active"],
        enabled: () => this.canWrite(),
    });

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

    protected changeState(value: "activas" | "archivadas"): void {
        void this.navigate({ ...this.params(), state: value, page: 1 });
    }

    protected chipClasses(value: string): string {
        return `${CHIP} ${value === this.params().state ? CHIP_ACTIVE : CHIP_IDLE}`;
    }

    protected onChipKey(event: KeyboardEvent, current: string): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const count = this.stateOptions.length;
        const index = this.stateOptions.findIndex((option) => option.value === current);
        this.chips()[(index + step + count) % count].nativeElement.focus();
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
