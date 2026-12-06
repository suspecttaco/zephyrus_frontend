import { HttpClient, HttpParams } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import type {
    HttpMethod,
    OperationRequestBodyContent,
    PathsWithMethod,
    ResponseObjectMap,
    SuccessResponse,
} from "openapi-typescript-helpers";
import { map, type Observable } from "rxjs";
import { API_BASE_URL } from "./api-config";
import type { paths } from "./generated/schema";

type Operation<P extends keyof paths, M extends HttpMethod> = NonNullable<paths[P][M & keyof paths[P]]>;

type ParamGroup<Op, K extends "path" | "query"> = Op extends { parameters: infer Q }
    ? NonNullable<K extends keyof Q ? Q[K] : never>
    : never;

type GroupField<Op, K extends "path" | "query"> = [ParamGroup<Op, K>] extends [never]
    ? Partial<Record<K, never>>
    : Op extends { parameters: infer Q }
      ? object extends Pick<Q, K & keyof Q>
          ? Partial<Record<K, ParamGroup<Op, K>>>
          : Record<K, ParamGroup<Op, K>>
      : never;

type ParamsOf<Op> = GroupField<Op, "path"> & GroupField<Op, "query">;

type BodyOf<Op> = OperationRequestBodyContent<Op>;

type Init<Op> = (object extends ParamsOf<Op> ? { params?: ParamsOf<Op> } : { params: ParamsOf<Op> }) &
    (undefined extends BodyOf<Op> ? { body?: BodyOf<Op> } : { body: BodyOf<Op> }) & {
        headers?: Record<string, string>;
    };

type InitArgs<Op> = object extends Init<Op> ? [init?: Init<Op>] : [init: Init<Op>];

export type ResponseBody<P extends keyof paths, M extends HttpMethod> = [
    SuccessResponse<ResponseObjectMap<Operation<P, M>>, "application/json">,
] extends [infer R]
    ? [R] extends [never]
        ? undefined
        : undefined extends R
          ? undefined
          : R
    : never;

type QueryValue = string | number | boolean | null | undefined;

interface RequestInit {
    params?: { path?: Record<string, unknown>; query?: Record<string, QueryValue | readonly QueryValue[]> };
    body?: unknown;
    headers?: Record<string, string>;
}

@Injectable({ providedIn: "root" })
export class ApiClient {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = inject(API_BASE_URL);

    get<P extends PathsWithMethod<paths, "get">>(path: P, ...init: InitArgs<Operation<P, "get">>) {
        return this.request<ResponseBody<P, "get">>("GET", path, init[0]);
    }

    post<P extends PathsWithMethod<paths, "post">>(path: P, ...init: InitArgs<Operation<P, "post">>) {
        return this.request<ResponseBody<P, "post">>("POST", path, init[0]);
    }

    put<P extends PathsWithMethod<paths, "put">>(path: P, ...init: InitArgs<Operation<P, "put">>) {
        return this.request<ResponseBody<P, "put">>("PUT", path, init[0]);
    }

    patch<P extends PathsWithMethod<paths, "patch">>(path: P, ...init: InitArgs<Operation<P, "patch">>) {
        return this.request<ResponseBody<P, "patch">>("PATCH", path, init[0]);
    }

    delete<P extends PathsWithMethod<paths, "delete">>(path: P, ...init: InitArgs<Operation<P, "delete">>) {
        return this.request<ResponseBody<P, "delete">>("DELETE", path, init[0]);
    }

    private request<T>(method: string, path: string, init: RequestInit | undefined): Observable<T> {
        const pathParams = init?.params?.path ?? {};
        const url = path.replace(/\{([^}]+)\}/g, (_match, name: string) =>
            encodeURIComponent(String(pathParams[name])),
        );
        return this.http
            .request<T | null>(method, this.baseUrl + url, {
                body: init?.body,
                params: toHttpParams(init?.params?.query),
                headers: init?.headers,
                observe: "body",
                responseType: "json",
            })
            .pipe(map((body) => (body ?? undefined) as T));
    }
}

function toHttpParams(query: NonNullable<RequestInit["params"]>["query"]): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query ?? {})) {
        const values = Array.isArray(value) ? (value as readonly QueryValue[]) : [value as QueryValue];
        for (const item of values) {
            if (item !== undefined && item !== null) {
                params = params.append(key, String(item));
            }
        }
    }
    return params;
}
