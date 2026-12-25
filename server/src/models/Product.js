const mongoose = require("mongoose");
require("./Collection");

const sizeOptionSchema = new mongoose.Schema(
  {
    size: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const arProductFields = new mongoose.Schema(
  {
    /** Arabic-script phonetic form of English `name` (not semantic translation). */
    name: { type: String, default: "" },
    inspired_from: { type: String, default: "" },
    description: { type: String, default: "" },
    size: { type: String, default: "" },
    topNotes: [{ type: String }],
    heartNotes: [{ type: String }],
    baseNotes: [{ type: String }],
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, index: true },
    inspired_from: { type: String, required: true, unique: true, trim: true },
    gender: {
      type: String,
      enum: ["male", "female"],
      default: "male",
      index: true,
    },
    SCNTcollection: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Collection",
      required: true,
      index: true,
    },
    price: { type: Number, required: true, min: 0 },
    size: { type: String, default: "100ml" },
    sizes: {
      type: [sizeOptionSchema],
      default: () => [
        { size: "50ml", price: 500 },
        { size: "100ml", price: 750 },
      ],
    },
    images: [{ type: String }],
    coverImage: { type: String, default: "" },
    clearBackground_Image: { type: String, default: "" },
    topNotes: [{ type: String }],
    heartNotes: [{ type: String }],
    baseNotes: [{ type: String }],
    description: { type: String, default: "" },
    stock: { type: Number, default: 0, min: 0 },
    oilCostPerKg: { type: Number, default: 0, min: 0 },
    oilCostPerMl: { type: Number, default: 0, min: 0 },
    translations: {
      ar: { type: arProductFields, default: () => ({}) },
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    reviews: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "Review",
      default: [],
      index: true,
    },
  },
  { timestamps: true }
);

productSchema.virtual("oilCostPerGram").get(function () {
  return this.oilCostPerMl > 0
    ? this.oilCostPerMl
    : this.oilCostPerKg > 0
    ? Number((this.oilCostPerKg / 1000).toFixed(4))
    : 0;
});

/** Expose populated ref as `collection` in JSON so the public API shape stays the same. */
function mapScntCollectionForApi(ret) {
  if (Object.prototype.hasOwnProperty.call(ret, "SCNTcollection")) {
    ret.collection = ret.SCNTcollection;
    delete ret.SCNTcollection;
  }
  return ret;
}

// API responses are public by default. Admin routes that need costs read them with toObject() or lean().
productSchema.set("toJSON", {
  virtuals: true,
  transform(_doc, ret) {
    delete ret.oilCostPerKg;
    delete ret.oilCostPerMl;
    delete ret.oilCostPerGram;
    return mapScntCollectionForApi(ret);
  },
});

productSchema.set("toObject", {
  virtuals: true,
  transform(_doc, ret) {
    return mapScntCollectionForApi(ret);
  },
});

module.exports = mongoose.model("Product", productSchema);
