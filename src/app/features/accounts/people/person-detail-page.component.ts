import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    signal,
    untracked,
    viewChildren,
} from "@angular/core";
import type { ElementRef } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { isUuid } from "@app/core/groups";
import { LIVE_ANY, liveRefresh } from "@app/core/realtime";
import {
    AvatarComponent,
    BadgeComponent,
    Block,
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    formatMoney,
    HeaderContext,
    MoneyPipe,
    SkeletonComponent,
    ValueFlashDirective,
    modalLink,
    onModalOutcome,
    MovementsPagerComponent,
} from "@app/shared";
import { DebtRowComponent } from "./debt-row.component";
import { PeopleApi } from "./people-api.service";
import {
    archiveAvailability,
    canWritePeople,
    deleteAvailability,
    summaryEntry,
    type Contact,
    type DebtSummary,
    type PersonalDebtPage,
} from "./people-model";
import {
    clampPage,
    DEBT_STATE_STATUS,
    cleanSearch,
    parseContactDebtParams,
    serializeContactDebtParams,
    type ContactDebtParams,
} from "./people-params";
import { PEOPLE_TEXTS } from "./people-texts";
import { ARCHIVE_REASON_ID, PersonActionsComponent, type PersonActed } from "./person-actions.component";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const BACK_LINK =
    "inline-flex min-h-10 w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const TEXT_LINK =
    "font-label text-body-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const PILL =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100";
const PRIMARY = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;
const OUTLINE = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
const CARD = "rounded-lg border border-outline-variant bg-surface";
const LABEL = "m-0 font-label text-label-md font-normal text-on-surface-variant";
const MAX_STAGGER = 8;
const SEARCH_DELAY_MS = 300;
const CHIP =
    "min-h-11 rounded-full px-gutter-md font-label text-label-md transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-10";
const CHIP_ACTIVE = "bg-primary-container text-on-primary-container";
const CHIP_IDLE = "border border-outline-variant bg-surface text-on-surface-variant hover:text-on-surface";
const SEARCH =
    "min-h-11 w-full rounded border border-outline-variant bg-surface-container-low pl-10 pr-gutter-md font-body text-body-md text-on-surface placeholder:text-outline hover:border-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary transition-colors duration-state-change";

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

@Component({
    selector: "zx-person-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        BadgeComponent,
        DebtRowComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MoneyPipe,
        MovementsPagerComponent,
        PersonActionsComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
        LimitNoticeComponent,
        CreateLinkComponent,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo (`max-w-6xl`) que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <div class="max-md:hidden">
                <a [class]="backClasses" routerLink="/contactos" data-testid="back-to-people">
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>{{ texts.back }}</span>
                </a>
            </div>

            @if (missing()) {
                <zx-error-state
                    icon="search_off"
                    [title]="texts.notFoundTitle"
                    [message]="texts.notFoundMessage"
                    [retryable]="false"
                >
                    <a [class]="secondaryClasses" routerLink="/contactos">{{ texts.goToPeople }}</a>
                </zx-error-state>
            } @else if (person.state().status === "error") {
                <zx-error-state [error]="person.state().error" (retry)="loadPerson()" />
            } @else if (person.state().data; as contact) {
                <section
                    [class]="card + ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg sm:p-gutter-xl'"
                    data-testid="person-opening"
                >
                    <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                        <div class="flex min-w-0 items-center gap-gutter-md">
                            <zx-avatar size="hero" tone="container" [name]="contact.name" />
                            <div class="flex min-w-0 flex-col gap-0.5">
                                <h1
                                    class="m-0 font-headline text-headline-lg text-balance text-on-surface [overflow-wrap:anywhere]"
                                >
                                    {{ contact.name }}
                                </h1>
                                @if (contact.email; as email) {
                                    <span
                                        class="font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
                                        data-testid="person-email"
                                        >{{ email }}</span
                                    >
                                }
                                @if (contact.archived) {
                                    <zx-badge
                                        class="mt-1"
                                        icon="inventory_2"
                                        [compact]="true"
                                        data-testid="archived-badge"
                                        >{{ listTexts.archivedBadge }}</zx-badge
                                    >
                                }
                            </div>
                        </div>
                        @if (canWrite()) {
                            <div
                                class="flex shrink-0 flex-wrap items-center gap-gutter-sm"
                                role="group"
                                [attr.aria-label]="texts.actions"
                            >
                                @if (!contact.archived) {
                                    <zx-create-link
                                        [link]="debtLink(contact.id)"
                                        [linkClass]="primaryClasses"
                                        [blockedBy]="debtsLimit.blockedBy()"
                                        testId="register-debt"
                                    >
                                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                            >add</span
                                        >
                                        <span>{{ registerLabel }}</span>
                                    </zx-create-link>
                                    <a
                                        [class]="outlineClasses"
                                        [routerLink]="editLink(contact.id)"
                                        [relativeTo]="null"
                                        queryParamsHandling="preserve"
                                        data-testid="edit-person"
                                        >{{ texts.edit }}</a
                                    >
                                }
                                <zx-person-actions
                                    [contact]="contact"
                                    [entry]="entry()"
                                    [totalDebts]="totalDebts()"
                                    (acted)="onActed($event)"
                                />
                            </div>
                        }
                    </div>
                    @if (!contact.archived) {
                        <zx-limit-notice [usage]="debtsLimit" />
                    }
                    @if (canWrite() && !contact.archived && (blockedCount() > 0 || history())) {
                        <div class="flex flex-col gap-1 border-t border-outline-variant pt-gutter-sm">
                            @if (blockedCount() > 0) {
                                <span
                                    class="font-label text-label-sm text-on-surface-variant"
                                    [id]="reasonId"
                                    data-testid="archive-reason"
                                    >{{ actionTexts.archiveBlocked(blockedCount()) }}</span
                                >
                            }
                            @if (history()) {
                                <span
                                    class="font-label text-label-sm text-on-surface-variant"
                                    data-testid="delete-reason"
                                    >{{ actionTexts.history }}</span
                                >
                            }
                        </div>
                    }
                </section>

                <section
                    [class]="card + ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg'"
                    style="--zx-index: 1"
                    [attr.aria-label]="texts.summaryRegion"
                    [attr.aria-busy]="summary.state().status === 'loading'"
                >
                    @if (summary.state().status === "error") {
                        <zx-error-state
                            [compact]="true"
                            [error]="summary.state().error"
                            [message]="texts.summaryFailed"
                            (retry)="loadSummary()"
                        />
                    } @else if (summary.state().data) {
                        @if (entry(); as owed) {
                            <div class="zx-content-in flex flex-col gap-gutter-md">
                                <div class="flex flex-col gap-1">
                                    <h2 id="owes-heading" [class]="label">{{ texts.owesTitle }}</h2>
                                    <span
                                        class="w-fit max-w-full rounded-sm font-mono text-headline-md font-medium tabular-nums text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="owes-total"
                                        [zxValueFlash]="owed.remainingInCents"
                                        >{{ owed.remainingInCents | zxMoney }}</span
                                    >
                                    <span
                                        class="font-label text-label-md tabular-nums text-on-surface-variant"
                                        data-testid="owes-count"
                                        >{{ summaryTexts.openDebts(owed.count) }}</span
                                    >
                                    @if (owed.dueNowInCents !== owed.remainingInCents) {
                                        <span
                                            class="font-label text-label-md text-on-surface-variant"
                                            data-testid="owes-due-now"
                                            >{{ summaryTexts.dueNow(money(owed.dueNowInCents)) }}</span
                                        >
                                    }
                                </div>
                                <div class="flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-sm">
                                    <h3 [class]="label">{{ texts.byAccount }}</h3>
                                    <ul class="m-0 flex list-none flex-col gap-gutter-xs p-0" data-testid="by-account">
                                        @for (account of owed.byAccount; track account.accountId) {
                                            <li class="flex items-center justify-between gap-gutter-md">
                                                <a
                                                    [class]="textLink + ' min-w-0 [overflow-wrap:anywhere]'"
                                                    [routerLink]="['/cuentas', account.accountId]"
                                                    >{{ account.accountName }}</a
                                                >
                                                <span class="font-mono text-body-md tabular-nums text-on-surface">{{
                                                    account.remainingInCents | zxMoney
                                                }}</span>
                                            </li>
                                        }
                                    </ul>
                                </div>
                            </div>
                        } @else {
                            <div class="flex flex-col gap-1">
                                <h2 id="owes-heading" [class]="label">{{ texts.owesTitle }}</h2>
                                <p class="m-0 text-body-md text-on-surface-variant" data-testid="owes-nothing">
                                    {{ texts.owesNothing }}
                                </p>
                            </div>
                        }
                    } @else {
                        <zx-skeleton kind="card" [rows]="2" />
                    }
                </section>

                <section
                    [class]="card + ' zx-item-in flex flex-col gap-gutter-md p-gutter-lg'"
                    style="--zx-index: 2"
                    [attr.aria-label]="texts.debtsTitle"
                    [attr.aria-busy]="debts.state().status === 'loading'"
                >
                    <h2 id="person-debts-heading" class="m-0 font-headline text-title-lg text-on-surface">
                        {{ texts.debtsTitle }}
                    </h2>
                    <div
                        class="flex flex-wrap items-center gap-gutter-xs"
                        role="group"
                        [attr.aria-label]="texts.debtStatesLabel"
                    >
                        @for (option of stateOptions; track option.value) {
                            <button
                                #chip
                                type="button"
                                [class]="chipClasses(option.value)"
                                [attr.aria-pressed]="option.value === params().state ? 'true' : 'false'"
                                [attr.data-testid]="'debt-state-' + option.value"
                                (click)="changeState(option.value)"
                                (keydown)="onChipKey($event, option.value)"
                            >
                                {{ option.label }}
                            </button>
                        }
                    </div>
                    <div class="flex flex-col gap-1">
                        <label for="debt-search" class="font-label text-label-md text-on-surface">{{
                            texts.debtSearchLabel
                        }}</label>
                        <div class="relative flex items-center">
                            <span
                                class="material-symbols-outlined pointer-events-none absolute left-gutter-md text-[18px] text-on-surface-variant"
                                aria-hidden="true"
                                >search</span
                            >
                            <input
                                id="debt-search"
                                type="search"
                                autocomplete="off"
                                aria-describedby="debt-search-hint"
                                [class]="searchClasses"
                                [attr.placeholder]="texts.debtSearchPlaceholder"
                                [value]="searchText()"
                                (input)="onSearch($any($event.target).value)"
                            />
                        </div>
                        <span id="debt-search-hint" class="font-label text-label-sm text-on-surface-variant">{{
                            texts.debtSearchHint
                        }}</span>
                    </div>
                    @if (debts.state().status === "error") {
                        <zx-error-state
                            [compact]="true"
                            [error]="debts.state().error"
                            [message]="texts.debtsFailed"
                            (retry)="loadDebts()"
                        />
                    } @else if (debts.state().data; as list) {
                        @if (visible().length === 0) {
                            @if (filtered()) {
                                <div class="flex flex-col items-center gap-gutter-sm py-gutter-lg">
                                    <p
                                        class="m-0 text-center font-body text-body-md text-on-surface-variant"
                                        data-testid="debts-empty-filtered"
                                    >
                                        {{ texts.debtsEmptyFiltered }}
                                    </p>
                                    <button
                                        type="button"
                                        class="inline-flex min-h-11 items-center rounded px-gutter-sm font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                                        data-testid="clear-debt-filters"
                                        (click)="clearFilters()"
                                    >
                                        {{ texts.clearFilters }}
                                    </button>
                                </div>
                            } @else {
                                <zx-empty-state
                                    icon="request_quote"
                                    [title]="texts.debtsEmptyTitle"
                                    [message]="texts.debtsEmptyMessage"
                                />
                            }
                        } @else {
                            <ul
                                class="zx-content-in m-0 flex list-none flex-col gap-gutter-md p-0"
                                [attr.aria-label]="texts.debtsRegion"
                            >
                                @for (item of visible(); track item.id; let index = $index) {
                                    <li class="zx-item-in min-w-0" [style.--zx-index]="stagger(index)">
                                        <zx-personal-debt-row [debt]="item" [showPerson]="false" variant="card" />
                                    </li>
                                }
                            </ul>
                            @if (list.totalPages > 1) {
                                <div class="flex justify-end" data-testid="debts-pager">
                                    <zx-movements-pager
                                        [page]="list.page"
                                        [totalPages]="list.totalPages"
                                        (pageChange)="goToPage($event)"
                                    />
                                </div>
                            }
                        }
                    } @else {
                        <zx-skeleton kind="list" [rows]="3" />
                    }
                </section>
            }
        </div>
    `,
})
export class PersonDetailPageComponent {
    protected readonly debtLink = (id: string) => modalLink("deuda-personal", "nueva", { persona: id });
    protected readonly editLink = (id: string) => modalLink("contacto", id, "editar");
    private readonly api = inject(PeopleApi);
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly personId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private readonly route = inject(ActivatedRoute);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private timer: ReturnType<typeof setTimeout> | null = null;

    private readonly headerContext = inject(HeaderContext);

    protected readonly texts = PEOPLE_TEXTS.detail;
    protected readonly actionTexts = PEOPLE_TEXTS.actions;
    protected readonly reasonId = ARCHIVE_REASON_ID;
    protected readonly card = CARD;
    protected readonly label = LABEL;
    protected readonly outlineClasses = OUTLINE;
    protected readonly listTexts = PEOPLE_TEXTS.list;
    protected readonly summaryTexts = PEOPLE_TEXTS.summary;
    protected readonly registerLabel = PEOPLE_TEXTS.registerDebt;
    protected readonly backClasses = BACK_LINK;
    protected readonly textLink = TEXT_LINK;
    protected readonly primaryClasses = PRIMARY;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly invalidId = !isUuid(this.personId);
    protected readonly searchClasses = SEARCH;
    protected readonly params = computed(() => parseContactDebtParams(this.query()));
    private readonly debtsKey = computed(() => `${this.params().state}|${String(this.params().page)}`);
    protected readonly searchText = signal(parseContactDebtParams(this.query()).search);
    protected readonly stateOptions = (["todas", "activas", "cobradas", "anuladas"] as const).map((value) => ({
        value,
        label: PEOPLE_TEXTS.detail.debtStates[value],
    }));
    private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>("chip");
    protected readonly filtered = computed(() => this.params().state !== "todas" || this.params().search !== "");
    // La búsqueda no tiene parámetro en el servidor: filtra solo las deudas de la página cargada.
    protected readonly visible = computed(() => {
        const data = this.debts.state().data?.data ?? [];
        const needle = plain(this.params().search);
        return needle === "" ? data : data.filter((debt) => plain(debt.concept).includes(needle));
    });
    protected readonly person = new Block<Contact>();
    protected readonly summary = new Block<DebtSummary>();
    protected readonly debts = new Block<PersonalDebtPage>();
    private readonly allDebts = new Block<PersonalDebtPage>();
    protected readonly canWrite = computed(() => canWritePeople(this.auth.role()));
    protected readonly missing = computed(() => {
        const error = this.person.state().error;
        return this.invalidId || (error instanceof ApiError && error.status === 404);
    });
    protected readonly blockedCount = computed(() => {
        const availability = archiveAvailability(this.entry());
        return availability.allowed ? 0 : availability.openDebts;
    });
    protected readonly history = computed(() => deleteAvailability(this.totalDebts()) === "history");
    protected readonly entry = computed(() => summaryEntry(this.summary.state().data, this.personId));
    // «Eliminar» se decide con el total sin filtrar: con un filtro de estado se pide aparte (limit 1).
    protected readonly totalDebts = computed(() => {
        const state = this.params().state === "todas" ? this.debts.state() : this.allDebts.state();
        return state.status === "ready" ? (state.data?.total ?? null) : null;
    });

    protected readonly debtsLimit = limitUsage({
        resources: ["personal_debts"],
        enabled: () => this.canWrite(),
    });

    constructor() {
        effect((onCleanup) => {
            onCleanup(
                this.headerContext.connect({
                    title: PEOPLE_TEXTS.detail.shellTitle,
                    backLabel: PEOPLE_TEXTS.detail.back,
                    backLink: "/contactos",
                }),
            );
        });
        inject(DestroyRef).onDestroy(() => {
            this.cancelTimer();
        });
        if (!this.invalidId) {
            this.loadPerson();
            this.loadSummary();
            effect(() => {
                this.debtsKey();
                untracked(() => {
                    this.loadDebts();
                    if (this.params().state !== "todas") {
                        this.loadTotal();
                    }
                });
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
                const page = this.debts.state();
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
            liveRefresh({
                kinds: ["installment"],
                scope: () => LIVE_ANY,
                reload: () => {
                    this.refreshSilently();
                },
            });
            onModalOutcome(["contact-saved", "personal-debt-saved"], () => {
                this.refreshSilently();
            });
        }
    }

    protected loadAll(): void {
        this.loadPerson();
        this.loadSummary();
        this.loadDebts();
        if (this.params().state !== "todas") {
            this.loadTotal();
        }
    }

    protected loadPerson(): void {
        this.person.load(this.api.contact(this.personId));
    }

    protected loadSummary(): void {
        this.summary.load(this.api.summary());
    }

    protected loadDebts(): void {
        this.debts.load(this.api.debts(this.debtsQuery()));
    }

    private loadTotal(): void {
        this.allDebts.load(this.api.debts({ contactId: this.personId, page: 1, limit: 1 }));
    }

    private debtsQuery() {
        const { state, page } = this.params();
        const estado = DEBT_STATE_STATUS[state];
        return { contactId: this.personId, page, ...(estado ? { estado } : {}) };
    }

    protected goToPage(page: number): void {
        void this.navigate({ ...this.params(), page });
    }

    protected changeState(state: ContactDebtParams["state"]): void {
        void this.navigate({ ...this.params(), state, page: 1 });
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
                void this.navigate({ ...this.params(), search });
            }
        }, SEARCH_DELAY_MS);
    }

    protected clearFilters(): void {
        this.cancelTimer();
        this.searchText.set("");
        void this.navigate({ state: "todas", search: "", page: 1 });
    }

    private cancelTimer(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }

    private navigate(params: ContactDebtParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeContactDebtParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected onActed(kind: PersonActed): void {
        if (kind === "deleted") {
            void this.router.navigate(["/contactos"]);
            return;
        }
        this.loadAll();
    }

    private refreshSilently(): void {
        if (this.person.state().status === "ready") {
            this.person.refresh(this.api.contact(this.personId));
        }
        if (this.summary.state().status === "ready") {
            this.summary.refresh(this.api.summary());
        }
        if (this.debts.state().status === "ready") {
            this.debts.refresh(this.api.debts(this.debtsQuery()));
        }
    }
}
