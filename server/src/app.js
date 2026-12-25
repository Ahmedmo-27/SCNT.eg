const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");

const env = require("./config/env");
const routes = require("./routes");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");
const { requestLogger } = require("./middleware/requestLogger");
const optionalAuthMiddleware = require("./middleware/optionalAuthMiddleware");
const { resolveClientPage } = require("./utils/clientPages");
const Product = require("./models/Product");
const { buildRobotsTxt, buildSitemapXml, safeBaseUrl } = require("./utils/seoDocuments");

const app = express();

app.set("trust proxy", true);

const productionCanonicalOrigin = "https://www.scnt-eg.me";
const configuredSiteOrigin = safeBaseUrl(env.siteBaseUrl);
const canonicalOrigin = env.nodeEnv === "production" ? productionCanonicalOrigin : configuredSiteOrigin;
const canonicalHost = canonicalOrigin ? new URL(canonicalOrigin).host.toLowerCase() : "www.scnt-eg.me";
const apexHost = canonicalHost.replace(/^www\./, "");

function normalizeHost(value) {
  if (!value) return "";
  return String(value).trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

function buildCanonicalUrl(req) {
  if (!canonicalOrigin) return "";
  return `${canonicalOrigin}${req.originalUrl}`;
}

function resolveSiteUrl(req) {
  if (canonicalOrigin) return canonicalOrigin;

  const host = normalizeHost(req.get("host"));
  if (!host) return "";

  const forwardedProto = req.get("x-forwarded-proto");
  const protocol = forwardedProto ? forwardedProto.split(",")[0].trim() : req.protocol || "https";
  return `${protocol}://${host}`;
}

// Requests that skip Cloudflare could fake the visitor address that rate limits count.
// Health checks and the mail webhook, which has its own secret, may come from elsewhere.
app.use((req, res, next) => {
  const open = req.path === "/api/health" || req.path === "/api/mail/inbound";
  if (!env.originSecret || open || req.get("x-origin-secret") === env.originSecret) return next();
  return res.status(403).send("Forbidden");
});

app.use((req, res, next) => {
  const host = normalizeHost(req.get("host"));

  if (!host) {
    return next();
  }

  // Redirect apex domain (scnt-eg.me) to canonical www host in production.
  if (canonicalHost && apexHost && host === apexHost && host !== canonicalHost) {
    const target = buildCanonicalUrl(req);
    if (target) {
      return res.redirect(301, target);
    }
  }

  return next();
});

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors());
app.use(compression());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(optionalAuthMiddleware);
app.use(requestLogger);

app.get("/robots.txt", (req, res) => {
  const siteUrl = resolveSiteUrl(req);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.status(200).send(buildRobotsTxt(siteUrl));
});

app.get("/sitemap.xml", async (req, res, next) => {
  try {
    const siteUrl = resolveSiteUrl(req);
    const sitemap = await buildSitemapXml(siteUrl);
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.status(200).send(sitemap);
  } catch (error) {
    next(error);
  }
});

// AI Search Engine Grounding Documents (llms.txt standard)
app.get("/llms.txt", (req, res) => {
  const publicPath = path.resolve(__dirname, "../../client/public/llms.txt");
  const distPath = path.resolve(__dirname, "../../client/dist/llms.txt");
  const targetPath = fs.existsSync(publicPath) ? publicPath : distPath;

  if (fs.existsSync(targetPath)) {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).sendFile(targetPath);
  }
  return res.status(404).send("Not found");
});

app.get("/llms-full.txt", (req, res) => {
  const publicPath = path.resolve(__dirname, "../../client/public/llms-full.txt");
  const distPath = path.resolve(__dirname, "../../client/dist/llms-full.txt");
  const targetPath = fs.existsSync(publicPath) ? publicPath : distPath;

  if (fs.existsSync(targetPath)) {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).sendFile(targetPath);
  }
  return res.status(404).send("Not found");
});

/** No DB — use this to verify the function is reachable when Atlas/network/env fails. */
app.get("/api/health", (req, res) => {
  res.status(200).json({ success: true, message: "SCNT.eg API is running" });
});

app.use("/api", routes);
app.use("/api", notFound);

// Serve the built client in production (e.g. Heroku)
if (process.env.NODE_ENV === "production") {
  const clientDist = path.resolve(__dirname, "../../client/dist");
  const oneYear = 31536000;
  const oneHour = 3600;

  app.use(
    express.static(clientDist, {
      // /shop is also a folder; redirecting to /shop/ would contradict our canonical URLs.
      redirect: false,
      setHeaders: (res, filePath) => {
        try {
          const name = path.basename(filePath);
          // index.html should not be cached long-term
          if (name === 'index.html') {
            res.setHeader('Cache-Control', 'no-cache');
            return;
          }

          // Hashed filenames (common pattern: name.<hash>.ext) can be cached long-term
          if (/\.[a-f0-9]{8,}\./i.test(name)) {
            res.setHeader('Cache-Control', `public, max-age=${oneYear}, immutable`);
            return;
          }

          const ext = path.extname(name).toLowerCase();
          const longCacheExt = new Set(['.js', '.css', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif', '.woff2', '.woff', '.ttf', '.eot']);
          if (longCacheExt.has(ext)) {
            // Names in /assets/ change with their content. Pictures elsewhere keep their name when replaced.
            const built = filePath.includes(`${path.sep}assets${path.sep}`);
            res.setHeader('Cache-Control', `public, max-age=${built ? oneYear : 24 * oneHour}`);
            return;
          }

          // Default: short cache
          res.setHeader('Cache-Control', `public, max-age=${oneHour}`);
        } catch (err) {
          // On error, don't block serving the file
        }
      },
    })
  );

  app.get("*", async (req, res) => {
    const page = await resolveClientPage(clientDist, req.path, (slug) => Product.exists({ slug }));
    res.setHeader('Cache-Control', 'no-cache');
    res.status(page.status).sendFile(page.file);
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
