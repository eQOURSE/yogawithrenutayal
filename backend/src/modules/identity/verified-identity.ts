export interface VerifiedIdentity {
  uid: string;
  signInProvider: string;
  phoneNumber?: string;
  email?: string;
  emailVerified: boolean;
  authTime: Date;
  issuedAt: Date;
  expiresAt: Date;
}
