import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import type { Group, GroupRole, LeaveVerdict } from "@app/core/groups";
import { DatePipe, modalLink } from "@app/shared";
import { injectIsPhone } from "../../shared/layout/phone-query";
import { GroupChipComponent } from "./group-chip.component";
import { GroupSectionsLinksComponent } from "./group-sections-links.component";
import { headerCardModel } from "./groups-model";
import { GROUP_TEXTS } from "./groups-texts";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const ACTION = `inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full px-gutter-md font-label text-label-lg transition duration-state-change disabled:opacity-60 ${FOCUS}`;
const SECONDARY = `${ACTION} border border-outline-variant bg-surface text-on-surface hover:bg-surface-container`;
const PRIMARY = `${ACTION} bg-primary text-on-primary hover:opacity-95`;
const DANGER = `${ACTION} border border-outline-variant bg-surface text-error hover:bg-error-container/40`;

// Sustituye a la cabecera de página: la tarjeta del mockup agrupa título, acciones y la fila de metadatos. Bajo 768 px la fila se reparte dentro del bloque de título y los enlaces salen de la tarjeta.
@Component({
    selector: "zx-group-header-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DatePipe,
        GroupChipComponent,
        GroupSectionsLinksComponent,
        NgTemplateOutlet,
        RouterLink,
        CreateLinkComponent,
    ],
    host: { class: "contents" },
    template: `
        <ng-template #actions>
            @if (manage()) {
                <a
                    [class]="secondary"
                    [routerLink]="editLink()"
                    [relativeTo]="null"
                    queryParamsHandling="preserve"
                    data-testid="edit-group"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
                    <span>{{ texts.edit }}</span>
                </a>
                <zx-create-link
                    [link]="addMemberLink()"
                    [linkClass]="primary"
                    [blockedBy]="addBlockedBy()"
                    testId="add-member"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">person_add</span>
                    <span>{{ texts.addMember }}</span>
                </zx-create-link>
                <button
                    type="button"
                    [class]="danger"
                    [disabled]="busy()"
                    data-testid="remove-group"
                    (click)="remove.emit()"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                    <span>{{ texts.removeGroup }}</span>
                </button>
            }
            @if (leave().allowed) {
                <button
                    type="button"
                    [class]="secondary"
                    [disabled]="busy()"
                    data-testid="leave-group"
                    (click)="leaveGroup.emit()"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">logout</span>
                    <span>{{ texts.leaveGroup }}</span>
                </button>
            }
        </ng-template>
        <ng-template #note>
            @if (leave().reason === "last_admin") {
                <p
                    class="font-label text-label-md text-on-surface-variant"
                    [class]="phone() ? 'border-t border-outline-variant pt-gutter-sm' : ''"
                    data-testid="last-admin-help"
                >
                    {{ texts.onlyAdminHelp }}
                </p>
            }
        </ng-template>

        @if (phone()) {
            <section
                class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md"
                data-testid="group-header"
            >
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <span class="font-label text-label-md uppercase tracking-wider text-on-surface-variant">{{
                        texts.detailKicker
                    }}</span>
                    <h1 class="sr-only">{{ group().name }}</h1>
                    <h2
                        class="font-headline text-display-lg-mobile text-on-surface text-balance [overflow-wrap:anywhere]"
                        aria-hidden="true"
                    >
                        {{ group().name }}
                    </h2>
                    <div class="flex flex-wrap items-center gap-gutter-xs pt-gutter-xs">
                        @if (model().countLabel; as count) {
                            <span
                                class="font-body text-body-md text-on-surface-variant tabular-nums"
                                aria-live="polite"
                                data-testid="member-count"
                                >{{ count }}</span
                            >
                        }
                        @if (model().showActive) {
                            <zx-group-chip tone="success" icon="check_circle">{{ texts.active }}</zx-group-chip>
                        }
                        @if (model().role; as role) {
                            <zx-group-chip [tone]="role.tone" [icon]="role.icon" data-testid="my-role">{{
                                role.label
                            }}</zx-group-chip>
                        }
                    </div>
                    <span class="font-label text-label-md text-on-surface-variant tabular-nums">{{
                        texts.createdOn(group().createdAt | zxDate: "medium")
                    }}</span>
                </div>
                @if (hasActions()) {
                    <div class="flex flex-wrap items-center gap-gutter-sm">
                        <ng-container [ngTemplateOutlet]="actions" />
                    </div>
                }
                <ng-container [ngTemplateOutlet]="note" />
            </section>
            <zx-group-sections-links
                class="zx-item-in"
                style="--zx-index: 1"
                [groupId]="group().id"
                [groupName]="group().name"
                [compact]="true"
            />
        } @else {
            <section
                class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
                data-testid="group-header"
            >
                <div class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex min-w-0 flex-col gap-gutter-xs">
                        <span class="font-label text-label-md uppercase tracking-wider text-on-surface-variant">{{
                            texts.detailKicker
                        }}</span>
                        <h1
                            class="font-headline text-headline-lg text-on-surface text-balance [overflow-wrap:anywhere]"
                        >
                            {{ group().name }}
                        </h1>
                    </div>
                    @if (hasActions()) {
                        <div class="flex flex-wrap items-center gap-gutter-sm">
                            <ng-container [ngTemplateOutlet]="actions" />
                        </div>
                    }
                </div>
                <div
                    class="flex flex-wrap items-center gap-gutter-sm border-t border-outline-variant pt-gutter-sm"
                    data-testid="group-meta"
                >
                    @if (model().countLabel; as count) {
                        <span
                            class="font-body text-body-md text-on-surface-variant tabular-nums"
                            aria-live="polite"
                            data-testid="member-count"
                            >{{ count }}</span
                        >
                    }
                    @if (model().showActive) {
                        <zx-group-chip tone="success" icon="check_circle">{{ texts.active }}</zx-group-chip>
                    }
                    <zx-group-sections-links [groupId]="group().id" [groupName]="group().name" />
                    @if (model().role; as role) {
                        <zx-group-chip [tone]="role.tone" [icon]="role.icon" data-testid="my-role">{{
                            role.label
                        }}</zx-group-chip>
                    }
                    <span class="font-label text-label-md text-on-surface-variant tabular-nums">{{
                        texts.createdOn(group().createdAt | zxDate: "medium")
                    }}</span>
                </div>
                <ng-container [ngTemplateOutlet]="note" />
            </section>
        }
    `,
})
export class GroupHeaderCardComponent {
    readonly group = input.required<Group>();
    readonly memberCount = input<number | null>(null);
    readonly isActive = input(false);
    readonly myRole = input<GroupRole | null>(null);
    readonly manage = input(false);
    readonly addBlockedBy = input<string | null>(null);
    readonly leave = input<LeaveVerdict>({ allowed: false });
    readonly busy = input(false);
    readonly remove = output();
    readonly leaveGroup = output();

    protected readonly phone = injectIsPhone();
    protected readonly texts = GROUP_TEXTS;
    protected readonly secondary = SECONDARY;
    protected readonly primary = PRIMARY;
    protected readonly danger = DANGER;
    protected readonly editLink = computed(() => modalLink("grupo", this.group().id, "editar"));
    protected readonly addMemberLink = computed(() => modalLink("grupo", this.group().id, "miembros", "nuevo"));
    protected readonly hasActions = computed(() => this.manage() || this.leave().allowed);
    protected readonly model = computed(() =>
        headerCardModel({ memberCount: this.memberCount(), isActive: this.isActive(), myRole: this.myRole() }),
    );
}
