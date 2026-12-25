const { errorResponse } = require("../utils/apiResponse");
const logger = require("../utils/logger");
const { getClientIp } = require("./requestLogger");

/** What the visitor is told. Anything unexpected stays in the log, since it can describe our internals. */
const describeError = (err) => {
  if (err.statusCode) return [err.statusCode, err.message];
  if (err.name === "CastError") return [400, `Invalid ${err.path === "_id" ? "id" : err.path}`];
  if (err.name === "ValidationError") {
    return [400, Object.values(err.errors).map((e) => (e.name === "CastError" ? `Invalid ${e.path}` : e.message)).join(" ")];
  }
  if (err.code === 11000) return [409, `This ${Object.keys(err.keyPattern || {}).join(", ") || "value"} is already in use`];
  return [500, "Something went wrong. Please try again."];
};

const errorHandler = (err, req, res, next) => {
  const [statusCode, message] = describeError(err);

  logger.error(err.message || "Unhandled Request Error", {
    context: "error-handler",
    reqId: req?.id || null,
    method: req?.method || null,
    url: req?.originalUrl || req?.url || null,
    statusCode,
    ip: req ? getClientIp(req) : null,
    userId: req?.user?.userId || null,
    stack: err.stack,
    metadata: {
      errorName: err.name,
      errors: err.errors || null,
    },
  });

  res.status(statusCode).json(errorResponse(message));
};

module.exports = errorHandler;

