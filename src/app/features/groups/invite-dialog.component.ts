import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DOCUMENT,
    inject,
    Injector,
    signal,
    viewChild,
    type ElementRef,
} from "@angular/core";
import { DIALOG_DATA } from "@angular/cdk/dialog";
import { ApiError, describeApiError, limitRejection } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { canManage, GroupsApi, isUuid, roleOf, type Group } from "@app/core/groups";
import { invitationLink } from "@app/core/invitations/invitation-link";
import { InvitationsApi, type InvitationRole, type NewInvitation } from "@app/core/invitations/invitations-api.service";
import { limitUsage } from "@app/core/limits/limit-usage";
import {
    AlertComponent,
    ButtonComponent,
    buttonClasses,
    DatePipe,
    ErrorStateComponent,
    ModalFrameComponent,
    ModalOutcome,
    SHARED_TEXTS,
    SkeletonComponent,
    ToastService,
    type ModalData,
} from "@app/shared";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { firstValueFrom } from "rxjs";
import { GROUP_TEXTS } from "./groups-texts";

const ROLES: readonly InvitationRole[] = ["MEMBER", "READER"];
const FIELD =
    "w-full rounded border border-outline-variant bg-(--zx-field-bg,var(--zx-surface)) px-gutter-md py-gutter-sm font-mono text-mono-md text-on-surface " +
    "focus:outline-none focus:ring-2 focus:ring-primary";

@Component({
    selector: "zx-invite-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        ButtonComponent,
        DatePipe,
        ErrorStateComponent,
        LimitNoticeComponent,
        ModalFrameComponent,
        SkeletonComponent,
    ],
    host: { class: "block" },
    template: `
        <zx-modal-frame [session]="session" [title]="texts.inviteTitle" [subtitle]="subtitle()">
            @if (missing()) {
                <zx-error-state
                    icon="search_off"
                    [title]="texts.notFoundTitle"
                    [message]="texts.notFoundMessage"
                    [retryable]="false"
                >
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ closeLabel }}
                    </button>
                </zx-error-state>
            } @else if (forbidden()) {
                <zx-error-state
                    icon="lock"
                    [title]="texts.noAccessInviteTitle"
                    [message]="texts.onlyAdminInvite"
                    [retryable]="false"
                >
                    <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                        {{ closeLabel }}
                    </button>
                </zx-error-state>
            } @else if (loadError() !== null) {
                <zx-error-state [error]="loadError()" (retry)="load()" />
            } @else if (group() === null) {
                <zx-skeleton kind="card" [rows]="3" />
            } @else if (created(); as invitation) {
                <div class="zx-content-in flex min-w-0 flex-col gap-gutter-md" data-testid="invitation-result">
                    <h3 #resultTitle tabindex="-1" class="font-headline text-headline-md focus:outline-none">
                        {{ texts.inviteReady }}
                    </h3>
                    <div class="flex flex-col gap-gutter-xs text-body-md text-on-surface-variant">
                        <p>{{ texts.invitedRole(texts.roles[invitation.role]) }}</p>
                        <p class="tabular-nums">{{ texts.singleUse(invitation.expiresAt | zxDate: "medium") }}</p>
                    </div>
                    <label class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-lg text-on-surface">{{ texts.inviteCode }}</span>
                        <input #codeField readonly [class]="fieldClasses" [value]="invitation.code" />
                    </label>
                    <label class="flex flex-col gap-gutter-xs">
                        <span class="font-label text-label-lg text-on-surface">{{ texts.inviteLink }}</span>
                        <textarea
                            #linkField
                            readonly
                            rows="3"
                            [class]="fieldClasses + ' resize-none break-all'"
                            [value]="link()"
                        ></textarea>
                    </label>
                    <zx-alert variant="info">{{ texts.onlyNow }}</zx-alert>
                    <div class="flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap">
                        <button zxButton type="button" data-autofocus (click)="copy(link(), linkField)">
                            {{ texts.copyLink }}
                        </button>
                        <button zxButton type="button" variant="secondary" (click)="copy(invitation.code, codeField)">
                            {{ texts.copyCode }}
                        </button>
                        @if (canShare) {
                            <button zxButton type="button" variant="secondary" (click)="share()">
                                {{ texts.share }}
                            </button>
                        }
                    </div>
                </div>
            } @else {
                <form
                    [id]="formId"
                    class="zx-content-in flex flex-col gap-gutter-md"
                    novalidate
                    (submit)="create($event)"
                >
                    @if (formError(); as message) {
                        <zx-alert variant="error" class="zx-content-in">{{ message }}</zx-alert>
                    }
                    <fieldset class="m-0 flex flex-col gap-gutter-sm border-0 p-0">
                        <legend class="mb-gutter-xs font-label text-label-lg text-on-surface">{{ texts.role }}</legend>
                        @for (option of roles; track option) {
                            <label
                                class="flex min-h-11 cursor-pointer items-center gap-gutter-sm rounded border px-gutter-md py-gutter-sm transition-colors duration-state-change focus-within:ring-2 focus-within:ring-primary"
                                [class]="
                                    role() === option
                                        ? 'border-primary bg-surface-container-low'
                                        : 'border-outline-variant'
                                "
                            >
                                <input
                                    type="radio"
                                    name="invitation-role"
                                    class="accent-primary"
                                    [value]="option"
                                    [checked]="role() === option"
                                    (change)="role.set(option)"
                                />
                                <span class="flex flex-col">
                                    <span class="font-label text-label-lg text-on-surface">{{
                                        texts.roles[option]
                                    }}</span>
                                    <span class="text-body-md text-on-surface-variant">{{
                                        texts.roleSummary[option]
                                    }}</span>
                                </span>
                            </label>
                        }
                    </fieldset>
                    <zx-limit-notice [usage]="limit" />
                </form>
            }
            @if (group() !== null && !forbidden() && !missing()) {
                <div zxModalFooter class="flex flex-col-reverse gap-gutter-sm pb-gutter-sm sm:flex-row sm:justify-end">
                    @if (created()) {
                        <button zxButton type="button" variant="secondary" (click)="session.requestClose()">
                            {{ texts.done }}
                        </button>
                    } @else {
                        <button type="button" [class]="secondaryClasses" (click)="session.requestClose()">
                            {{ texts.cancel }}
                        </button>
                        <button
                            zxButton
                            type="submit"
                            [attr.form]="formId"
                            [blocked]="limit.full()"
                            [loading]="creating()"
                            [loadingLabel]="texts.creatingInvitation"
                            [attr.aria-describedby]="limit.blockedBy()"
                        >
                            {{ texts.createInvitation }}
                        </button>
                    }
                </div>
            }
            <p class="sr-only" role="status" data-testid="invite-announcement">{{ announcement() }}</p>
        </zx-modal-frame>
    `,
})
export class InviteDialogComponent {
    private readonly groups = inject(GroupsApi);
    private readonly invitations = inject(InvitationsApi);
    private readonly auth = inject(AuthService);
    private readonly outcome = inject(ModalOutcome);
    private readonly toasts = inject(ToastService);
    private readonly injector = inject(Injector);
    private readonly view = inject(DOCUMENT).defaultView;
    private readonly resultTitle = viewChild<ElementRef<HTMLElement>>("resultTitle");
    private attempt = 0;

    protected readonly session = inject<ModalData>(DIALOG_DATA).session;
    protected readonly groupId = this.session.params.get("id") ?? "";
    protected readonly texts = GROUP_TEXTS;
    protected readonly closeLabel = SHARED_TEXTS.closeDialog;
    protected readonly roles = ROLES;
    protected readonly fieldClasses = FIELD;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly formId = "zx-invite-form";
    protected readonly canShare = typeof this.view?.navigator.share === "function";

    protected readonly group = signal<Group | null>(null);
    protected readonly loadError = signal<unknown>(null);
    protected readonly missing = signal(!isUuid(this.groupId));
    protected readonly forbidden = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly role = signal<InvitationRole>("MEMBER");
    protected readonly creating = signal(false);
    // El código solo vive aquí: al cerrar el modal desaparece con él.
    protected readonly created = signal<NewInvitation | null>(null);
    protected readonly link = computed(() => {
        const invitation = this.created();
        return invitation === null ? "" : invitationLink(this.view?.location.origin ?? "", invitation.code);
    });
    protected readonly subtitle = computed(() => {
        const group = this.group();
        return group === null ? undefined : GROUP_TEXTS.inviteSubtitle(group.name);
    });

    protected readonly limit = limitUsage({
        resources: ["household_members", "household_invitations"],
        groupId: () => this.groupId,
        writes: true,
    });

    constructor() {
        if (!this.missing()) {
            this.load();
        }
    }

    hasUnsavedChanges(): boolean {
        return !this.forbidden() && this.created() === null && this.role() !== "MEMBER";
    }

    protected load(): void {
        void this.loadGroup();
    }

    protected async create(event: Event): Promise<void> {
        event.preventDefault();
        if (this.limit.full() || this.creating() || this.created() !== null) {
            return;
        }
        this.formError.set(null);
        this.creating.set(true);
        try {
            const invitation = await firstValueFrom(this.invitations.create(this.groupId, this.role()));
            this.created.set(invitation);
            this.outcome.emit({ type: "invitation-saved", id: this.groupId });
            afterNextRender(
                () => {
                    this.resultTitle()?.nativeElement.focus();
                },
                { injector: this.injector },
            );
        } catch (error) {
            this.fail(error);
        } finally {
            this.creating.set(false);
        }
    }

    protected readonly announcement = signal("");

    protected async copy(value: string, field: HTMLInputElement | HTMLTextAreaElement): Promise<void> {
        try {
            const clipboard = this.view?.navigator.clipboard;
            if (!clipboard) {
                throw new Error("clipboard unavailable");
            }
            await clipboard.writeText(value);
            this.notify("success", GROUP_TEXTS.copied);
        } catch {
            field.focus();
            field.select();
            this.notify("warning", GROUP_TEXTS.copyFailed);
        }
    }

    protected async share(): Promise<void> {
        try {
            await this.view?.navigator.share({ title: GROUP_TEXTS.shareTitle, url: this.link() });
        } catch (error) {
            if ((error as { name?: string }).name !== "AbortError") {
                this.notify("warning", GROUP_TEXTS.shareFailed);
            }
        }
    }

    // El modal oculta el resto de la página a los lectores de pantalla, avisos incluidos: se anuncia dentro de él.
    private notify(variant: "success" | "warning", message: string): void {
        this.toasts.show({ variant, message });
        this.announcement.set(message);
    }

    private fail(error: unknown): void {
        const limited = limitRejection(error);
        if (limited !== null) {
            this.formError.set(limited);
        } else if (error instanceof ApiError && error.status === 403) {
            this.forbidden.set(true);
        } else if (error instanceof ApiError && error.status === 404) {
            this.missing.set(true);
        } else {
            this.formError.set(describeApiError(error));
        }
    }

    private async loadGroup(): Promise<void> {
        const current = ++this.attempt;
        this.loadError.set(null);
        try {
            const [group, members] = await Promise.all([
                firstValueFrom(this.groups.get(this.groupId)),
                firstValueFrom(this.groups.members(this.groupId)),
            ]);
            if (current !== this.attempt) {
                return;
            }
            if (!canManage(this.auth.role(), roleOf(members.data, this.auth.user()?.id ?? null))) {
                this.forbidden.set(true);
            }
            this.group.set(group);
        } catch (error) {
            if (current !== this.attempt) {
                return;
            }
            if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
                this.missing.set(true);
            } else {
                this.loadError.set(error);
            }
        }
    }
}
