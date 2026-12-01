/** Application error with an i18n-able code. Messages are translated on the client by `errors.<code>`. */
export class AppError extends Error {
  constructor(
    public code: string,
    public status = 400,
    public params?: Record<string, unknown>,
  ) {
    super(code);
  }
}
export const notFound = (what = "record") => new AppError("not_found", 404, { what });
export const forbidden = (perm?: string) => new AppError("forbidden", 403, perm ? { perm } : undefined);
export const conflict = (code: string, params?: Record<string, unknown>) => new AppError(code, 409, params);
export const invalid = (code: string, params?: Record<string, unknown>) => new AppError(code, 422, params);
