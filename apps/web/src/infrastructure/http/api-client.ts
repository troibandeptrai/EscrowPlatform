import { API_BASE_URL } from "@/lib/app-runtime";

const RELATIVE_BASE_ORIGIN = "https://escrow-relative.invalid";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function getErrorDetails(payload: unknown): {
  message: string;
  code?: string;
} {
  if (typeof payload !== "object" || payload === null) {
    return { message: "API request failed." };
  }

  const record = payload as Record<string, unknown>;
  const rawMessage = record.message;

  const message = Array.isArray(rawMessage)
    ? rawMessage.filter((item): item is string => typeof item === "string").join(" ")
    : typeof rawMessage === "string"
      ? rawMessage
      : typeof record.error === "string"
        ? record.error
        : "API request failed.";

  return {
    message,
    code: typeof record.code === "string" ? record.code : undefined,
  };
}

export class ApiClient {
  private readonly baseUrl: string;

  constructor(baseUrl = API_BASE_URL) {
    const normalized = baseUrl.trim();

    if (!normalized) {
      throw new Error("API base URL must not be empty.");
    }

    // Same-origin mode:
    // Example: /api/v1
    // The browser sends requests to the current website origin.
    if (normalized.startsWith("/")) {
      if (normalized.startsWith("//")) {
        throw new Error("Protocol-relative API URLs are not allowed.");
      }

      let relativeUrl: URL;

      try {
        relativeUrl = new URL(normalized, RELATIVE_BASE_ORIGIN);
      } catch {
        throw new Error("Relative API base URL is invalid.");
      }

      if (
        relativeUrl.origin !== RELATIVE_BASE_ORIGIN
        || relativeUrl.search
        || relativeUrl.hash
      ) {
        throw new Error("Relative API base URL contains an invalid origin, query, or fragment.");
      }

      this.baseUrl = relativeUrl.pathname.replace(/\/+$/, "");
      return;
    }

    // Absolute mode:
    // Examples:
    // http://127.0.0.1:4000/api/v1
    // https://api.example.com/api/v1
    let parsed: URL;

    try {
      parsed = new URL(normalized);
    } catch {
      throw new Error("NEXT_PUBLIC_API_BASE_URL is not a valid URL.");
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("API URL must use HTTP or HTTPS.");
    }

    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new Error("API base URL must not contain credentials, query, or fragment.");
    }

    this.baseUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  }

  async request<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const headers = new Headers(init.headers);

    headers.set("Accept", "application/json");

    if (init.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${this.baseUrl}${normalizedPath}`, {
      ...init,
      headers,
      credentials: "include",
      cache: "no-store",
    });

    const responseText = await response.text();
    let payload: unknown = undefined;

    if (responseText) {
      try {
        payload = JSON.parse(responseText) as unknown;
      } catch {
        payload = responseText;
      }
    }

    if (!response.ok) {
      const details = getErrorDetails(payload);
      throw new ApiError(details.message, response.status, details.code);
    }

    return payload as T;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: "GET" });
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "POST",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
}

export const apiClient = new ApiClient();