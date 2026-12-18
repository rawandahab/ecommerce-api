export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const statusCode = Number.isInteger(error.statusCode)
    ? error.statusCode
    : Number.isInteger(error.status)
      ? error.status
      : 500;
  const message = error.expose || statusCode < 500
    ? error.message
    : "Internal server error.";

  return res.status(statusCode).json({ message });
}
