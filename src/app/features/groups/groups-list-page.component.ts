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
import { ActiveGroup, canCreate, GroupsApi, MemberDirectory, type Group } from "@app/core/groups";
import {
    buttonClasses,
    EmptyStateComponent,
    ErrorStateComponent,
    leaveItem,
    PageHeaderComponent,
    PaginationComponent,
    SkeletonComponent,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { GroupCardComponent } from "./group-card.component";
import { clampPage, parseGroupsParams, serializeGroupsParams } from "./groups-params";
import { GROUP_TEXTS } from "./groups-texts";

const PAGE_SIZE = 20;
const MAX_STAGGER = 8;

interface GroupsData {
    groups: Group[];
    page: number;
    totalPages: number;
}

@Component({
    selector: "zx-groups-list-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        EmptyStateComponent,
        ErrorStateComponent,
        GroupCardComponent,
        PageHeaderComponent,
        PaginationComponent,
        RouterLink,
        SkeletonComponent,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <zx-page-header [title]="texts.listTitle" [subtitle]="texts.listSubtitle">
            @if (canWrite()) {
                <a zxPageActions [class]="newClasses" routerLink="/grupo/nuevo">
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                    {{ texts.newGroup }}
                </a>
            }
        </zx-page-header>

        <section aria-labelledby="groups-list-heading" [attr.aria-busy]="data() === null && error() === null">
            <h2 #heading id="groups-list-heading" tabindex="-1" class="sr-only focus:outline-none">
                {{ texts.listRegion }}
            </h2>
            @if (error() !== null) {
                <zx-error-state [error]="error()" (retry)="load()" />
            } @else if (data(); as page) {
                @if (page.groups.length === 0) {
                    <zx-empty-state
                        icon="family_restroom"
                        [title]="texts.emptyTitle"
                        [message]="canWrite() ? texts.emptyMessage : texts.emptyReaderMessage"
                    >
                        @if (canWrite()) {
                            <a [class]="newClasses" routerLink="/grupo/nuevo">
                                <span class="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
                                {{ texts.newGroup }}
                            </a>
                        }
                    </zx-empty-state>
                } @else {
                    <ul
                        class="zx-content-in m-0 grid list-none grid-cols-1 items-stretch gap-gutter-md p-0 lg:grid-cols-2"
                        [attr.aria-label]="texts.listRegion"
                    >
                        @for (group of page.groups; track group.id; let index = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(index)" (animate.leave)="leave($event)">
                                <zx-group-card
                                    [group]="group"
                                    [isActive]="group.id === active.activeId()"
                                    [roster]="directory.rosterOf(group.id)"
                                    [isSystemAdmin]="isSystemAdmin()"
                                    (activate)="active.select($event.id)"
                                />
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
                <zx-skeleton kind="card" [rows]="3" />
            }
        </section>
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

    protected readonly active = inject(ActiveGroup);
    protected readonly directory = inject(MemberDirectory);
    protected readonly texts = GROUP_TEXTS;
    protected readonly newClasses = buttonClasses("primary");
    protected readonly data = signal<GroupsData | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly canWrite = computed(() => canCreate(this.auth.role()));
    protected readonly isSystemAdmin = computed(() => this.auth.role() === "HOUSEHOLD_ADMIN");
    private readonly requestedPage = computed(() => parseGroupsParams(this.query()).page);

    constructor() {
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

    private async fetch(page: number): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        this.data.set(null);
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
            this.directory.requestRosters(result.data.map((group) => group.id));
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
