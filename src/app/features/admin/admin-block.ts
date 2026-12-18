import { signal } from "@angular/core";
import { Block } from "@app/shared";
import { finalize, type Observable } from "rxjs";

// `reload` conserva lo ya visible: un fallo deja los datos y marca `reloadFailed` en lugar de borrar la lista.
export class AdminBlock<T> {
    private readonly failed = signal(false);
    private readonly busy = signal(false);
    private readonly block: Block<T>;

    readonly state: Block<T>["state"];
    readonly loading: Block<T>["loading"];
    readonly reloadFailed = this.failed.asReadonly();
    readonly reloading = this.busy.asReadonly();

    constructor(private readonly onError: (error: unknown) => void) {
        this.block = new Block<T>(onError);
        this.state = this.block.state;
        this.loading = this.block.loading;
    }

    load(source: Observable<T>): void {
        this.failed.set(false);
        this.busy.set(false);
        this.block.load(source);
    }

    reload(source: Observable<T>): void {
        if (this.block.state().data === null) {
            this.load(source);
            return;
        }
        if (this.block.loading()) {
            return;
        }
        this.failed.set(false);
        this.busy.set(true);
        this.block.refresh(
            source.pipe(
                finalize(() => {
                    this.busy.set(false);
                }),
            ),
            (error) => {
                this.failed.set(true);
                this.onError(error);
            },
        );
    }

    update(change: (data: T) => T): void {
        this.block.update(change);
    }

    reset(): void {
        this.failed.set(false);
        this.busy.set(false);
        this.block.reset();
    }
}
