import { DIALOG_DATA, Dialog, DialogRef } from "@angular/cdk/dialog";
import { ChangeDetectionStrategy, Component, Injectable, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { describeApiError } from "@app/core/api";
import { ROLE_LABELS, type GlobalRole } from "@app/core/auth";
import {
    AlertComponent,
    BadgeComponent,
    ButtonComponent,
    CheckboxComponent,
    SelectFieldComponent,
    type SelectOption,
} from "@app/shared";
import { filter } from "rxjs";
import { exitDialog, openAdminDialog } from "../admin-dialog";
import type { AdminOutcome } from "../admin-outcome";
import { ADMIN_TEXTS } from "../admin-texts";
import {
    ROLE_CHOICES,
    ROLE_DESCRIPTIONS,
    ROLE_ICONS,
    ROLE_TONES,
    isDemotion,
    isPromotion,
    type UserRecord,
} from "./users-model";

export interface RoleDialogData {
    user: UserRecord;
    submit: (role: GlobalRole) => Promise<AdminOutcome<UserRecord>>;
}

const TITLE_ID = "zx-role-dialog-title";

@Component({
    selector: "zx-role-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, BadgeComponent, ButtonComponent, CheckboxComponent, SelectFieldComponent],
    host: {
        class: "block max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-y-auto bg-surface border border-outline-variant rounded-lg p-gutter-lg shadow-lg",
        "[class.zx-surface-in]": "!closing()",
        "[class.zx-surface-out]": "closing()",
    },
    template: `
        <form class="flex flex-col gap-gutter-md" novalidate (submit)="onSubmit($event)">
            <h2 [id]="titleId" class="m-0 font-title text-title-lg text-on-surface">{{ texts.title }}</h2>
            <div class="flex flex-col gap-gutter-xs">
                <p class="m-0 font-title text-title-md text-on-surface [overflow-wrap:anywhere]">
                    {{ data.user.name }}
                </p>
                <p class="m-0 text-body-md text-on-surface-variant [overflow-wrap:anywhere]">{{ data.user.email }}</p>
                <p class="m-0 flex flex-wrap items-center gap-gutter-xs text-body-md text-on-surface-variant">
                    {{ texts.current }}:
                    <zx-badge [tone]="currentTone" [icon]="currentIcon" data-testid="current-role">{{
                        currentLabel
                    }}</zx-badge>
                </p>
            </div>
            <zx-select-field
                data-autofocus
                [label]="texts.newRole"
                [options]="options"
                [value]="selected()"
                [hint]="description()"
                [invalid]="fieldError() !== null"
                [touched]="fieldError() !== null"
                [errors]="errors()"
                (valueChange)="choose($event)"
            />
            @if (needsConfirm()) {
                <div class="zx-pane zx-pane-in-forward" data-testid="role-warning">
                    <div class="flex min-h-0 flex-col gap-gutter-sm">
                        <zx-alert variant="warning" icon="warning">{{ warning() }}</zx-alert>
                        <zx-checkbox
                            data-testid="role-confirm"
                            [label]="confirmLabel()"
                            [checked]="confirmed()"
                            (checkedChange)="confirmed.set($event)"
                        />
                    </div>
                </div>
            }
            <div class="grid empty:hidden" aria-live="polite" role="status">
                @if (formError(); as message) {
                    <div class="zx-pane zx-pane-in-forward">
                        <div class="min-h-0">
                            <zx-alert variant="error" data-testid="role-error">{{ message }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                <button zxButton type="button" variant="secondary" data-testid="role-cancel" (click)="finish(false)">
                    {{ cancel }}
                </button>
                <button
                    zxButton
                    type="submit"
                    data-testid="role-save"
                    [disabled]="!canSave()"
                    [loading]="sending()"
                    [loadingLabel]="working"
                >
                    {{ retrying() ? texts.retry : texts.save }}
                </button>
            </div>
        </form>
    `,
})
export class RoleDialogComponent {
    private readonly ref = inject<DialogRef<boolean, RoleDialogComponent>>(DialogRef);
    protected readonly data = inject<RoleDialogData>(DIALOG_DATA);

    protected readonly texts = ADMIN_TEXTS.roleDialog;
    protected readonly cancel = ADMIN_TEXTS.cancel;
    protected readonly working = ADMIN_TEXTS.working;
    protected readonly titleId = TITLE_ID;
    protected readonly currentLabel = ROLE_LABELS[this.data.user.role];
    protected readonly currentTone = ROLE_TONES[this.data.user.role];
    protected readonly currentIcon = ROLE_ICONS[this.data.user.role];
    protected readonly options: readonly SelectOption[] = ROLE_CHOICES.map((role) => ({
        value: role,
        label: ROLE_LABELS[role],
    }));
    protected readonly selected = signal<GlobalRole>(this.data.user.role);
    protected readonly confirmed = signal(false);
    protected readonly sending = signal(false);
    protected readonly closing = signal(false);
    protected readonly retrying = signal(false);
    protected readonly formError = signal<string | null>(null);
    protected readonly fieldError = signal<string | null>(null);

    protected readonly description = computed(() => ROLE_DESCRIPTIONS[this.selected()]);
    protected readonly promotion = computed(() => isPromotion(this.data.user.role, this.selected()));
    protected readonly demotion = computed(() => isDemotion(this.data.user.role, this.selected()));
    protected readonly needsConfirm = computed(() => this.promotion() || this.demotion());
    protected readonly warning = computed(() => (this.promotion() ? this.texts.promote : this.texts.demote));
    protected readonly confirmLabel = computed(() =>
        this.promotion()
            ? this.texts.confirmPromote(this.data.user.name)
            : this.texts.confirmDemote(this.data.user.name),
    );
    protected readonly canSave = computed(
        () => this.selected() !== this.data.user.role && !this.sending() && (!this.needsConfirm() || this.confirmed()),
    );
    protected readonly errors = computed(() => {
        const message = this.fieldError();
        return message === null ? [] : [{ kind: "role", message }];
    });

    constructor() {
        this.ref.backdropClick.subscribe(() => {
            void this.finish(false);
        });
        this.ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            void this.finish(false);
        });
    }

    protected choose(value: string): void {
        this.selected.set(value as GlobalRole);
        this.confirmed.set(false);
        this.fieldError.set(null);
        this.formError.set(null);
    }

    protected async onSubmit(event: Event): Promise<void> {
        event.preventDefault();
        if (!this.canSave()) {
            return;
        }
        this.sending.set(true);
        this.formError.set(null);
        this.fieldError.set(null);
        try {
            const outcome = await this.data.submit(this.selected());
            switch (outcome.kind) {
                case "ok":
                case "notFound":
                    await this.finish(outcome.kind === "ok");
                    return;
                case "conflict":
                    this.formError.set(this.selected() === "READER" ? this.texts.conflictReader : this.texts.conflict);
                    return;
                case "invalid":
                    this.fieldError.set(this.texts.invalidRole);
                    return;
                case "forbidden":
                    this.formError.set(this.texts.noPermission);
                    return;
                case "limited":
                    this.formError.set(describeApiError(outcome.error));
                    return;
                case "failed":
                    this.retrying.set(true);
                    this.formError.set(describeApiError(outcome.error));
                    return;
            }
        } finally {
            this.sending.set(false);
        }
    }

    protected finish(saved: boolean): Promise<void> {
        return exitDialog(this.ref, this.closing, saved);
    }
}

@Injectable({ providedIn: "root" })
export class RoleDialogService {
    private readonly dialog = inject(Dialog);
    private readonly router = inject(Router);

    // Devuelve si se guardó; con un 409 o un fallo de red el diálogo se queda abierto para corregir o cancelar.
    async open(data: RoleDialogData): Promise<boolean> {
        const result = await openAdminDialog<boolean, RoleDialogComponent>(
            this.dialog,
            this.router,
            RoleDialogComponent,
            data,
            { labelledBy: TITLE_ID, autoFocus: "[data-autofocus] select" },
        );
        return result === true;
    }
}
