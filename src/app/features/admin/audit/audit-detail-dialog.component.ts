import { DIALOG_DATA, Dialog, DialogRef } from "@angular/cdk/dialog";
import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, Injectable, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { BadgeComponent, ButtonComponent, NOW, TIME_ZONE, ToastService, formatDate, formatTime } from "@app/shared";
import { filter } from "rxjs";
import { exitDialog, openAdminDialog } from "../admin-dialog";
import { ADMIN_TEXTS } from "../admin-texts";
import { actorLabel, diffFields, formatFieldValue, groupLabel, outcomeTone, type FieldValue } from "./audit-model";
import { actionLabel, entityLabel, reasonLabel, type AuditEntry } from "./audit-texts";

export interface AuditDetailData {
    entry: AuditEntry;
}

export interface AuditDetailResult {
    entityId: string;
}

interface FieldRow {
    key: string;
    changed: boolean;
    before: FieldValue;
    after: FieldValue;
}

const TITLE_ID = "zx-audit-detail-title";

@Component({
    selector: "zx-audit-detail-dialog",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, ButtonComponent, NgTemplateOutlet],
    host: {
        class: "block max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-3xl overflow-y-auto bg-surface border border-outline-variant rounded-lg p-gutter-lg shadow-lg",
        "[class.zx-surface-in]": "!closing()",
        "[class.zx-surface-out]": "closing()",
    },
    template: `
        <div class="flex flex-col gap-gutter-lg">
            <div class="flex items-start justify-between gap-gutter-sm">
                <h2 [id]="titleId" class="m-0 font-title text-title-lg text-on-surface [overflow-wrap:anywhere]">
                    {{ texts.title }}
                </h2>
                <button
                    type="button"
                    data-autofocus
                    data-testid="detail-close"
                    class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    [attr.aria-label]="close"
                    (click)="finish()"
                >
                    <span class="material-symbols-outlined text-title-lg" aria-hidden="true">close</span>
                </button>
            </div>

            <dl class="m-0 grid gap-gutter-md sm:grid-cols-2" data-testid="detail-fields">
                <div class="flex flex-col gap-gutter-xs">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.when }}</dt>
                    <dd class="m-0 text-body-md text-on-surface" data-testid="detail-when">{{ when() }}</dd>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.outcome }}</dt>
                    <dd class="m-0">
                        <zx-badge [tone]="outcome().tone" [icon]="outcome().icon" data-testid="detail-outcome">{{
                            outcome().label
                        }}</zx-badge>
                    </dd>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.action }}</dt>
                    <dd class="m-0 text-body-md text-on-surface [overflow-wrap:anywhere]" data-testid="detail-action">
                        {{ phrase() }}
                        <code class="block font-mono text-label-md text-on-surface-variant">{{ entry.action }}</code>
                    </dd>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.entity }}</dt>
                    <dd class="m-0 text-body-md text-on-surface" data-testid="detail-entity">
                        {{ entity() }}
                        <code class="block font-mono text-label-md text-on-surface-variant">{{ entry.entity }}</code>
                    </dd>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.actor }}</dt>
                    <dd class="m-0 text-body-md text-on-surface [overflow-wrap:anywhere]" data-testid="detail-actor">
                        {{ actor() }}
                    </dd>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.ip }}</dt>
                    <dd class="m-0 text-body-md text-on-surface" data-testid="detail-ip">
                        {{ entry.ipAddress ?? empty }}
                    </dd>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.eventId }}</dt>
                    <dd class="m-0 text-body-md text-on-surface" data-testid="detail-event">
                        <ng-container [ngTemplateOutlet]="plainId" [ngTemplateOutletContext]="{ id: entry.eventId }" />
                    </dd>
                </div>
                <div class="flex flex-col gap-gutter-xs">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.record }}</dt>
                    <dd class="m-0 text-body-md text-on-surface" data-testid="detail-record">
                        <ng-container [ngTemplateOutlet]="plainId" [ngTemplateOutletContext]="{ id: entry.entityId }" />
                    </dd>
                </div>
                @if (group(); as name) {
                    <div class="flex flex-col gap-gutter-xs">
                        <dt class="font-label text-label-md text-on-surface-variant">{{ texts.group }}</dt>
                        <dd
                            class="m-0 text-body-md text-on-surface [overflow-wrap:anywhere]"
                            data-testid="detail-group"
                        >
                            {{ name }}
                        </dd>
                    </div>
                }
            </dl>

            @if (hasSecurity()) {
                <section
                    class="flex flex-col gap-gutter-sm"
                    aria-labelledby="detail-security"
                    data-testid="detail-security"
                >
                    <h3 id="detail-security" class="m-0 font-title text-title-md text-on-surface">
                        {{ texts.security }}
                    </h3>
                    <dl class="m-0 grid gap-gutter-md sm:grid-cols-2">
                        @if (entry.reason; as reason) {
                            <div class="flex flex-col gap-gutter-xs">
                                <dt class="font-label text-label-md text-on-surface-variant">{{ texts.reason }}</dt>
                                <dd class="m-0 text-body-md text-on-surface" data-testid="detail-reason">
                                    {{ reasonText(reason) }}
                                </dd>
                            </div>
                        }
                        @if (entry.resource; as resource) {
                            <div class="flex flex-col gap-gutter-xs">
                                <dt class="font-label text-label-md text-on-surface-variant">{{ texts.resource }}</dt>
                                <dd
                                    class="m-0 font-mono text-body-md text-on-surface [overflow-wrap:anywhere]"
                                    data-testid="detail-resource"
                                >
                                    {{ resource }}
                                </dd>
                            </div>
                        }
                        @if (entry.subject; as subject) {
                            <div class="flex flex-col gap-gutter-xs">
                                <dt class="font-label text-label-md text-on-surface-variant">{{ texts.subject }}</dt>
                                <dd class="m-0 text-body-md text-on-surface" data-testid="detail-subject">
                                    <code class="font-mono">{{ subject }}</code>
                                    <span class="block font-label text-label-md text-on-surface-variant">{{
                                        texts.subjectHelp
                                    }}</span>
                                </dd>
                            </div>
                        }
                    </dl>
                </section>
            }

            @if (entry.before !== null || entry.after !== null) {
                <div class="grid gap-gutter-lg sm:grid-cols-2" data-testid="detail-diff">
                    @for (side of sides; track side.id) {
                        <section
                            class="flex min-w-0 flex-col gap-gutter-sm"
                            [attr.aria-labelledby]="'detail-' + side.id"
                        >
                            <h3 [id]="'detail-' + side.id" class="m-0 font-title text-title-md text-on-surface">
                                {{ side.label }}
                            </h3>
                            @if ((side.id === "before" ? entry.before : entry.after) === null) {
                                <p class="m-0 text-body-md text-on-surface-variant">{{ side.empty }}</p>
                            } @else {
                                <dl class="m-0 flex flex-col gap-gutter-sm" [attr.data-testid]="'diff-' + side.id">
                                    @for (field of fields(); track field.key) {
                                        <div
                                            class="flex min-w-0 flex-col gap-gutter-xs rounded-md border border-outline-variant p-gutter-sm"
                                            [class.bg-surface-container-low]="field.changed"
                                            data-testid="diff-field"
                                        >
                                            <dt
                                                class="flex flex-wrap items-center gap-gutter-xs font-label text-label-md text-on-surface-variant"
                                            >
                                                <span class="[overflow-wrap:anywhere]">{{ field.key }}</span>
                                                @if (field.changed && entry.before !== null && entry.after !== null) {
                                                    <zx-badge tone="warning" icon="edit" data-testid="changed-mark">{{
                                                        texts.changed
                                                    }}</zx-badge>
                                                }
                                            </dt>
                                            <dd class="m-0 text-body-md text-on-surface [overflow-wrap:anywhere]">
                                                <ng-container
                                                    [ngTemplateOutlet]="valueTpl"
                                                    [ngTemplateOutletContext]="{
                                                        value: side.id === 'before' ? field.before : field.after,
                                                        slot: side.id + ':' + field.key,
                                                    }"
                                                />
                                            </dd>
                                        </div>
                                    }
                                </dl>
                            }
                        </section>
                    }
                </div>
            }

            <p class="m-0 font-label text-label-md text-on-surface-variant">{{ texts.privacy }}</p>

            <div class="flex flex-col-reverse gap-gutter-sm sm:flex-row sm:justify-end">
                <button zxButton type="button" variant="secondary" data-testid="detail-dismiss" (click)="finish()">
                    {{ close }}
                </button>
                @if (entry.entityId !== null) {
                    <button zxButton type="button" data-testid="view-record" (click)="viewRecord()">
                        {{ texts.viewRecord }}
                    </button>
                }
            </div>
        </div>

        <ng-template #plainId let-id="id">
            @if (id) {
                <span class="inline-flex flex-wrap items-center gap-gutter-xs">
                    <code class="font-mono text-label-md [overflow-wrap:anywhere]">{{ id }}</code>
                    <button
                        type="button"
                        [class]="copyClass"
                        data-testid="copy"
                        [attr.aria-label]="texts.copyOf(id)"
                        (click)="copy(id)"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">content_copy</span>
                    </button>
                </span>
            } @else {
                {{ empty }}
            }
        </ng-template>

        <ng-template #valueTpl let-value="value" let-slot="slot">
            @switch (value.kind) {
                @case ("id") {
                    <span class="inline-flex flex-wrap items-center gap-gutter-xs">
                        <code class="font-mono text-label-md" [attr.title]="value.full">…{{ value.short }}</code>
                        <button
                            type="button"
                            [class]="copyClass"
                            data-testid="copy"
                            [attr.aria-label]="texts.copyOf(value.full)"
                            (click)="copy(value.full)"
                        >
                            <span class="material-symbols-outlined text-title-md" aria-hidden="true">content_copy</span>
                        </button>
                    </span>
                }
                @case ("json") {
                    <code class="font-mono text-label-md">{{
                        isOpen(slot) || !value.truncated ? value.full : value.text
                    }}</code>
                    @if (value.truncated) {
                        <button type="button" [class]="copyClass" data-testid="expand" (click)="toggle(slot)">
                            {{ isOpen(slot) ? texts.collapse : texts.expand }}
                        </button>
                    }
                }
                @default {
                    {{ value.text }}
                }
            }
        </ng-template>
    `,
})
export class AuditDetailDialogComponent {
    private readonly ref = inject<DialogRef<AuditDetailResult, AuditDetailDialogComponent>>(DialogRef);
    private readonly directory = inject(MemberDirectory);
    private readonly groups = inject(ActiveGroup);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly toast = inject(ToastService);
    private readonly data = inject<AuditDetailData>(DIALOG_DATA);
    private readonly open = signal<ReadonlySet<string>>(new Set());

    protected readonly entry = this.data.entry;
    protected readonly texts = ADMIN_TEXTS.detail;
    protected readonly close = ADMIN_TEXTS.close;
    protected readonly empty = ADMIN_TEXTS.empty;
    protected readonly titleId = TITLE_ID;
    protected readonly closing = signal(false);
    protected readonly copyClass =
        "inline-flex min-h-11 min-w-11 items-center justify-center rounded px-gutter-xs font-label text-label-md text-primary hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
    protected readonly sides = [
        { id: "before", label: ADMIN_TEXTS.detail.before, empty: ADMIN_TEXTS.detail.noBefore },
        { id: "after", label: ADMIN_TEXTS.detail.after, empty: ADMIN_TEXTS.detail.noAfter },
    ] as const;

    protected readonly phrase = computed(() => actionLabel(this.entry.action));
    protected readonly entity = computed(() => entityLabel(this.entry.entity));
    protected readonly outcome = computed(() => outcomeTone(this.entry.outcome));
    protected readonly actor = computed(() => actorLabel(this.entry.actorId, (id) => this.directory.nameOf(id)));
    protected readonly group = computed(() => groupLabel(this.entry.groupId, this.groups.groups()));
    protected readonly hasSecurity = computed(
        () => this.entry.reason !== null || this.entry.resource !== null || this.entry.subject !== null,
    );
    protected readonly when = computed(() => {
        const ctx = { now: this.now(), timeZone: this.timeZone };
        const at = this.entry.occurredAt;
        return `${formatDate(at, ctx, "long")} · ${formatTime(at, { timeZone: this.timeZone })}`;
    });
    protected readonly fields = computed<FieldRow[]>(() => {
        const ctx = { now: this.now(), timeZone: this.timeZone };
        return diffFields(this.entry.before, this.entry.after).map((field) => ({
            key: field.key,
            changed: field.changed,
            before: formatFieldValue(field.key, field.before, ctx),
            after: formatFieldValue(field.key, field.after, ctx),
        }));
    });

    constructor() {
        this.ref.backdropClick.subscribe(() => {
            void this.finish();
        });
        this.ref.keydownEvents.pipe(filter((event) => event.key === "Escape")).subscribe((event) => {
            event.preventDefault();
            void this.finish();
        });
    }

    protected reasonText(reason: string): string {
        return reasonLabel(reason);
    }

    protected isOpen(slot: string): boolean {
        return this.open().has(slot);
    }

    protected toggle(slot: string): void {
        this.open.update((current) => {
            const next = new Set(current);
            if (!next.delete(slot)) {
                next.add(slot);
            }
            return next;
        });
    }

    protected async copy(text: string): Promise<void> {
        try {
            await navigator.clipboard.writeText(text);
            this.toast.show({ variant: "success", message: ADMIN_TEXTS.copied, durationMs: 2500 });
        } catch {
            this.toast.show({ variant: "error", message: ADMIN_TEXTS.copyFailed });
        }
    }

    protected viewRecord(): void {
        if (this.entry.entityId !== null) {
            void exitDialog(this.ref, this.closing, { entityId: this.entry.entityId });
        }
    }

    protected finish(): Promise<void> {
        return exitDialog(this.ref, this.closing);
    }
}

@Injectable({ providedIn: "root" })
export class AuditDetailService {
    private readonly dialog = inject(Dialog);
    private readonly router = inject(Router);

    open(data: AuditDetailData): Promise<AuditDetailResult | undefined> {
        return openAdminDialog<AuditDetailResult, AuditDetailDialogComponent>(
            this.dialog,
            this.router,
            AuditDetailDialogComponent,
            data,
            { labelledBy: TITLE_ID, autoFocus: "[data-autofocus]" },
        );
    }
}
