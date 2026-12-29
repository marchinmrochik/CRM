export class OperationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    /** The owner may start the operation again. */
    public readonly retryable = false,
    /** The worker starts it again by itself while attempts remain. */
    public readonly automatic = retryable,
  ) {
    super(message);
  }
}
