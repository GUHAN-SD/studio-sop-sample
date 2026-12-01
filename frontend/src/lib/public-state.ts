// Which client-link pages have been loaded from the backend on this device (kept apart so store.ts and public-bridge.ts don't import each other).
export const pubReview = new Map<string, string>(); // task id → review token
