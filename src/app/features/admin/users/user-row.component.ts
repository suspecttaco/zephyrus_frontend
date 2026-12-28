import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import { AvatarComponent, NOW, TIME_ZONE, ValueFlashDirective, formatDate } from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { FOCUS_RING } from "../admin-ui";
import { ROLE_ICONS, canChangeRole, type UserRecord } from "./users-model";

export type RowLayout = "table" | "card";

const ROLE_PILLS = {
    SYSTEM_ADMIN: "bg-primary-container text-on-primary-container",
    MEMBER: "bg-surface-container text-on-surface",
    READER: "bg-warning-container text-on-warning-container",
} as const satisfies Record<UserRecord["role"], string>;

const CHANGE_BUTTON =
    "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border border-outline-variant bg-surface " +
    "px-gutter-md font-label text-label-md text-on-surface transition duration-state-change hover:bg-surface-container md:min-h-9 " +
    `disabled:cursor-not-allowed disabled:bg-surface-container disabled:text-on-surface-variant ${FOCUS_RING}`;

@Component({
    // Se aplica a un `tr` o a un `li` según el diseño: la fila de tabla debe seguir siendo una fila.
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: "[zxUserRow]",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, NgTemplateOutlet, RouterLink, ValueFlashDirective],
    host: {
        "[class]": "hostClasses()",
        "data-testid": "user-row",
    },
    template: `
        @if (layout() === "table") {
            <th scope="row" class="px-gutter-md py-gutter-md text-left font-normal">
                <div class="flex min-w-0 items-center gap-gutter-sm">
                    <zx-avatar size="mid" [name]="user().name" />
                    <div class="flex min-w-0 flex-wrap items-center gap-gutter-xs">
                        <span class="min-w-0 font-label text-label-lg text-on-surface [overflow-wrap:anywhere]">{{
                            user().name
                        }}</span>
                        @if (isSelf()) {
                            <ng-container [ngTemplateOutlet]="self" />
                        }
                    </div>
                </div>
            </th>
            <td
                class="px-gutter-md py-gutter-md font-mono text-body-md text-on-surface-variant [overflow-wrap:anywhere]"
            >
                {{ user().email }}
            </td>
            <td class="px-gutter-md py-gutter-md">
                <ng-container [ngTemplateOutlet]="role" />
            </td>
            <td
                class="whitespace-nowrap px-gutter-md py-gutter-md font-mono text-body-md tabular-nums text-on-surface-variant"
            >
                {{ since() }}
            </td>
            <td class="px-gutter-md py-gutter-md text-right">
                <div class="inline-flex flex-col items-end gap-1">
                    <div class="flex flex-wrap items-center justify-end gap-gutter-xs">
                        <ng-container [ngTemplateOutlet]="support" />
                        <ng-container [ngTemplateOutlet]="action" />
                    </div>
                    <ng-container [ngTemplateOutlet]="legend" />
                </div>
            </td>
        } @else {
            <div class="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md">
                <div class="flex items-start gap-gutter-sm">
                    <zx-avatar size="mid" [name]="user().name" />
                    <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                        <div class="flex flex-wrap items-center gap-gutter-xs">
                            <span class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]">{{
                                user().name
                            }}</span>
                            @if (isSelf()) {
                                <ng-container [ngTemplateOutlet]="self" />
                            }
                        </div>
                        <span class="font-mono text-body-md text-on-surface-variant [overflow-wrap:anywhere]">{{
                            user().email
                        }}</span>
                    </div>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <ng-container [ngTemplateOutlet]="role" />
                    <span class="font-label text-label-md text-on-surface-variant">{{ sinceLabel() }}</span>
                </div>
                <div class="grid grid-cols-2 gap-gutter-sm">
                    <ng-container [ngTemplateOutlet]="support" />
                    <ng-container [ngTemplateOutlet]="action" />
                </div>
                <ng-container [ngTemplateOutlet]="legend" />
            </div>
        }
        <ng-template #self>
            <span
                class="inline-flex items-center rounded-full bg-surface-container px-2 py-0.5 font-label text-label-sm text-on-surface-variant"
                data-testid="self-badge"
                >{{ texts.you }}</span
            >
        </ng-template>
        <ng-template #role>
            <span
                class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-gutter-sm py-1 font-label text-label-sm"
                [class]="pill()"
                [zxValueFlash]="user().role"
                data-testid="role-badge"
            >
                <span class="material-symbols-outlined text-[15px]" aria-hidden="true">{{ icon() }}</span>
                <span>{{ roleName() }}</span>
            </span>
        </ng-template>
        <ng-template #support>
            <a
                [class]="buttonClass"
                data-testid="support-user"
                [routerLink]="['/administracion/soporte', user().id]"
                [attr.aria-label]="texts.supportOf(user().name)"
                >{{ texts.support }}</a
            >
        </ng-template>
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
        </ng-template>
        <ng-template #legend>
            @if (!canChange()) {
                <span
                    [id]="legendId()"
                    class="font-label text-label-sm text-on-surface-variant"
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
    protected readonly buttonClass = CHANGE_BUTTON;
    protected readonly isSelf = computed(() => this.user().id === this.auth.user()?.id);
    protected readonly canChange = computed(() => canChangeRole(this.user().id, this.auth.user()?.id ?? null));
    protected readonly legendId = computed(() => `own-role-${this.user().id}`);
    protected readonly roleName = computed(() => ROLE_LABELS[this.user().role]);
    protected readonly pill = computed(() => ROLE_PILLS[this.user().role]);
    protected readonly icon = computed(() => ROLE_ICONS[this.user().role]);
    protected readonly since = computed(() =>
        formatDate(this.user().createdAt, { now: this.now(), timeZone: this.timeZone }, "medium"),
    );
    protected readonly sinceLabel = computed(() => this.texts.since(this.since()));
    protected readonly hostClasses = computed(() => (this.layout() === "table" ? "align-middle" : "block"));
}
