import type { ElementRef } from "@angular/core";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
    type AnimationCallbackEvent,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ActiveGroup, canCreate, GroupsApi, type Group } from "@app/core/groups";
import {
    ErrorStateComponent,
    HeaderContext,
    leaveItem,
    modalLink,
    onModalOutcome,
    MovementsPagerComponent,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { GroupCardComponent } from "./group-card.component";
import { clampPage, parseGroupsParams, serializeGroupsParams } from "./groups-params";
import { GroupsSkeletonComponent } from "./groups-skeleton.component";
import { GROUP_TEXTS } from "./groups-texts";
import { HouseholdActivation } from "./household-activation.service";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const PAGE_SIZE = 20;
const MAX_STAGGER = 8;
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const NEW_GROUP = `inline-flex min-h-11 shrink-0 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full bg-primary font-label text-label-lg text-on-primary transition duration-state-change hover:opacity-95 ${FOCUS}`;
const JOIN = `inline-flex min-h-11 shrink-0 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition duration-state-change hover:bg-surface-container ${FOCUS}`;
const CHIP = `inline-flex min-h-11 shrink-0 items-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-md text-on-surface ${FOCUS}`;

interface GroupsData {
    groups: Group[];
    page: number;
    totalPages: number;
}

@Component({
    selector: "zx-groups-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ErrorStateComponent,
        GroupCardComponent,
        GroupsSkeletonComponent,
        MovementsPagerComponent,
        RouterLink,
        LimitNoticeComponent,
        CreateLinkComponent,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div
            class="mx-auto flex w-full flex-col gap-gutter-lg"
            [class]="empty() ? 'max-w-[77rem] md:gap-gutter-xl' : 'max-w-[69rem]'"
        >
            <section
                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:flex-row md:justify-between"
                [class]="
                    empty()
                        ? 'md:items-end md:rounded-none md:border-0 md:bg-transparent md:p-0'
                        : 'md:items-center md:p-gutter-xl'
                "
                data-testid="groups-opening"
            >
                <div class="flex flex-col gap-gutter-xs">
                    <span
                        class="font-label text-label-md uppercase tracking-wider text-on-surface-variant"
                        [class]="empty() ? 'md:hidden' : ''"
                        >{{ texts.listKicker }}</span
                    >
                    <h1 class="font-headline text-headline-lg text-on-surface text-balance max-md:sr-only">
                        {{ texts.listTitle }}
                    </h1>
                    <h2
                        class="font-headline text-display-lg-mobile text-on-surface text-balance md:hidden"
                        aria-hidden="true"
                    >
                        {{ texts.listTitle }}
                    </h2>
                    <p class="font-body text-body-md text-on-surface-variant text-pretty">
                        {{ texts.listSubtitle }}
                    </p>
                </div>
                <div class="flex flex-col gap-gutter-sm md:flex-row md:items-center md:self-center">
                    <a
                        [class]="joinClasses"
                        [routerLink]="joinLink"
                        [relativeTo]="null"
                        queryParamsHandling="preserve"
                        data-testid="join-group"
                    >
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">group_add</span>
                        <span>{{ texts.joinWithCode }}</span>
                    </a>
                    @if (canWrite()) {
                        <zx-create-link
                            [link]="newLink"
                            [linkClass]="newClasses + ' max-md:hidden ' + (empty() ? 'px-gutter-lg' : 'px-gutter-md')"
                            [blockedBy]="householdsLimit.blockedBy()"
                            testId="new-group"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                            <span>{{ texts.newGroup }}</span>
                        </zx-create-link>
                    }
                </div>
            </section>

            <zx-limit-notice [usage]="householdsLimit" />

            <section
                class="flex items-center gap-gutter-sm overflow-x-auto pb-1 md:hidden"
                [attr.aria-label]="texts.householdSectionsLabel"
            >
                <a [class]="chipClasses" routerLink="/gastos-grupo" data-testid="household-expenses">
                    <span class="material-symbols-outlined text-[18px] text-primary" aria-hidden="true"
                        >receipt_long</span
                    >
                    <span>{{ texts.householdSections.expenses }}</span>
                </a>
                <a [class]="chipClasses" routerLink="/balances" data-testid="household-balances">
                    <span class="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">balance</span>
                    <span>{{ texts.householdSections.balances }}</span>
                </a>
                <a [class]="chipClasses" routerLink="/liquidaciones" data-testid="household-settlements">
                    <span class="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">handshake</span>
                    <span>{{ texts.householdSections.settlements }}</span>
                </a>
            </section>

            <section
                class="flex flex-col gap-gutter-md"
                aria-labelledby="groups-list-heading"
                [attr.aria-busy]="data() === null && error() === null"
            >
                <h2 #heading id="groups-list-heading" tabindex="-1" class="sr-only focus:outline-none">
                    {{ texts.listRegion }}
                </h2>
                @if (error() !== null) {
                    <zx-error-state [error]="error()" (retry)="load()" />
                } @else if (data(); as page) {
                    @if (page.groups.length === 0) {
                        <div class="zx-content-in flex items-center justify-center py-gutter-lg flex-1">
                            <div
                                class="flex w-full max-w-lg flex-col items-center gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-xl text-center"
                                data-testid="groups-empty"
                            >
                                <div
                                    class="flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
                                    aria-hidden="true"
                                >
                                    <span class="material-symbols-outlined text-[24px]">groups</span>
                                </div>
                                <div class="flex flex-col gap-gutter-xs">
                                    <h2 class="font-headline text-headline-md text-on-surface text-balance">
                                        {{ texts.emptyTitle }}
                                    </h2>
                                    <p class="font-body text-body-md text-on-surface-variant text-pretty">
                                        {{ canWrite() ? texts.emptyMessage : texts.emptyReaderMessage }}
                                    </p>
                                </div>
                                @if (canWrite()) {
                                    <zx-create-link
                                        [link]="newLink"
                                        [linkClass]="newClasses + ' px-gutter-lg'"
                                        [blockedBy]="householdsLimit.blockedBy()"
                                        testId="new-group-empty"
                                    >
                                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                            >add</span
                                        >
                                        <span>{{ texts.newGroup }}</span>
                                    </zx-create-link>
                                }
                                <a
                                    [class]="joinClasses + ' max-md:w-full'"
                                    [routerLink]="joinLink"
                                    [relativeTo]="null"
                                    queryParamsHandling="preserve"
                                    data-testid="join-group-empty"
                                >
                                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                        >group_add</span
                                    >
                                    <span>{{ texts.joinWithCode }}</span>
                                </a>
                            </div>
                        </div>
                    } @else {
                        <ul
                            class="zx-content-in m-0 grid list-none grid-cols-1 items-stretch gap-gutter-md p-0 md:grid-cols-2 lg:grid-cols-3"
                            [attr.aria-label]="texts.listRegion"
                        >
                            @for (group of page.groups; track group.id; let index = $index) {
                                <li
                                    class="zx-item-in min-w-0"
                                    [style.--zx-index]="stagger(index)"
                                    (animate.leave)="leave($event)"
                                >
                                    <zx-group-card
                                        [group]="group"
                                        [isActive]="group.id === active.activeId()"
                                        (activate)="activation.activate($event)"
                                    />
                                </li>
                            }
                        </ul>
                        @if (page.totalPages > 1) {
                            <div class="flex justify-end" data-testid="groups-pager">
                                <zx-movements-pager
                                    [page]="page.page"
                                    [totalPages]="page.totalPages"
                                    (pageChange)="goToPage($event)"
                                />
                            </div>
                        }
                    }
                } @else {
                    <zx-groups-skeleton kind="list" />
                }
            </section>
        </div>
    `,
})
export class GroupsListPageComponent {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");
    private attempt = 0;
    private focusOnArrival = false;

    private readonly headerContext = inject(HeaderContext);

    protected readonly active = inject(ActiveGroup);
    protected readonly activation = inject(HouseholdActivation);
    protected readonly texts = GROUP_TEXTS;
    protected readonly newClasses = NEW_GROUP;
    protected readonly newLink = modalLink("grupo", "nuevo");
    protected readonly joinClasses = JOIN;
    protected readonly joinLink = modalLink("unirme");
    protected readonly chipClasses = CHIP;
    protected readonly data = signal<GroupsData | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly canWrite = computed(() => canCreate(this.auth.role()));
    protected readonly empty = computed(() => this.data()?.groups.length === 0);
    private readonly requestedPage = computed(() => parseGroupsParams(this.query()).page);

    protected readonly householdsLimit = limitUsage({
        resources: ["households"],
        enabled: () => this.canWrite(),
    });

    constructor() {
        effect((onCleanup) => {
            const canWrite = this.canWrite();
            onCleanup(
                this.headerContext.connect({
                    title: GROUP_TEXTS.shellTitle,
                    ...(canWrite
                        ? {
                              action: {
                                  label: GROUP_TEXTS.newGroup,
                                  icon: "add",
                                  link: this.newLink,
                                  blockedBy: this.householdsLimit.blockedBy() ?? undefined,
                              },
                          }
                        : {}),
                }),
            );
        });
        onModalOutcome(["group-saved"], () => {
            void this.fetch(this.requestedPage(), true);
        });
        effect(() => {
            const page = this.requestedPage();
            untracked(() => void this.fetch(page));
        });
        let seen = this.active.lastDropped()?.seq ?? 0;
        effect(() => {
            const dropped = this.active.lastDropped();
            untracked(() => {
                if (dropped !== null && dropped.seq !== seen) {
                    seen = dropped.seq;
                    this.data.update((page) =>
                        page === null
                            ? page
                            : { ...page, groups: page.groups.filter((group) => group.id !== dropped.id) },
                    );
                }
            });
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected load(): void {
        void this.fetch(this.requestedPage());
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeGroupsParams({ page }),
            queryParamsHandling: "merge",
        });
    }

    private async fetch(page: number, silent = false): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        if (!silent) {
            this.data.set(null);
        }
        try {
            const result = await firstValueFrom(this.api.list(page, PAGE_SIZE, "name", "asc"));
            if (current !== this.attempt) {
                return;
            }
            const target = clampPage(page, result.totalPages);
            if (target !== page) {
                await this.router.navigate([], {
                    relativeTo: this.route,
                    queryParams: serializeGroupsParams({ page: target }),
                    queryParamsHandling: "merge",
                    replaceUrl: true,
                });
                return;
            }
            this.data.set({ groups: result.data, page: result.page, totalPages: result.totalPages });
            if (this.focusOnArrival) {
                this.focusOnArrival = false;
                queueMicrotask(() => {
                    this.heading().nativeElement.focus();
                });
            }
        } catch (error) {
            if (current === this.attempt) {
                this.error.set(error);
                this.focusOnArrival = false;
            }
        }
    }
}
