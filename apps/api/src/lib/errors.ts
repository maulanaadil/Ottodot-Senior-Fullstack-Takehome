export type ErrorCode =
  | "VALIDATION"
  | "NOT_FOUND"
  | "ALREADY_CONFIRMED"
  | "CLASS_FULL"
  | "INVALID_STATE"
  | "CONFLICT"
  | "INTERNAL";

export type HttpStatus = 400 | 402 | 404 | 409 | 422 | 500;

/**
 * Expected business failures (duplicate booking, full class, bad state
 * transitions). The route layer maps these to HTTP responses; anything else
 * that escapes is a bug and becomes a 500.
 */
export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly httpStatus: HttpStatus,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
