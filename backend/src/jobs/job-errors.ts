export class PermanentJobError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'PermanentJobError';
  }
}

export class RetryableJobError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'RetryableJobError';
  }
}

export class LeaseLostError extends Error {
  constructor() {
    super('Job lease lost');
    this.name = 'LeaseLostError';
  }
}
