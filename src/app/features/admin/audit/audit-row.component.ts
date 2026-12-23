import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { MemberDirectory } from "@app/core/groups";
import { NOW, TIME_ZONE, type BadgeTone } from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { actorLabel, entityIcon, outcomeTone, stampOf } from "./audit-model";
import { actionLabel, entityLabel, type AuditEntry } from "./audit-texts";

const OPEN_BUTTON =
    "inline-flex min-h-11 min-w-0 items-center text-left font-label text-label-lg text-on-surface [overflow-wrap:anywhere] " +
    "md:min-h-0 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none";

const PILLS: Record<BadgeTone, string> = {
    success: "bg-success-container text-on-success-container",
    error: "bg-error-container text-on-error-container",
    warning: "bg-warning-container text-on-warning-container",
    info: "bg-surface-container text-on-surface-variant",
    neutral: "bg-surface-container text-on-surface-variant",
};

@Component({
    // Se aplica a un `li`: la lista conserva su semántica.
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: "[zxAuditRow]",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        class: "relative flex flex-col justify-between gap-gutter-md p-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-within:bg-surface-container-low focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary sm:flex-row sm:items-center sm:p-gutter-lg",
        "data-testid": "audit-row",
    },
    template: `
        <div class="flex min-w-0 items-start gap-gutter-md">
            <span
                class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                [class]="circle()"
                aria-hidden="true"
                data-testid="entry-icon"
            >
                <span class="material-symbols-outlined text-[18px]">{{ icon() }}</span>
            </span>
            <div class="flex min-w-0 flex-col gap-0.5">
                <div class="flex flex-wrap items-center gap-gutter-xs">
                    <button
                        type="button"
                        [class]="openClass"
                        data-testid="open-detail"
                        [attr.aria-label]="texts.detailOf(stamp(), phrase())"
                        (click)="open.emit(entry())"
                    >
                        {{ phrase() }}
                    </button>
                    <span
                        class="inline-flex items-center rounded-full px-2 py-0.5 font-label text-label-sm"
                        [class]="pill()"
                        data-testid="outcome-badge"
                        >{{ outcome().label }}</span
                    >
                </div>
                <p class="m-0 font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]">
                    {{ actor() }} · {{ entity() }}
                </p>
            </div>
        </div>
        <span class="whitespace-nowrap font-mono text-label-sm tabular-nums text-on-surface-variant">{{
            stamp()
        }}</span>
    `,
})
export class AuditRowComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly entry = input.required<AuditEntry>();
    readonly open = output<AuditEntry>();

    protected readonly texts = ADMIN_TEXTS.audit;
    protected readonly openClass = OPEN_BUTTON;
    protected readonly phrase = computed(() => actionLabel(this.entry().action));
    protected readonly entity = computed(() => entityLabel(this.entry().entity));
    protected readonly icon = computed(() => entityIcon(this.entry().entity));
    protected readonly actor = computed(() => actorLabel(this.entry().actorId, (id) => this.directory.nameOf(id)));
    protected readonly outcome = computed(() => outcomeTone(this.entry().outcome));
    protected readonly pill = computed(() => PILLS[this.outcome().tone]);
    protected readonly circle = computed(() =>
        this.outcome().tone === "success" ? "bg-primary-container text-on-primary-container" : this.pill(),
    );
    protected readonly stamp = computed(() => stampOf(this.entry().occurredAt, this.now(), this.timeZone));
}
