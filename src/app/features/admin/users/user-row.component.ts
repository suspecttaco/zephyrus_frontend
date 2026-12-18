import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import {
    AvatarComponent,
    BadgeComponent,
    NOW,
    TIME_ZONE,
    ValueFlashDirective,
    buttonClasses,
    formatDate,
} from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { ROLE_ICONS, ROLE_TONES, canChangeRole, type UserRecord } from "./users-model";

export type RowLayout = "table" | "card";

@Component({
    // Se aplica a un `tr` o a un `li` según el diseño: la fila de tabla debe seguir siendo una fila.
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: "[zxUserRow]",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, BadgeComponent, NgTemplateOutlet, ValueFlashDirective],
    host: {
        "[class]": "hostClasses()",
        "data-testid": "user-row",
    },
    template: `
        @if (layout() === "table") {
            <th scope="row" class="px-gutter-md py-gutter-sm text-left font-normal">
                <div class="flex min-w-0 items-center gap-gutter-sm">
                    <zx-avatar size="sm" [name]="user().name" />
                    <span class="min-w-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{
                        user().name
                    }}</span>
                    @if (isSelf()) {
                        <zx-badge tone="info" data-testid="self-badge">{{ texts.you }}</zx-badge>
                    }
                </div>
            </th>
            <td class="px-gutter-md py-gutter-sm text-body-md text-on-surface-variant [overflow-wrap:anywhere]">
                {{ user().email }}
            </td>
            <td class="px-gutter-md py-gutter-sm">
                <span class="inline-block" [zxValueFlash]="user().role" data-testid="role-badge">
                    <zx-badge [tone]="tone()" [icon]="icon()">{{ roleName() }}</zx-badge>
                </span>
            </td>
            <td class="whitespace-nowrap px-gutter-md py-gutter-sm text-body-md text-on-surface-variant">
                {{ since() }}
            </td>
            <td class="px-gutter-md py-gutter-sm">
                <div class="flex flex-col items-start gap-gutter-xs">
                    <ng-container [ngTemplateOutlet]="action" />
                </div>
            </td>
        } @else {
            <div class="flex flex-col gap-gutter-sm rounded border border-outline-variant bg-surface p-gutter-md">
                <div class="flex items-start gap-gutter-sm">
                    <zx-avatar [name]="user().name" />
                    <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                        <div class="flex flex-wrap items-center gap-gutter-xs">
                            <span class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{
                                user().name
                            }}</span>
                            @if (isSelf()) {
                                <zx-badge tone="info" data-testid="self-badge">{{ texts.you }}</zx-badge>
                            }
                        </div>
                        <span class="text-body-md text-on-surface-variant [overflow-wrap:anywhere]">{{
                            user().email
                        }}</span>
                    </div>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <span class="inline-block" [zxValueFlash]="user().role" data-testid="role-badge">
                        <zx-badge [tone]="tone()" [icon]="icon()">{{ roleName() }}</zx-badge>
                    </span>
                    <span class="font-label text-label-md text-on-surface-variant">{{ sinceLabel() }}</span>
                </div>
                <ng-container [ngTemplateOutlet]="action" />
            </div>
        }
        <ng-template #action>
            <button
                type="button"
                [class]="buttonClass"
                data-testid="change-role"
                [disabled]="!canChange()"
                [attr.aria-label]="texts.changeRoleOf(user().name)"
                [attr.aria-describedby]="canChange() ? null : legendId()"
                (click)="changeRole.emit(user())"
            >
                {{ texts.changeRole }}
            </button>
            @if (!canChange()) {
                <span
                    [id]="legendId()"
                    class="font-label text-label-md text-on-surface-variant"
                    data-testid="own-role-legend"
                    >{{ texts.ownRole }}</span
                >
            }
        </ng-template>
    `,
})
export class UserRowComponent {
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly user = input.required<UserRecord>();
    readonly layout = input<RowLayout>("card");
    readonly changeRole = output<UserRecord>();

    protected readonly texts = ADMIN_TEXTS.users;
    protected readonly buttonClass = buttonClasses("secondary");
    protected readonly isSelf = computed(() => this.user().id === this.auth.user()?.id);
    protected readonly canChange = computed(() => canChangeRole(this.user().id, this.auth.user()?.id ?? null));
    protected readonly legendId = computed(() => `own-role-${this.user().id}`);
    protected readonly roleName = computed(() => ROLE_LABELS[this.user().role]);
    protected readonly tone = computed(() => ROLE_TONES[this.user().role]);
    protected readonly icon = computed(() => ROLE_ICONS[this.user().role]);
    protected readonly since = computed(() =>
        formatDate(this.user().createdAt, { now: this.now(), timeZone: this.timeZone }, "medium"),
    );
    protected readonly sinceLabel = computed(() => this.texts.since(this.since()));
    protected readonly hostClasses = computed(() =>
        this.layout() === "table"
            ? "border-t border-outline-variant align-middle transition-colors duration-state-change hover:bg-surface-container-low"
            : "block",
    );
}
