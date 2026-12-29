import {
    ChangeDetectionStrategy,
    Component,
    inject,
    input,
    signal,
    viewChild,
    type AnimationCallbackEvent,
    type ElementRef,
    type OnInit,
} from "@angular/core";
import { ApiError, describeApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { InvitationsApi, type PendingInvitation } from "@app/core/invitations/invitations-api.service";
import {
    AlertComponent,
    buttonClasses,
    ConfirmDialogService,
    DatePipe,
    ErrorStateComponent,
    leaveItem,
    onModalOutcome,
    SkeletonComponent,
    ToastService,
} from "@app/shared";
import { firstValueFrom } from "rxjs";
import { GROUP_TEXTS } from "./groups-texts";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-pending-invitations",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, DatePipe, ErrorStateComponent, SkeletonComponent],
    host: { class: "block" },
    template: `
        <section
            aria-labelledby="group-invitations"
            style="--zx-index: 2"
            class="zx-item-in flex flex-col gap-gutter-md"
        >
            <h2
                #heading
                id="group-invitations"
                tabindex="-1"
                class="font-headline text-headline-md text-on-surface focus:outline-none"
            >
                {{ texts.pendingTitle }}
            </h2>
            @if (error() !== null) {
                <zx-error-state [error]="error()" [compact]="true" (retry)="load()" />
            } @else if (items(); as list) {
                @if (list.length === 0) {
                    <p class="zx-content-in text-body-md text-on-surface-variant">{{ texts.pendingEmpty }}</p>
                }
                <ul
                    class="m-0 flex list-none flex-col gap-gutter-sm p-0 empty:hidden"
                    [attr.aria-label]="texts.pendingTitle"
                >
                    @for (item of list; track item.id; let index = $index) {
                        <li
                            class="zx-item-in flex min-w-0 flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md"
                            [style.--zx-index]="stagger(index)"
                            (animate.leave)="leave($event)"
                        >
                            <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                                <div class="flex min-w-0 flex-col gap-gutter-xs">
                                    <span class="font-label text-label-lg text-on-surface">{{
                                        texts.roles[item.role]
                                    }}</span>
                                    <span class="text-body-md text-on-surface-variant [overflow-wrap:anywhere]">{{
                                        item.createdBy.userId === myId()
                                            ? texts.createdByYou
                                            : texts.createdBy(item.createdBy.name)
                                    }}</span>
                                    <span class="font-label text-label-md text-on-surface-variant tabular-nums">{{
                                        texts.invitationDates(
                                            item.createdAt | zxDate: "medium",
                                            item.expiresAt | zxDate: "medium"
                                        )
                                    }}</span>
                                </div>
                                <button
                                    type="button"
                                    [class]="revokeClasses"
                                    [attr.aria-disabled]="busy() === item.id ? 'true' : null"
                                    [attr.aria-label]="texts.revokeFor(index + 1, item.createdAt | zxDate: 'medium')"
                                    (click)="revoke(item)"
                                >
                                    {{ texts.revoke }}
                                </button>
                            </div>
                            @if (failure()?.id === item.id) {
                                <zx-alert variant="error" class="zx-content-in">{{ failure()?.message }}</zx-alert>
                            }
                        </li>
                    }
                </ul>
            } @else {
                <zx-skeleton kind="list" [rows]="2" />
            }
        </section>
    `,
})
export class PendingInvitationsComponent implements OnInit {
    private readonly api = inject(InvitationsApi);
    private readonly auth = inject(AuthService);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);
    private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");
    private attempt = 0;

    readonly groupId = input.required<string>();

    protected readonly texts = GROUP_TEXTS;
    // aria-disabled y no disabled: el diálogo de confirmación devuelve el foco a este botón al cerrarse.
    protected readonly revokeClasses =
        `${buttonClasses("secondary")} self-start sm:self-center aria-disabled:cursor-not-allowed ` +
        "aria-disabled:bg-surface-container aria-disabled:text-on-surface-variant";
    protected readonly items = signal<PendingInvitation[] | null>(null);
    protected readonly error = signal<unknown>(null);
    protected readonly busy = signal<string | null>(null);
    protected readonly failure = signal<{ id: string; message: string } | null>(null);
    protected readonly myId = () => this.auth.user()?.id ?? null;

    constructor() {
        onModalOutcome(["invitation-saved"], (event) => {
            if (event.id === this.groupId()) {
                void this.fetch();
            }
        });
    }

    ngOnInit(): void {
        this.load();
    }

    protected load(): void {
        this.items.set(null);
        void this.fetch();
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }

    protected async revoke(item: PendingInvitation): Promise<void> {
        if (this.busy() !== null) {
            return;
        }
        this.busy.set(item.id);
        this.failure.set(null);
        const accepted = await this.confirm.confirm({
            title: GROUP_TEXTS.revokeTitle,
            message: GROUP_TEXTS.revokeMessage,
            confirmLabel: GROUP_TEXTS.revoke,
            destructive: true,
            icon: "link_off",
        });
        if (!accepted) {
            this.busy.set(null);
            return;
        }
        try {
            await firstValueFrom(this.api.revoke(this.groupId(), item.id));
            this.items.update((list) => list?.filter((entry) => entry.id !== item.id) ?? null);
            this.toasts.show({ variant: "success", message: GROUP_TEXTS.revoked });
            this.heading().nativeElement.focus();
            void this.fetch();
        } catch (error) {
            if (error instanceof ApiError && error.status === 404) {
                this.toasts.show({ variant: "error", message: GROUP_TEXTS.invitationGone });
                this.heading().nativeElement.focus();
                void this.fetch();
            } else {
                this.failure.set({ id: item.id, message: describeApiError(error) });
            }
        } finally {
            this.busy.set(null);
        }
    }

    // Recargar tras un alta no vacía la lista: solo la primera carga muestra el esqueleto.
    private async fetch(): Promise<void> {
        const current = ++this.attempt;
        this.error.set(null);
        try {
            const { data } = await firstValueFrom(this.api.list(this.groupId()));
            if (current === this.attempt) {
                this.items.set(data);
            }
        } catch (error) {
            if (current === this.attempt) {
                this.error.set(error);
            }
        }
    }
}
