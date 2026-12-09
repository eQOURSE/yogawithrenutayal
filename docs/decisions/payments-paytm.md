# Decision: Paytm Payment Gateway for launch payments

**Status:** Final. Decided by the project owner's team on 9 December 2026.
**Affects:** FR-034–060 (subscriptions, payments, renewals, promo codes, refunds), backend Phase 3 (Tasks 26–33).

## Decision

Launch subscription purchases, manual renewals and refunds go through **Paytm Payment Gateway**, using the client's **Paytm Business (merchant) account**. This follows SRS v1.3:

- The backend calculates the price, promo discount and GST, and creates a Paytm order (Initiate Transaction or Payment Link API) for the exact net amount in INR.
- Access is activated only after a checksum-verified Paytm `TXN_SUCCESS` event, confirmed with the Transaction Status API. The client's "payment success" is never trusted.
- Refunds use the Paytm Refund API, with status tracked as Initiated, Processed or Failed.
- Settlement goes to the client's bank account on Paytm's merchant settlement cycle (FR-043).
- Plan prices and promo codes are owned by the backend and managed by the owner in the admin panel. No store SKU or store coupon setup is needed.

## What this replaces

- `AGENTS.md` §4 and §5 and `docs/spec.md` (Phase 0 decisions and exit criteria, "Confirmed launch billing", "Confirmed owner controls", Phase 3 and the MVP boundary) previously described Apple In-App Purchase and Google Play Billing and excluded external payment checkout. They were updated to match this decision on 9 December 2026.
- Apple In-App Purchase, Google Play Billing and Cashfree are not used for launch, except where a store's distribution policy makes a native flow mandatory (SRS §10).

## What is still open

The payment provider is decided. These details are not, and each stays a `TODO(Phase0)` stub until it is:

| Item                                                                                                                                                                                                                       | FRs                    | Owner                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | -------------------------- |
| Checkout channel per platform, and App Store and Play Store policy compliance (Google Play User Choice Billing reporting on Android; compliant external or reader checkout on iOS with no prohibited in-app payment links) | FR-041                 | Product owner, development |
| GST treatment: prices inclusive or exclusive of GST, the merchant's registered state for the CGST/SGST versus IGST split, invoice and credit-note format                                                                   | FR-044, FR-045, FR-057 | Client finance             |
| Payment confirmed after the promo reservation has expired, and a missing webhook                                                                                                                                           | FR-042, FR-051         | Product owner, development |
| Plan period length (calendar month or fixed days)                                                                                                                                                                          | FR-034, FR-037         | Product owner              |
| IST basis of the three-day refund request window                                                                                                                                                                           | FR-053                 | Product owner              |

## Validation still required

Before production go-live, validate in the Paytm staging environment (SRS §11): server-side promo deduction, checksum generation and verification, idempotent `TXN_SUCCESS` and `TXN_FAILURE` webhook handling, expired or abandoned payment links, and Refund API reconciliation. Keep merchant keys in the cloud secret manager, separate per environment.
