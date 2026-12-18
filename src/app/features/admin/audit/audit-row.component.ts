import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { MemberDirectory } from "@app/core/groups";
import { BadgeComponent, NOW, TIME_ZONE } from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { actorLabel, outcomeTone, stampOf } from "./audit-model";
import { actionLabel, entityLabel, type AuditEntry } from "./audit-texts";

export type AuditRowLayout = "table" | "card";

const OPEN_BUTTON =
    "block w-full min-h-11 text-left font-title text-title-md text-on-surface [overflow-wrap:anywhere] " +
    "after:absolute after:inset-0 after:content-[''] focus-visible:outline-none";

@Component({
    // Se aplica a un `tr` o a un `li` según el diseño: la fila de tabla debe seguir siendo una fila.
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: "[zxAuditRow]",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, NgTemplateOutlet],
    host: {
        "[class]": "hostClasses()",
        "data-testid": "audit-row",
    },
    template: `
        @if (layout() === "table") {
            <td class="whitespace-nowrap px-gutter-md py-gutter-sm text-body-md text-on-surface-variant">
                {{ stamp() }}
            </td>
            <th scope="row" class="px-gutter-md py-gutter-sm text-left font-normal">
                <ng-container [ngTemplateOutlet]="opener" />
            </th>
            <td class="px-gutter-md py-gutter-sm text-body-md text-on-surface [overflow-wrap:anywhere]">
                {{ actor() }}
            </td>
            <td class="px-gutter-md py-gutter-sm text-body-md text-on-surface-variant">{{ entity() }}</td>
            <td class="px-gutter-md py-gutter-sm">
                <zx-badge [tone]="outcome().tone" [icon]="outcome().icon" data-testid="outcome-badge">{{
                    outcome().label
                }}</zx-badge>
            </td>
            <td class="whitespace-nowrap px-gutter-md py-gutter-sm text-body-md text-on-surface-variant">
                {{ ip() }}
            </td>
        } @else {
            <div
                class="relative flex flex-col gap-gutter-xs rounded border border-outline-variant bg-surface p-gutter-md transition-colors duration-state-change focus-within:ring-2 focus-within:ring-primary hover:bg-surface-container-low"
            >
                <div class="flex items-start justify-between gap-gutter-sm">
                    <ng-container [ngTemplateOutlet]="opener" />
                    <zx-badge [tone]="outcome().tone" [icon]="outcome().icon" data-testid="outcome-badge">{{
                        outcome().label
                    }}</zx-badge>
                </div>
                <p class="m-0 font-label text-label-md text-on-surface-variant">{{ stamp() }}</p>
                <p class="m-0 text-body-md text-on-surface [overflow-wrap:anywhere]">
                    <span class="text-on-surface-variant">{{ columns.who }}:</span> {{ actor() }}
                </p>
                <p class="m-0 text-body-md text-on-surface">
                    <span class="text-on-surface-variant">{{ columns.entity }}:</span> {{ entity() }}
                </p>
                <p class="m-0 text-body-md text-on-surface">
                    <span class="text-on-surface-variant">{{ columns.ip }}:</span> {{ ip() }}
                </p>
            </div>
        }
        <ng-template #opener>
            <button
                type="button"
                [class]="openClass"
                data-testid="open-detail"
                [attr.aria-label]="texts.detailOf(stamp(), phrase())"
                (click)="open.emit(entry())"
            >
                {{ phrase() }}
            </button>
        </ng-template>
    `,
})
export class AuditRowComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly entry = input.required<AuditEntry>();
    readonly layout = input<AuditRowLayout>("card");
    readonly open = output<AuditEntry>();

    protected readonly texts = ADMIN_TEXTS.audit;
    protected readonly columns = ADMIN_TEXTS.audit.columns;
    protected readonly openClass = OPEN_BUTTON;
    protected readonly phrase = computed(() => actionLabel(this.entry().action));
    protected readonly entity = computed(() => entityLabel(this.entry().entity));
    protected readonly actor = computed(() => actorLabel(this.entry().actorId, (id) => this.directory.nameOf(id)));
    protected readonly outcome = computed(() => outcomeTone(this.entry().outcome));
    protected readonly ip = computed(() => this.entry().ipAddress ?? ADMIN_TEXTS.empty);
    protected readonly stamp = computed(() => stampOf(this.entry().occurredAt, this.now(), this.timeZone));
    protected readonly hostClasses = computed(() =>
        this.layout() === "table"
            ? "relative border-t border-outline-variant align-middle transition-colors duration-state-change focus-within:bg-surface-container-low focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary hover:bg-surface-container-low"
            : "block",
    );
}
