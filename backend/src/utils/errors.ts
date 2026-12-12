export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class UpstreamError extends ApiError {
  constructor(message: string, status = 502) {
    super(status, message);
  }
}
