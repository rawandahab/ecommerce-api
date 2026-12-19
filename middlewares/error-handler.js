export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  // Upload problems (file too large, too many files, wrong file type) are the
  // client's fault, not a server error.
  const isUploadError = error.name === "MulterError" || error.http_code === 400;

  const statusCode = isUploadError
    ? 400
    : Number.isInteger(error.statusCode)
      ? error.statusCode
      : Number.isInteger(error.status)
        ? error.status
        : 500;
  const message = error.expose || statusCode < 500
    ? error.message
    : "Internal server error.";

  return res.status(statusCode).json({ message });
}
