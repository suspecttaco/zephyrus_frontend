import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import {
    SUPPORT_CANCELLER_LABELS,
    SUPPORT_FAILURE_LABELS,
    SUPPORT_KIND_LABELS,
    SUPPORT_STATUS_LABELS,
    formatStamp,
    isOpen,
    type SupportRequest,
    type SupportStatus,
} from "@app/core/account-support/support-model";
import { BadgeComponent, ButtonComponent, NOW, TIME_ZONE, ValueFlashDirective, type BadgeTone } from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";

const TONES: Record<SupportStatus, BadgeTone> = {
    PENDING: "info",
    SENT: "success",
    AWAITING_CONFIRMATION: "warning",
    SCHEDULED: "warning",
    APPLIED: "success",
    CANCELLED: "neutral",
    EXPIRED: "neutral",
    FAILED: "error",
};

interface Row {
    label: string;
    value: string;
}

@Component({
    selector: "zx-support-request-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, ButtonComponent, ValueFlashDirective],
    host: {
        class: "flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md",
        "data-testid": "support-request",
    },
    template: `
        <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h3 class="m-0 font-label text-label-lg text-on-surface">{{ kind() }}</h3>
            <span class="inline-flex rounded-full" [zxValueFlash]="request().status">
                <zx-badge [tone]="tone()" data-testid="request-status">{{ status() }}</zx-badge>
            </span>
        </div>
        <dl class="m-0 grid grid-cols-1 gap-x-gutter-md gap-y-gutter-xs sm:grid-cols-2">
            @for (row of rows(); track row.label) {
                <div class="flex min-w-0 flex-col">
                    <dt class="font-label text-label-sm text-on-surface-variant">{{ row.label }}</dt>
                    <dd class="m-0 text-body-md text-on-surface [overflow-wrap:anywhere]">{{ row.value }}</dd>
                </div>
            }
            <div class="flex min-w-0 flex-col sm:col-span-2">
                <dt class="font-label text-label-sm text-on-surface-variant">{{ texts.reason }}</dt>
                <dd
                    class="m-0 whitespace-pre-line text-body-md text-on-surface [overflow-wrap:anywhere]"
                    data-testid="request-reason"
                >
                    {{ request().reason }}
                </dd>
            </div>
        </dl>
        @if (cancellable()) {
            <button
                zxButton
                type="button"
                variant="secondary"
                class="self-start"
                data-testid="cancel-request"
                [loading]="busy()"
                [loadingLabel]="working"
                (click)="cancelled.emit(request())"
            >
                {{ texts.cancelRequest }}
            </button>
        }
    `,
})
export class SupportRequestCardComponent {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly request = input.required<SupportRequest>();
    readonly showCancel = input(true);
    readonly busy = input(false);
    readonly cancelled = output<SupportRequest>();

    protected readonly texts = ADMIN_TEXTS.support;
    protected readonly working = ADMIN_TEXTS.working;
    protected readonly kind = computed(() => SUPPORT_KIND_LABELS[this.request().kind]);
    protected readonly status = computed(() => SUPPORT_STATUS_LABELS[this.request().status]);
    protected readonly tone = computed(() => TONES[this.request().status]);
    protected readonly cancellable = computed(() => this.showCancel() && isOpen(this.request()));
    protected readonly rows = computed<Row[]>(() => {
        const request = this.request();
        const context = { now: this.now(), timeZone: this.timeZone };
        const stamp = (value: string | null) => (value === null ? null : formatStamp(value, context));
        const entries: [string, string | null][] = [
            [this.texts.person, `${request.user.name} · ${request.user.email}`],
            [this.texts.requestedBy, request.requestedBy.name],
            [this.texts.newEmail, request.newEmail],
            [this.texts.created, stamp(request.createdAt)],
            [this.texts.expires, request.status === "AWAITING_CONFIRMATION" ? stamp(request.expiresAt) : null],
            [this.texts.confirmed, stamp(request.confirmedAt)],
            [this.texts.applies, stamp(request.appliesAt)],
            [this.texts.closed, stamp(request.closedAt)],
            [this.texts.cancelledBy, request.cancelledBy && SUPPORT_CANCELLER_LABELS[request.cancelledBy]],
            [this.texts.failure, request.failureReason && SUPPORT_FAILURE_LABELS[request.failureReason]],
        ];
        return entries.flatMap(([label, value]) => (value === null ? [] : [{ label, value }]));
    });
}
