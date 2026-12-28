import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import {
    SUPPORT_STATUS_LABELS,
    type SupportRequest,
    type SupportStatus,
} from "@app/core/account-support/support-model";
import { EmptyStateComponent, SelectFieldComponent, type SelectOption } from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { PILL_BUTTON } from "../admin-ui";
import { clampPage } from "../users/users-params";
import { SupportListComponent } from "./support-list.component";
import { SupportMutations } from "./support-mutations.service";
import { parseSupportParams, serializeSupportParams, type SupportParams } from "./support-params";
import { SupportState } from "./support-state.service";

@Component({
    selector: "zx-support-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [EmptyStateComponent, SelectFieldComponent, SupportListComponent],
    host: { class: "zx-content-in flex flex-col gap-gutter-md" },
    template: `
        <section class="flex flex-col gap-gutter-md" aria-labelledby="support-heading">
            <div class="flex flex-col justify-between gap-gutter-sm sm:flex-row sm:items-center">
                <div class="flex flex-wrap items-baseline gap-gutter-sm">
                    <h2
                        #heading
                        id="support-heading"
                        tabindex="-1"
                        class="m-0 font-label text-title-md text-on-surface focus:outline-none"
                    >
                        {{ texts.heading }}
                    </h2>
                    @if (page(); as current) {
                        <span
                            class="font-label text-label-md tabular-nums text-on-surface-variant"
                            data-testid="support-total"
                            >{{ texts.total(current.total) }}</span
                        >
                    }
                </div>
                <button
                    type="button"
                    data-testid="refresh"
                    class="self-start sm:self-auto"
                    [class]="pill"
                    [attr.aria-busy]="busy() ? 'true' : null"
                    (click)="state.reload()"
                >
                    <span
                        class="material-symbols-outlined text-[16px]"
                        [class.animate-spin]="busy()"
                        [class.motion-reduce:animate-none]="busy()"
                        aria-hidden="true"
                        >refresh</span
                    >
                    <span>{{ admin.refresh }}</span>
                </button>
            </div>
            <zx-select-field
                class="sm:max-w-xs"
                data-testid="status-filter"
                [label]="texts.statusFilter"
                [options]="statusOptions"
                [value]="params().status ?? ''"
                (valueChange)="changeStatus($event)"
            />
            <zx-support-list
                [state]="state"
                [busyId]="mutations.busyId()"
                (retry)="state.reload()"
                (pageChange)="goToPage($event)"
                (cancelled)="cancel($event)"
            >
                @if (params().status === null) {
                    <zx-empty-state icon="support_agent" [title]="texts.emptyTitle" [message]="texts.emptyMessage" />
                } @else {
                    <zx-empty-state icon="filter_alt_off" [title]="texts.emptyFiltered" message="">
                        <button type="button" data-testid="clear-filter" [class]="pill" (click)="changeStatus('')">
                            {{ texts.clearFilter }}
                        </button>
                    </zx-empty-state>
                }
            </zx-support-list>
        </section>
    `,
})
export class SupportPageComponent {
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
    private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
    private focusOnArrival = false;

    protected readonly state = inject(SupportState);
    protected readonly mutations = inject(SupportMutations);
    protected readonly admin = ADMIN_TEXTS;
    protected readonly texts = ADMIN_TEXTS.support;
    protected readonly pill = PILL_BUTTON;
    protected readonly statusOptions: readonly SelectOption[] = [
        { value: "", label: ADMIN_TEXTS.support.statusAll },
        ...Object.entries(SUPPORT_STATUS_LABELS).map(([value, label]) => ({ value, label })),
    ];

    protected readonly params = computed(() => parseSupportParams(this.queryParams()));
    protected readonly page = computed(() => this.state.list.state().data);
    protected readonly busy = computed(() => this.state.list.loading() || this.state.list.reloading());

    constructor() {
        effect(() => {
            const { status, page } = this.params();
            untracked(() => {
                this.state.loadList({ page, ...(status === null ? {} : { estado: status }) });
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
                        this.focusHeading();
                    });
                }
            });
        });
    }

    protected changeStatus(value: string): void {
        void this.navigate({ status: value === "" ? null : (value as SupportStatus), page: 1 });
    }

    protected goToPage(page: number): void {
        this.focusOnArrival = true;
        void this.navigate({ ...this.params(), page });
    }

    protected async cancel(request: SupportRequest): Promise<void> {
        if (await this.mutations.cancel(request)) {
            this.state.reload();
            // El botón que abrió la confirmación desaparece con la recarga.
            this.focusHeading();
        }
    }

    private focusHeading(): void {
        this.heading()?.nativeElement.focus({ preventScroll: true });
    }

    private navigate(params: SupportParams, replaceUrl = false): Promise<boolean> {
        return this.router.navigate([], {
            relativeTo: this.route,
            queryParams: serializeSupportParams(params),
            queryParamsHandling: "merge",
            replaceUrl,
        });
    }
}
