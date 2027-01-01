import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { parseBlocks } from "@app/core/release-notes/release-note-model";
import { DatePipe } from "../format/date.pipe";

const HEADING = "m-0 font-label text-title-md text-on-surface";

@Component({
    selector: "zx-release-note-body",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe],
    host: { class: "flex min-w-0 flex-col gap-gutter-xs [overflow-wrap:anywhere]" },
    template: `
        @if (level() === 2) {
            <h2 class="${HEADING}">{{ date() | zxDate: "medium" }}</h2>
        } @else {
            <h3 class="${HEADING}">{{ date() | zxDate: "medium" }}</h3>
        }
        @for (block of blocks(); track $index) {
            @if (block.kind === "list") {
                <ul class="m-0 flex list-disc flex-col gap-gutter-xs pl-gutter-lg">
                    @for (item of block.items; track $index) {
                        <li
                            class="whitespace-pre-wrap font-body text-body-md text-on-surface"
                            [textContent]="item"
                        ></li>
                    }
                </ul>
            } @else {
                <p
                    class="m-0 whitespace-pre-wrap font-body text-body-md text-on-surface"
                    [textContent]="block.text"
                ></p>
            }
        }
    `,
})
export class ReleaseNoteBodyComponent {
    readonly date = input.required<string>();
    readonly text = input.required<string>();
    readonly level = input<2 | 3>(3);

    protected readonly blocks = computed(() => parseBlocks(this.text()));
}
