import crypto from "node:crypto";
export const uid = (prefix = "id") => `${prefix}_${crypto.randomBytes(6).toString("base64url")}`;
export const token = (bytes = 18) => crypto.randomBytes(bytes).toString("base64url");
