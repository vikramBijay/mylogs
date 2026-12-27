export interface CloudAuthState {
  loading: boolean;
  authenticated: boolean;
  configured: boolean;
  apiReachable: boolean;
  email: string | null;
  expiresAt: string | null;
  error: string | null;
}

export interface ApiSuccessEnvelope<T> {
  ok: true;
  data: T;
}

export interface ApiErrorEnvelope {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;
