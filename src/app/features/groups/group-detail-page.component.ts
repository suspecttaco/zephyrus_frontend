import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import {
    ActiveGroup,
    canLeave,
    canManage,
    GroupsApi,
    isUuid,
    MemberDirectory,
    roleOf,
    type Group,
    type Member,
} from "@app/core/groups";
import {
    AlertComponent,
    buttonClasses,
    ConfirmDialogService,
    ErrorStateComponent,
    HeaderContext,
    modalLink,
    onModalOutcome,
    ToastService,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { GroupCategoriesComponent } from "./categories/group-categories.component";
import { GroupHeaderCardComponent } from "./group-header-card.component";
import { GroupMutations } from "./groups-mutations.service";
import { GroupsSkeletonComponent } from "./groups-skeleton.component";
import { GROUP_TEXTS } from "./groups-texts";
import { MemberListComponent } from "./member-list.component";
import { PendingInvitationsComponent } from "./pending-invitations.component";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";

const BACK_LINK =
    "inline-flex min-h-11 items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function isMissing(error: unknown): boolean {
    return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

@Component({
    selector: "zx-group-detail-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ErrorStateComponent,
        GroupCategoriesComponent,
        GroupHeaderCardComponent,
        GroupsSkeletonComponent,
        MemberListComponent,
        PendingInvitationsComponent,
        RouterLink,
        LimitNoticeComponent,
    ],
    // El shell reserva 16/32 px a cada lado; el mockup, 24: el margen del host lo iguala y el contenedor interno calca el ancho máximo que incluye ese relleno.
    host: { class: "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0" },
    template: `
        <div class="mx-auto flex w-full max-w-[69rem] flex-col gap-gutter-lg">
            <div [class]="group() === null ? '' : 'max-md:hidden'">
                <a [class]="backClasses" routerLink="/grupo" data-testid="back-to-groups">
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                    <span>{{ texts.backToList }}</span>
                </a>
            </div>

            @if (missing()) {
                <zx-error-state
                    icon="search_off"
                    [title]="texts.notFoundTitle"
                    [message]="texts.notFoundMessage"
                    [retryable]="false"
                >
                    <a [class]="secondaryClasses" routerLink="/grupo">{{ texts.backToList }}</a>
                </zx-error-state>
            } @else if (groupError() !== null) {
                <zx-error-state [error]="groupError()" (retry)="load()" />
            } @else if (group(); as data) {
                <zx-group-header-card
                    [inviteBlockedBy]="membersLimit.blockedBy()"
                    [group]="data"
                    [memberCount]="members()?.length ?? null"
                    [isActive]="isActive()"
                    [myRole]="myRole()"
                    [manage]="manage()"
                    [leave]="leave()"
                    [busy]="busy()"
                    (remove)="confirmRemove()"
                    (leaveGroup)="confirmLeave()"
                />
                <zx-limit-notice [usage]="membersLimit" />

                <section
                    aria-labelledby="group-members"
                    style="--zx-index: 1"
                    class="zx-item-in flex flex-col gap-gutter-md"
                >
                    <h2 id="group-members" class="font-headline text-headline-md text-on-surface">
                        {{ texts.membersTitle }}
                    </h2>
                    @if (membersFailed()) {
                        <zx-alert variant="warning">
                            {{ texts.membersFailed }}
                            <button type="button" class="ml-gutter-sm min-h-11 underline" (click)="loadMembers()">
                                {{ texts.retry }}
                            </button>
                        </zx-alert>
                    } @else if (members(); as list) {
                        <zx-member-list
                            [groupId]="data.id"
                            [members]="list"
                            [canManage]="manage()"
                            [myId]="myId()"
                            (updated)="onUpdated($event)"
                            (removed)="onRemoved($event)"
                            (refresh)="loadMembers()"
                        />
                    } @else {
                        <zx-groups-skeleton kind="members" />
                    }
                </section>

                @if (manage()) {
                    <zx-pending-invitations [groupId]="data.id" />
                }

                <zx-group-categories
                    [groupId]="data.id"
                    [canWrite]="categoriesWritable()"
                    [contentAboveSettled]="members() !== null || membersFailed()"
                />
            } @else {
                <zx-groups-skeleton kind="detail" />
            }
        </div>
    `,
})
export class GroupDetailPageComponent {
    private readonly api = inject(GroupsApi);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly mutations = inject(GroupMutations);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly router = inject(Router);
    private readonly headerContext = inject(HeaderContext);
    private readonly groupId = inject(ActivatedRoute).snapshot.paramMap.get("id") ?? "";
    private groupAttempt = 0;
    private membersAttempt = 0;

    protected readonly active = inject(ActiveGroup);
    protected readonly texts = GROUP_TEXTS;
    protected readonly backClasses = BACK_LINK;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly group = signal<Group | null>(null);
    protected readonly members = signal<Member[] | null>(null);
    protected readonly groupError = signal<unknown>(null);
    protected readonly membersFailed = signal(false);
    protected readonly busy = signal(false);
    protected readonly gone = signal(!isUuid(this.groupId));

    protected readonly missing = computed(() => this.gone() || isMissing(this.groupError()));
    protected readonly myId = computed(() => this.auth.user()?.id ?? null);
    protected readonly myRole = computed(() => roleOf(this.members() ?? [], this.myId()));
    protected readonly manage = computed(() => canManage(this.auth.role(), this.myRole()));
    protected readonly categoriesWritable = computed(() =>
        this.members() === null ? null : this.myRole() === "GROUP_ADMIN" && this.auth.role() !== "READER",
    );
    protected readonly leave = computed(() => canLeave(this.members() ?? [], this.myId()));
    protected readonly isActive = computed(() => this.active.activeId() === this.groupId);

    protected readonly membersLimit = limitUsage({
        resources: ["household_members"],
        groupId: () => this.groupId,
        enabled: () => this.manage(),
    });

    constructor() {
        effect((onCleanup) => {
            const data = this.group();
            const canInvite = this.manage();
            if (data !== null) {
                onCleanup(
                    this.headerContext.connect({
                        title: data.name,
                        backLabel: GROUP_TEXTS.backToList,
                        backLink: "/grupo",
                        ...(canInvite
                            ? {
                                  action: {
                                      label: GROUP_TEXTS.invite,
                                      icon: "person_add",
                                      link: modalLink("grupo", data.id, "invitar"),
                                      blockedBy: this.membersLimit.blockedBy() ?? undefined,
                                  },
                              }
                            : {}),
                    }),
                );
            }
        });
        onModalOutcome(["group-saved"], (event) => {
            if (event.id !== this.groupId || this.gone()) {
                return;
            }
            void this.loadGroup();
            void this.loadMembers();
        });
        if (!this.gone()) {
            this.load();
        }
    }

    protected load(): void {
        this.groupError.set(null);
        this.group.set(null);
        void this.loadGroup();
        void this.loadMembers();
    }

    protected async loadMembers(): Promise<void> {
        const current = ++this.membersAttempt;
        this.membersFailed.set(false);
        try {
            const { data } = await firstValueFrom(this.api.members(this.groupId));
            if (current === this.membersAttempt) {
                this.members.set(data);
            }
        } catch {
            if (current === this.membersAttempt) {
                this.members.set(null);
                this.membersFailed.set(true);
            }
        }
    }

    protected onUpdated(member: Member): void {
        this.members.update((list) => list?.map((item) => (item.userId === member.userId ? member : item)) ?? null);
    }

    protected onRemoved(userId: string): void {
        this.members.update((list) => list?.filter((item) => item.userId !== userId) ?? null);
    }

    protected async confirmRemove(): Promise<void> {
        const group = this.group();
        if (group === null || this.busy()) {
            return;
        }
        this.busy.set(true);
        const accepted = await this.confirm.confirm({
            title: GROUP_TEXTS.deleteTitle(group.name),
            message: GROUP_TEXTS.deleteMessage,
            confirmLabel: GROUP_TEXTS.deleteConfirm,
            destructive: true,
            icon: "delete",
        });
        if (!accepted) {
            this.busy.set(false);
            return;
        }
        const outcome = await this.mutations.remove(group.id);
        this.busy.set(false);
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: GROUP_TEXTS.deleted });
                void this.router.navigate(["/grupo"]);
                return;
            case "conflict":
                this.toasts.show({ variant: "error", message: GROUP_TEXTS.deleteBlocked });
                return;
            case "limited":
            case "error":
                this.toasts.show({ variant: "error", message: describeApiError(outcome.error) });
                return;
            default:
                this.dropMissing();
        }
    }

    protected async confirmLeave(): Promise<void> {
        const group = this.group();
        const myId = this.myId();
        if (group === null || myId === null || this.busy()) {
            return;
        }
        this.busy.set(true);
        const accepted = await this.confirm.confirm({
            title: GROUP_TEXTS.leaveTitle(group.name),
            message: GROUP_TEXTS.leaveMessage,
            confirmLabel: GROUP_TEXTS.leaveConfirm,
            destructive: true,
            icon: "logout",
        });
        if (!accepted) {
            this.busy.set(false);
            return;
        }
        const outcome = await this.mutations.leave(group.id, myId);
        this.busy.set(false);
        switch (outcome.kind) {
            case "ok":
                this.toasts.show({ variant: "success", message: GROUP_TEXTS.left });
                void this.router.navigate(["/grupo"]);
                return;
            case "conflict":
                this.toasts.show({ variant: "error", message: GROUP_TEXTS.leaveBlocked });
                void this.loadMembers();
                return;
            case "limited":
            case "error":
                this.toasts.show({ variant: "error", message: describeApiError(outcome.error) });
                return;
            default:
                this.dropMissing();
        }
    }

    private async loadGroup(): Promise<void> {
        const current = ++this.groupAttempt;
        try {
            const group = await firstValueFrom(this.api.get(this.groupId));
            if (current === this.groupAttempt) {
                this.group.set(group);
            }
        } catch (error) {
            if (current === this.groupAttempt) {
                this.groupError.set(error);
                if (isMissing(error)) {
                    this.active.drop(this.groupId);
                }
            }
        }
    }

    private dropMissing(): void {
        this.active.drop(this.groupId);
        this.directory.invalidateRoster(this.groupId);
        this.gone.set(true);
    }
}
