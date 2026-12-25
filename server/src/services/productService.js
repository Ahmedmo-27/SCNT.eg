const productRepository = require("../repositories/productRepository");
const ApiError = require("../utils/ApiError");
const Collection = require("../models/Collection");
const { escapeRegex, normalizeArabicSearchInput } = require("../utils/searchText");
const { getCache, setCache, invalidatePattern } = require("../utils/cache");

const buildProductFilters = async ({ collection, note, q, gender }) => {
  const and = [];

  if (collection) and.push({ SCNTcollection: collection });

  if (gender && ["male", "female"].includes(String(gender).toLowerCase())) {
    and.push({ gender: String(gender).toLowerCase() });
  }

  if (note && String(note).trim()) {
    const noteNorm = normalizeArabicSearchInput(String(note).trim());
    const safe = escapeRegex(noteNorm);
    and.push({
      $or: [
        { topNotes: { $regex: safe, $options: "i" } },
        { heartNotes: { $regex: safe, $options: "i" } },
        { baseNotes: { $regex: safe, $options: "i" } },
        { "translations.ar.topNotes": { $regex: safe, $options: "i" } },
        { "translations.ar.heartNotes": { $regex: safe, $options: "i" } },
        { "translations.ar.baseNotes": { $regex: safe, $options: "i" } },
      ],
    });
  }

  if (q && String(q).trim()) {
    const qNorm = normalizeArabicSearchInput(String(q).trim());
    const safe = escapeRegex(qNorm);
    const or = [
      { name: { $regex: safe, $options: "i" } },
      { slug: { $regex: safe, $options: "i" } },
      { inspired_from: { $regex: safe, $options: "i" } },
      { description: { $regex: safe, $options: "i" } },
      { topNotes: { $regex: safe, $options: "i" } },
      { heartNotes: { $regex: safe, $options: "i" } },
      { baseNotes: { $regex: safe, $options: "i" } },
      { "translations.ar.name": { $regex: safe, $options: "i" } },
      { "translations.ar.inspired_from": { $regex: safe, $options: "i" } },
      { "translations.ar.description": { $regex: safe, $options: "i" } },
      { "translations.ar.size": { $regex: safe, $options: "i" } },
      { "translations.ar.topNotes": { $regex: safe, $options: "i" } },
      { "translations.ar.heartNotes": { $regex: safe, $options: "i" } },
      { "translations.ar.baseNotes": { $regex: safe, $options: "i" } },
    ];

    const collectionOr = [
      { name: { $regex: safe, $options: "i" } },
      { slug: { $regex: safe, $options: "i" } },
      { tagline: { $regex: safe, $options: "i" } },
      { sub_tagline: { $regex: safe, $options: "i" } },
      { description: { $regex: safe, $options: "i" } },
      { "translations.ar.name": { $regex: safe, $options: "i" } },
      { "translations.ar.tagline": { $regex: safe, $options: "i" } },
      { "translations.ar.sub_tagline": { $regex: safe, $options: "i" } },
      { "translations.ar.description": { $regex: safe, $options: "i" } },
    ];

    const matchingCollectionIds = await Collection.find({ $or: collectionOr }).distinct("_id");
    if (matchingCollectionIds.length > 0) {
      or.push({ SCNTcollection: { $in: matchingCollectionIds } });
    }

    and.push({ $or: or });
  }

  if (and.length === 0) return {};
  if (and.length === 1) return and[0];
  return { $and: and };
};

const getProducts = async (query) => {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || 12, 1), 100);
  const skip = (page - 1) * limit;

  const collection = query.collection ? String(query.collection) : "";
  const gender = ["male", "female"].includes(String(query.gender).toLowerCase()) ? String(query.gender).toLowerCase() : "";

  // Only known values make the key, and free-text searches are not cached, so visitors cannot fill the memory.
  const cacheable = !query.q && !query.note;
  const cacheKey = `products:list:${JSON.stringify({ collection, gender, page, limit })}`;
  const cachedResult = cacheable ? await getCache(cacheKey) : null;
  if (cachedResult) {
    return cachedResult;
  }

  const filters = await buildProductFilters({ collection, gender, note: query.note, q: query.q });

  const [items, total] = await Promise.all([
    productRepository.findProducts({ filters, skip, limit }),
    productRepository.countProducts(filters),
  ]);

  const result = {
    items,
    pagination: {
      total,
      page,
      pages: Math.ceil(total / limit),
      limit,
    },
  };

  // Cache the result for 1 hour
  if (cacheable && items.length > 0) await setCache(cacheKey, result, 3600);

  return result;
};

/** Whole catalogue with oil costs, which toJSON leaves out of public responses. */
const getAdminProducts = async () => {
  const products = await productRepository.findProducts({ filters: {}, skip: 0, limit: 0 });
  return products.map((product) => product.toObject());
};

const getProductBySlug = async (slug) => {
  const cacheKey = `products:slug:${slug}`;
  
  // Try to get from cache
  const cachedProduct = await getCache(cacheKey);
  if (cachedProduct) {
    return cachedProduct;
  }

  const product = await productRepository.findBySlug(slug);
  if (!product) throw new ApiError(404, "Product not found");

  // Cache the result for 1 hour
  await setCache(cacheKey, product, 3600);

  return product;
};

const createProduct = async (payload) => {
  const created = await productRepository.createProduct(payload);
  await invalidatePattern("products:*");
  return created;
};

const updateProduct = async (id, payload) => {
  const updated = await productRepository.updateProduct(id, payload);
  if (!updated) throw new ApiError(404, "Product not found");

  // Invalidate product cache patterns when product is updated
  await invalidatePattern("products:*");

  return updated;
};

const deleteProduct = async (id) => {
  const deleted = await productRepository.deleteProduct(id);
  if (!deleted) throw new ApiError(404, "Product not found");

  // Invalidate product cache patterns when product is deleted
  await invalidatePattern("products:*");

  return deleted;
};

const submitReview = async (id, payload) => {
  const { rating, review, guestName } = payload;

  if (typeof rating !== "number" || rating < 0 || rating > 5) {
    throw new ApiError(400, "Rating must be a number between 0 and 5");
  }

  if (typeof review !== "string" || review.trim().length === 0) {
    throw new ApiError(400, "Review must be a string");
  }

  if (typeof guestName !== "string" || guestName.trim().length === 0) {
    throw new ApiError(400, "Guest name is required");
  }

  if (review.trim().length > 2000 || guestName.trim().length > 80) {
    throw new ApiError(400, "Reviews can be up to 2000 characters and names up to 80");
  }

  if (!(await productRepository.findById(id))) throw new ApiError(404, "Product not found");

  // Create new Review document
  const Review = require("../models/Review");
  const newReview = await Review.create({
    productId: id,
    rating: Math.round(rating * 2) / 2,
    review: review.trim(),
    guestName: guestName.trim(),
  });

  // Get all reviews for this product to calculate average rating
  const allReviews = await Review.find({ productId: id });
  const avgRating =
    allReviews.length > 0
      ? allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length
      : 0;

  // Update Product to add review reference and update average rating
  const Product = require("../models/Product");
  const updated = await Product.findByIdAndUpdate(
    id,
    {
      rating: avgRating,
      $push: { reviews: newReview._id },
    },
    { new: true }
  );

  if (!updated) throw new ApiError(404, "Product not found");

  // Invalidate product cache patterns
  await invalidatePattern("products:*");

  return { reviewId: newReview._id, updatedProduct: updated };
};

module.exports = {
  getProducts,
  getAdminProducts,
  getProductBySlug,
  createProduct,
  updateProduct,
  deleteProduct,
  submitReview,
};
