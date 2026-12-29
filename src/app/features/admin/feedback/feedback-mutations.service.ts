import { Injectable, inject, signal } from "@angular/core";
import { describeApiError } from "@app/core/api";
import { FeedbackApi, type Feedback, type FeedbackStatus } from "@app/core/feedback";
import { ToastService } from "@app/shared";
import { AdminAccess } from "../admin-access.service";
import { SingleFlight } from "../admin-outcome";
import { ADMIN_TEXTS } from "../admin-texts";
import { FeedbackCount } from "./feedback-count.service";
import { FeedbackState } from "./feedback-state.service";

@Injectable()
export class FeedbackMutations {
    private readonly api = inject(FeedbackApi);
    private readonly state = inject(FeedbackState);
    private readonly count = inject(FeedbackCount);
    private readonly access = inject(AdminAccess);
    private readonly toast = inject(ToastService);
    private readonly flights = new SingleFlight();
    private readonly pending = signal<ReadonlySet<string>>(new Set());

    busy(id: string): boolean {
        return this.pending().has(id);
    }

    async setStatus(item: Feedback, status: FeedbackStatus): Promise<void> {
        if (status === item.status || this.busy(item.id)) {
            return;
        }
        this.pending.update((ids) => new Set(ids).add(item.id));
        const outcome = await this.flights.run(`feedback:${item.id}`, () => this.api.setStatus(item.id, status));
        this.pending.update((ids) => new Set([...ids].filter((id) => id !== item.id)));
        const texts = ADMIN_TEXTS.feedback;
        switch (outcome.kind) {
            case "ok":
                this.state.apply(outcome.value);
                this.count.refresh();
                this.toast.show({
                    variant: "success",
                    message: texts.markedMessage(texts.marked[outcome.value.status]),
                });
                break;
            case "forbidden":
                await this.access.handleForbidden();
                break;
            case "notFound":
                this.toast.show({ variant: "warning", message: texts.gone });
                this.refresh();
                break;
            case "failed":
                this.toast.show({ variant: "error", message: describeApiError(outcome.error) });
                if (outcome.unknownResult) {
                    this.refresh();
                }
                break;
            case "limited":
            case "invalid":
                this.toast.show({ variant: "error", message: describeApiError(outcome.error) });
                break;
            case "conflict":
                this.refresh();
                break;
        }
    }

    private refresh(): void {
        this.state.reload();
        this.count.refresh();
    }
}
