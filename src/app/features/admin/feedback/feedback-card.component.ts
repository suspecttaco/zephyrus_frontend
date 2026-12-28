import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    Injector,
    afterNextRender,
    computed,
    effect,
    inject,
    input,
    linkedSignal,
    output,
    signal,
    untracked,
    viewChild,
} from "@angular/core";
import { FEEDBACK_STATUS_LABELS, FEEDBACK_TYPE_LABELS, type Feedback, type FeedbackStatus } from "@app/core/feedback";
import {
    AvatarComponent,
    BadgeComponent,
    DisclosureComponent,
    NOW,
    SegmentedControlComponent,
    TIME_ZONE,
    ValueFlashDirective,
    formatDate,
    formatTime,
    type BadgeTone,
} from "@app/shared";
import { ADMIN_TEXTS } from "../admin-texts";
import { FOCUS_RING } from "../admin-ui";

const EXCERPT_CHARS = 280;
const EXCERPT_LINES = 4;

const TYPE_STYLES = {
    BUG: { tone: "warning", icon: "bug_report" },
    IDEA: { tone: "info", icon: "lightbulb" },
    OTHER: { tone: "neutral", icon: "chat" },
} as const satisfies Record<Feedback["type"], { tone: BadgeTone; icon: string }>;

const STATUS_STYLES = {
    NEW: { tone: "info", icon: "fiber_new" },
    READ: { tone: "neutral", icon: "done" },
    RESOLVED: { tone: "success", icon: "task_alt" },
} as const satisfies Record<FeedbackStatus, { tone: BadgeTone; icon: string }>;

export function excerpt(message: string): string {
    const lines = message.split("\n");
    const head = lines.slice(0, EXCERPT_LINES).join("\n");
    const characters = Array.from(head);
    if (lines.length <= EXCERPT_LINES && characters.length <= EXCERPT_CHARS) {
        return message;
    }
    return `${characters.slice(0, EXCERPT_CHARS).join("").trimEnd()}…`;
}

@Component({
    selector: "zx-feedback-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, BadgeComponent, DisclosureComponent, SegmentedControlComponent, ValueFlashDirective],
    host: { class: "block min-w-0", "data-testid": "feedback-card" },
    template: `
        <article
            class="flex min-w-0 flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md"
        >
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div class="flex flex-wrap items-center gap-gutter-xs">
                    <zx-badge data-testid="type-badge" [tone]="typeStyle().tone" [icon]="typeStyle().icon">{{
                        typeName()
                    }}</zx-badge>
                    <zx-badge
                        data-testid="status-badge"
                        [zxValueFlash]="item().status"
                        [tone]="statusStyle().tone"
                        [icon]="statusStyle().icon"
                        >{{ statusName() }}</zx-badge
                    >
                </div>
                <time
                    class="font-label text-label-md tabular-nums text-on-surface-variant"
                    [attr.datetime]="item().createdAt"
                    >{{ stamp() }}</time
                >
            </div>
            <div class="flex min-w-0 items-center gap-gutter-sm">
                <zx-avatar size="mid" [name]="item().author.name" />
                <div class="flex min-w-0 flex-col">
                    <span class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]">{{
                        item().author.name
                    }}</span>
                    <span class="font-mono text-body-md text-on-surface-variant [overflow-wrap:anywhere]">{{
                        item().author.email
                    }}</span>
                </div>
            </div>
            @if (expanded()) {
                <p
                    class="zx-content-in m-0 whitespace-pre-wrap text-body-md text-on-surface [overflow-wrap:anywhere]"
                    data-testid="message"
                    [textContent]="item().message"
                ></p>
            } @else {
                <p
                    class="m-0 whitespace-pre-wrap text-body-md text-on-surface [overflow-wrap:anywhere]"
                    data-testid="message"
                    [textContent]="short()"
                ></p>
            }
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
            <zx-disclosure [label]="texts.details">
                <dl class="m-0 flex flex-col gap-gutter-xs text-body-md">
                    @for (detail of details(); track detail.label) {
                        <div class="flex flex-wrap gap-x-gutter-sm">
                            <dt class="text-on-surface-variant">{{ detail.label }}</dt>
                            <dd class="m-0 min-w-0 text-on-surface [overflow-wrap:anywhere]">{{ detail.value }}</dd>
                        </div>
                    }
                </dl>
            </zx-disclosure>
            <zx-segmented-control
                #control
                size="md"
                [label]="texts.statusOf(item().author.name)"
                [options]="statuses"
                [value]="selected()"
                [disabled]="busy()"
                (valueChange)="choose($event)"
            />
        </article>
    `,
})
export class FeedbackCardComponent {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly injector = inject(Injector);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly control = viewChild.required("control", { read: SegmentedControlComponent });

    readonly item = input.required<Feedback>();
    readonly busy = input(false);
    readonly statusChange = output<FeedbackStatus>();

    protected readonly texts = ADMIN_TEXTS.feedback;
    protected readonly ring = FOCUS_RING;
    protected readonly statuses = (Object.keys(FEEDBACK_STATUS_LABELS) as FeedbackStatus[]).map((value) => ({
        value,
        label: FEEDBACK_STATUS_LABELS[value],
    }));
    protected readonly expanded = signal(false);
    protected readonly short = computed(() => excerpt(this.item().message));
    protected readonly long = computed(() => this.short() !== this.item().message);
    protected readonly typeName = computed(() => FEEDBACK_TYPE_LABELS[this.item().type]);
    protected readonly typeStyle = computed(() => TYPE_STYLES[this.item().type]);
    protected readonly statusName = computed(() => FEEDBACK_STATUS_LABELS[this.item().status]);
    protected readonly statusStyle = computed(() => STATUS_STYLES[this.item().status]);
    protected readonly selected = linkedSignal<string>(() => this.item().status);
    protected readonly stamp = computed(() => {
        const at = this.item().createdAt;
        const day = formatDate(at, { now: this.now(), timeZone: this.timeZone }, "medium");
        return `${day}, ${formatTime(at, { timeZone: this.timeZone })}`;
    });
    protected readonly details = computed(() => {
        const { page, appVersion, screenWidth, screenHeight, userAgent } = this.item();
        const size =
            screenWidth === null || screenHeight === null ? null : this.texts.windowSize(screenWidth, screenHeight);
        return [
            { label: this.texts.screen, value: page ?? ADMIN_TEXTS.empty },
            { label: this.texts.version, value: appVersion ?? ADMIN_TEXTS.empty },
            { label: this.texts.window, value: size ?? ADMIN_TEXTS.empty },
            { label: this.texts.browser, value: userAgent ?? ADMIN_TEXTS.empty },
        ];
    });

    private hadFocus = false;
    private sending = false;

    constructor() {
        effect(() => {
            const busy = this.busy();
            untracked(() => {
                if (this.sending && !busy) {
                    this.settle();
                }
                this.sending = busy;
            });
        });
    }

    protected choose(status: string): void {
        this.hadFocus = this.host.nativeElement.contains(document.activeElement);
        this.selected.set(status);
        this.statusChange.emit(status as FeedbackStatus);
    }

    // Sin cambio confirmado el control vuelve al estado real; deshabilitarlo le había quitado el foco.
    private settle(): void {
        this.selected.set(this.item().status);
        if (!this.hadFocus) {
            return;
        }
        afterNextRender(
            () => {
                if (document.activeElement === document.body) {
                    this.control().focus({ preventScroll: true });
                }
            },
            { injector: this.injector },
        );
    }
}
