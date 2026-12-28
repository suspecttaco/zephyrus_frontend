import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { SupportRequest } from "@app/core/account-support/support-model";
import {
    AlertComponent,
    ErrorStateComponent,
    MovementsPagerComponent,
    SkeletonComponent,
    leaveItem,
} from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { PILL_BUTTON } from "../admin-ui";
import type { SupportState } from "./support-state.service";
import { SupportRequestCardComponent } from "./support-request-card.component";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-support-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ErrorStateComponent,
        MovementsPagerComponent,
        SkeletonComponent,
        SupportRequestCardComponent,
    ],
    host: { class: "flex flex-col gap-gutter-md", "[attr.aria-busy]": "state().list.loading()" },
    template: `
        @if (state().list.state().status === "error") {
            <zx-error-state [error]="state().list.state().error" (retry)="retry.emit()" />
        } @else if (page(); as current) {
            @if (state().list.reloadFailed()) {
                <zx-alert
                    class="zx-content-in"
                    variant="warning"
                    icon="sync_problem"
                    data-testid="reload-failed"
                    (animate.leave)="leave($event)"
                >
                    <span class="flex flex-wrap items-center gap-gutter-sm">
                        {{ texts.reloadFailed }}
                        <button type="button" [class]="pill" (click)="retry.emit()">{{ admin.retry }}</button>
                    </span>
                </zx-alert>
            }
            @if (current.data.length > 0) {
                <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.listRegion">
                    @for (item of current.data; track item.id; let index = $index) {
                        <li class="zx-item-in" [style.--zx-index]="stagger(index)" (animate.leave)="leave($event)">
                            <zx-support-request-card
                                [request]="item"
                                [showCancel]="showCancel()"
                                [busy]="busyId() === item.id"
                                (cancelled)="cancelled.emit($event)"
                            />
                        </li>
                    }
                </ul>
            } @else if (state().list.loading() || state().list.reloading()) {
                <zx-skeleton kind="list" [rows]="3" [label]="texts.skeleton" />
            } @else {
                <ng-content />
            }
            @if (current.totalPages > 1) {
                <zx-movements-pager
                    [page]="current.page"
                    [totalPages]="current.totalPages"
                    [busy]="state().list.loading()"
                    [label]="texts.paginationLabel"
                    (pageChange)="pageChange.emit($event)"
                />
            }
        } @else {
            <zx-skeleton kind="list" [rows]="3" [label]="texts.skeleton" />
        }
    `,
})
export class SupportListComponent {
    readonly state = input.required<SupportState>();
    readonly showCancel = input(true);
    readonly busyId = input<string | null>(null);
    readonly cancelled = output<SupportRequest>();
    readonly pageChange = output<number>();
    readonly retry = output();

    protected readonly admin = ADMIN_TEXTS;
    protected readonly texts = ADMIN_TEXTS.support;
    protected readonly pill = PILL_BUTTON;
    protected readonly leave = leaveItem;
    protected readonly page = computed(() => this.state().list.state().data);

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }
}
