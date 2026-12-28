/**
 * Copies the English and Arabic descriptions from seed/products.data.js to the database.
 * Touches nothing else on a product.
 *
 * Usage (from repo server folder):
 *   node scripts/updateProductDescriptions.js           lists what would change
 *   node scripts/updateProductDescriptions.js --apply   saves it
 */

"use strict";

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const mongoose = require("mongoose");
const Product = require("../src/models/Product");
const { products } = require("../seed/products.data");

async function run() {
  if (!process.env.MONGODB_URI) throw new Error("Missing MONGODB_URI in environment.");
  const apply = process.argv.includes("--apply");
  await mongoose.connect(process.env.MONGODB_URI);
  for (const { slug, description, translations } of products) {
    const current = await Product.findOne({ slug }).select("description translations").lean();
    if (!current) {
      console.log(`${slug}: not in the database, skipped`);
      continue;
    }
    const ar = translations.ar.description;
    if (current.description === description && current.translations?.ar?.description === ar) {
      console.log(`${slug}: already up to date`);
      continue;
    }
    // The old text is printed so it can be put back.
    console.log(`${slug}:\n  old en: ${current.description}\n  old ar: ${current.translations?.ar?.description}\n  new en: ${description}\n  new ar: ${ar}`);
    if (apply) {
      await Product.updateOne({ slug }, { $set: { description, "translations.ar.description": ar } });
    }
  }
  console.log(apply ? "Saved." : "Nothing saved. Run again with --apply to save.");
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
