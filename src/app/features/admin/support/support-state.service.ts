import { Injectable, inject } from "@angular/core";
import { SupportApi, type SupportListQuery } from "@app/core/account-support/support-api.service";
import type { SupportAccount, SupportRequestPage } from "@app/core/account-support/support-model";
import { ApiError } from "@app/core/api";
import { firstValueFrom } from "rxjs";
import { AdminAccess } from "../admin-access.service";
import { ADMIN_PAGE_SIZE } from "../admin-api.service";
import { AdminBlock } from "../admin-block";

type ListQuery = Omit<SupportListQuery, "limit">;

@Injectable()
export class SupportState {
    private readonly api = inject(SupportApi);
    private readonly access = inject(AdminAccess);
    private query: ListQuery | null = null;
    private userId: string | null = null;

    private readonly forbidden = (error: unknown) => {
        if (error instanceof ApiError && error.status === 403) {
            void this.access.handleForbidden();
        }
    };

    readonly list = new AdminBlock<SupportRequestPage>(this.forbidden);
    readonly account = new AdminBlock<SupportAccount>(this.forbidden);

    loadList(query: ListQuery): void {
        this.query = query;
        this.list.load(this.api.requests({ ...query, limit: ADMIN_PAGE_SIZE }));
    }

    loadAccount(userId: string): void {
        if (userId !== this.userId) {
            this.account.reset();
            this.list.reset();
        }
        this.userId = userId;
        this.account.load(this.api.account(userId));
    }

    async readAccount(userId: string): Promise<SupportAccount | null> {
        try {
            const account = await firstValueFrom(this.api.account(userId));
            this.account.update(() => account);
            return account;
        } catch {
            return null;
        }
    }

    reload(): void {
        if (this.userId !== null) {
            this.account.reload(this.api.account(this.userId));
        }
        if (this.query !== null) {
            this.list.reload(this.api.requests({ ...this.query, limit: ADMIN_PAGE_SIZE }));
        }
    }
}
