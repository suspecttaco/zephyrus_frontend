import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import type { ManagedReleaseNote } from "@app/core/release-notes/release-note-model";
import { BadgeComponent, NOW, TIME_ZONE, formatDate, formatTime } from "@app/shared";
import { ReleaseNoteBodyComponent } from "@app/shared/release-note-body/release-note-body.component";
import { ADMIN_TEXTS } from "../admin-texts";
import { FOCUS_RING, PILL_BUTTON } from "../admin-ui";
import { excerpt } from "../excerpt";

@Component({
    selector: "zx-news-admin-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, ReleaseNoteBodyComponent],
    host: { class: "block min-w-0", "data-testid": "news-card" },
    template: `
        <article
            class="flex min-w-0 flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md"
        >
            <div class="flex flex-wrap items-center gap-gutter-xs">
                <zx-badge
                    data-testid="status-badge"
                    [tone]="published() ? 'success' : 'neutral'"
                    [icon]="published() ? 'campaign' : 'edit_note'"
                    >{{ texts.status[item().status] }}</zx-badge
                >
                @if (!item().announce) {
                    <zx-badge data-testid="silent-badge" icon="notifications_off">{{ texts.silent }}</zx-badge>
                }
            </div>
            <zx-release-note-body [date]="item().date" [text]="expanded() ? item().text : short()" />
            @if (long()) {
                <button
                    type="button"
                    class="inline-flex min-h-11 items-center self-start rounded font-label text-label-md text-primary underline underline-offset-4"
                    [class]="ring"
                    data-testid="expand"
                    [attr.aria-expanded]="expanded()"
                    (click)="expanded.set(!expanded())"
                >
                    {{ expanded() ? texts.collapse : texts.expand }}
                </button>
            }
            @if (firstPublished(); as stamp) {
                <p class="m-0 font-label text-label-md text-on-surface-variant" data-testid="first-published">
                    {{ texts.firstPublished(stamp) }}
                </p>
            }
            <div class="flex flex-wrap items-center gap-gutter-sm">
                <button
                    type="button"
                    data-testid="edit"
                    [class]="pill"
                    [attr.aria-label]="texts.editOf(day())"
                    [attr.aria-disabled]="busy() ? 'true' : null"
                    (click)="emit(edit)"
                >
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">edit</span>
                    <span>{{ texts.edit }}</span>
                </button>
                <button
                    type="button"
                    data-testid="toggle-publish"
                    [class]="pill"
                    [attr.aria-label]="published() ? texts.withdrawOf(day()) : texts.publishOf(day())"
                    [attr.aria-disabled]="busy() ? 'true' : null"
                    [attr.aria-busy]="busy() ? 'true' : null"
                    (click)="emit(published() ? withdraw : publish)"
                >
                    <span
                        class="material-symbols-outlined text-[16px]"
                        [class.animate-spin]="busy()"
                        [class.motion-reduce:animate-none]="busy()"
                        aria-hidden="true"
                        >{{ busy() ? "progress_activity" : published() ? "visibility_off" : "campaign" }}</span
                    >
                    <span>{{ published() ? texts.withdraw : texts.publish }}</span>
                </button>
                @if (!published()) {
                    <button
                        type="button"
                        data-testid="remove"
                        [class]="pill"
                        [attr.aria-label]="texts.removeOf(day())"
                        [attr.aria-disabled]="busy() ? 'true' : null"
                        (click)="emit(remove)"
                    >
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>
                        <span>{{ texts.remove }}</span>
                    </button>
                }
            </div>
        </article>
    `,
})
export class NewsAdminCardComponent {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly item = input.required<ManagedReleaseNote>();
    readonly busy = input(false);
    readonly edit = output();
    readonly publish = output();
    readonly withdraw = output();
    readonly remove = output();

    protected readonly texts = ADMIN_TEXTS.news;
    protected readonly ring = FOCUS_RING;
    protected readonly pill = PILL_BUTTON;
    protected readonly expanded = signal(false);
    protected readonly published = computed(() => this.item().status === "PUBLISHED");
    protected readonly short = computed(() => excerpt(this.item().text));
    protected readonly long = computed(() => this.short() !== this.item().text);

    protected day(): string {
        return formatDate(this.item().date, { now: this.now(), timeZone: this.timeZone }, "medium");
    }

    protected firstPublished(): string | null {
        const at = this.item().firstPublishedAt;
        if (at === null) {
            return null;
        }
        const day = formatDate(at, { now: this.now(), timeZone: this.timeZone }, "medium");
        return `${day}, ${formatTime(at, { timeZone: this.timeZone })}`;
    }

    // Ocupada, la fila ignora los toques pero conserva el foco.
    protected emit(action: { emit: () => void }): void {
        if (!this.busy()) {
            action.emit();
        }
    }
}
