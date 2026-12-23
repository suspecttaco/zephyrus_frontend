import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import {
    AlertComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    SegmentedControlComponent,
    SkeletonComponent,
    buttonClasses,
    type SegmentedOption,
} from "@app/shared";
// El paginador de las listas rediseñadas aún vive en `accounts`; subirlo a `shared/` es un cambio aparte.
// eslint-disable-next-line no-restricted-imports
import { MovementsPagerComponent } from "../../accounts/movements/movements-pager.component";
import { injectDesktop } from "../admin-dialog";
import { ADMIN_TEXTS } from "../admin-texts";
import { PILL_BUTTON } from "../admin-ui";
import { RoleDialogService } from "./role-dialog.component";
import { RoleMutations } from "./role-mutations.service";
import { UserRowComponent } from "./user-row.component";
import type { UserRecord } from "./users-model";
import {
    SORT_BY,
    clampPage,
    defaultDir,
    parseUsersParams,
    serializeUsersParams,
    type SortDir,
    type UsersParams,
    type UsersSort,
} from "./users-params";
import { UsersState } from "./users-state.service";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-users-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        SegmentedControlComponent,
        SkeletonComponent,
        UserRowComponent,
    ],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <section
            class="flex flex-col gap-gutter-md"
            aria-labelledby="users-heading"
            [attr.aria-busy]="state.list.loading()"
        >
            <div class="flex flex-col justify-between gap-gutter-sm sm:flex-row sm:items-center">
                <div class="flex flex-wrap items-baseline gap-gutter-sm">
                    <h2
                        #heading
                        id="users-heading"
                        tabindex="-1"
                        class="m-0 font-label text-title-md text-on-surface focus:outline-none"
                    >
                        {{ texts.heading }}
                    </h2>
                    @if (page(); as current) {
                        <span
                            class="font-label text-label-md tabular-nums text-on-surface-variant"
                            data-testid="users-total"
                            >{{ texts.total(current.total) }}</span
                        >
                    }
                </div>
                <button
                    type="button"
                    data-testid="refresh"
                    class="self-start sm:self-auto"
                    [class]="pill"
                    [attr.aria-busy]="state.list.loading() || state.list.reloading() ? 'true' : null"
                    (click)="state.reload()"
                >
                    <span
                        class="material-symbols-outlined text-[16px]"
                        [class.animate-spin]="state.list.loading() || state.list.reloading()"
                        [class.motion-reduce:animate-none]="state.list.loading() || state.list.reloading()"
                        aria-hidden="true"
                        >refresh</span
                    >
                    <span>{{ admin.refresh }}</span>
                </button>
            </div>

            <div class="flex flex-col gap-gutter-xs">
                <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <zx-segmented-control
                        size="md"
                        [boxed]="true"
                        [label]="texts.sortLabel"
                        [options]="sortOptions"
                        [value]="params().sort"
                        (valueChange)="changeSort($event)"
                    />
                    <button
                        type="button"
                        data-testid="sort-direction"
                        [class]="pill"
                        [attr.aria-label]="texts.dirLabel + ': ' + directionLabel()"
                        (click)="toggleDirection()"
                    >
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">{{
                            params().dir === "asc" ? "arrow_upward" : "arrow_downward"
                        }}</span>
                        <span>{{ directionLabel() }}</span>
                    </button>
                </div>
                <p class="m-0 font-label text-label-sm text-on-surface-variant" data-testid="search-note">
                    {{ texts.searchNote }}
                </p>
            </div>

            @if (state.list.state().status === "error") {
                <zx-error-state [error]="state.list.state().error" (retry)="state.reload()" />
            } @else if (page(); as current) {
                @if (state.list.reloadFailed()) {
                    <zx-alert variant="warning" icon="sync_problem" data-testid="reload-failed">
                        <span class="flex flex-wrap items-center gap-gutter-sm">
                            {{ texts.reloadFailed }}
                            <button type="button" [class]="secondaryClasses" (click)="state.reload()">
                                {{ admin.retry }}
                            </button>
                        </span>
                    </zx-alert>
                }
                @if (current.data.length === 0) {
                    <zx-empty-state icon="group" [title]="texts.emptyTitle" [message]="texts.emptyMessage" />
                } @else {
                    @if (desktop()) {
                        <div class="zx-content-in overflow-x-auto rounded-lg border border-outline-variant bg-surface">
                            <table class="w-full border-collapse text-left" data-testid="users-table">
                                <caption class="sr-only">
                                    {{
                                        texts.listRegion
                                    }}
                                </caption>
                                <thead>
                                    <tr
                                        class="border-b border-outline-variant bg-surface-container-low font-label text-label-md text-on-surface-variant"
                                    >
                                        <th scope="col" class="px-gutter-md py-gutter-sm">{{ columns.name }}</th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm">{{ columns.email }}</th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm">{{ columns.role }}</th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm">{{ columns.since }}</th>
                                        <th scope="col" class="px-gutter-md py-gutter-sm text-right">
                                            {{ columns.actions }}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-outline-variant">
                                    @for (item of current.data; track item.id; let index = $index) {
                                        <tr
                                            zxUserRow
                                            class="zx-item-in"
                                            layout="table"
                                            [user]="item"
                                            [style.--zx-index]="stagger(index)"
                                            (changeRole)="openRole($event)"
                                        ></tr>
                                    }
                                </tbody>
                            </table>
                        </div>
                    } @else {
                        <ul
                            class="zx-content-in m-0 flex list-none flex-col gap-gutter-sm p-0"
                            [attr.aria-label]="texts.listRegion"
                            data-testid="users-cards"
                        >
                            @for (item of current.data; track item.id; let index = $index) {
                                <li
                                    zxUserRow
                                    class="zx-item-in"
                                    layout="card"
                                    [user]="item"
                                    [style.--zx-index]="stagger(index)"
                                    (changeRole)="openRole($event)"
                                ></li>
                            }
                        </ul>
                    }
                    @if (current.totalPages > 1) {
                        <zx-movements-pager
                            [page]="current.page"
                            [totalPages]="current.totalPages"
                            [busy]="state.list.loading()"
                            [label]="texts.paginationLabel"
                            (pageChange)="goToPage($event)"
                        />
                    }
                }
            } @else {
                <zx-skeleton kind="table" [rows]="5" [label]="texts.skeleton" />
            }
        </section>
    `,
})
export class UsersPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly dialogs = inject(RoleDialogService);
    private readonly mutations = inject(RoleMutations);
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly state = inject(UsersState);
    protected readonly desktop = injectDesktop();
    protected readonly admin = ADMIN_TEXTS;
    protected readonly texts = ADMIN_TEXTS.users;
    protected readonly columns = ADMIN_TEXTS.users.columns;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly pill = PILL_BUTTON;
    protected readonly sortOptions: readonly SegmentedOption[] = (
        Object.keys(ADMIN_TEXTS.users.sortOptions) as UsersSort[]
    ).map((value) => ({ value, label: ADMIN_TEXTS.users.sortOptions[value] }));

    protected readonly params = computed(() => parseUsersParams(this.queryParams()));
    protected readonly page = computed(() => this.state.list.state().data);
    protected readonly directionLabel = computed(
        () => ADMIN_TEXTS.users.dirOptions[this.params().sort][this.params().dir],
    );

    constructor() {
        effect(() => {
            const params = this.params();
            untracked(() => {
                this.state.load({ page: params.page, sortBy: SORT_BY[params.sort], order: params.dir });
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

    protected changeSort(value: string): void {
        const sort = value as UsersSort;
        void this.navigate({ sort, dir: defaultDir(sort), page: 1 });
    }

    protected toggleDirection(): void {
        const dir: SortDir = this.params().dir === "asc" ? "desc" : "asc";
        void this.navigate({ ...this.params(), dir, page: 1 });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    protected async openRole(user: UserRecord): Promise<void> {
        await this.dialogs.open({ user, submit: (role) => this.mutations.change(user, role) });
    }

    private navigate(params: UsersParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeUsersParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
