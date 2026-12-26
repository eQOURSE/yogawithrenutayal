/**
 * Auth store — lightweight session state for the admin panel.
 * Uses in-memory persistence only (per security rules: no tokens in web storage).
 */

export interface StaffSession {
  readonly uid: string;
  readonly email: string;
  readonly role: string;
  readonly expiresAt: Date;
}

export interface AuthState {
  readonly session: StaffSession | null;
  readonly isAuthenticated: boolean;
  readonly isLoading: boolean;
}

export const initialAuthState: AuthState = {
  session: null,
  isAuthenticated: false,
  isLoading: true,
};
