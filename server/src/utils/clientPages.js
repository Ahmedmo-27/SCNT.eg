const fs = require("fs");
const path = require("path");

/** Pages that exist only in the client router, so they have no prerendered file. */
const CLIENT_ONLY_ROUTES = new Set([
  "/checkout",
  "/login",
  "/register",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/profile",
  "/profile/rewards",
  "/profile/details",
  "/admin",
]);

/**
 * Picks the HTML file and status for a page request, so unknown URLs are real 404s.
 * `productExists` covers products added in the admin after the last build.
 */
const resolveClientPage = async (clientDist, urlPath, productExists) => {
  // index.html carries the home page text, so every other fallback gets the empty shell.
  const shell = path.join(clientDist, "shell.html");
  const page = urlPath.toLowerCase().replace(/\/+$/, "") || "/";
  if (page === "/") return { status: 200, file: path.join(clientDist, "index.html") };
  if (CLIENT_ONLY_ROUTES.has(page)) return { status: 200, file: shell };

  // No dots or escapes allowed, so the path cannot leave clientDist.
  if (/^(\/[a-z0-9_-]+)+$/.test(page)) {
    const prerendered = path.join(clientDist, `${page}.html`);
    if (fs.existsSync(prerendered)) return { status: 200, file: prerendered };
  }

  // Slugs are free text in the admin, so look them up exactly as written.
  const slug = urlPath.match(/^(?:\/ar)?\/product\/([^/]+)\/?$/i)?.[1];
  if (!slug) return { status: 404, file: shell };
  try {
    return { status: (await productExists(decodeURIComponent(slug))) ? 200 : 404, file: shell };
  } catch (error) {
    // A database outage must not tell search engines that real products are gone.
    return { status: error instanceof URIError ? 404 : 200, file: shell };
  }
};

module.exports = { resolveClientPage };
