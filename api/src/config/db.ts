import mongoose from "mongoose";
import { ApiError } from "../utils/apiError.js";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var __mylogMongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache = globalThis.__mylogMongooseCache ?? {
  conn: null,
  promise: null,
};

globalThis.__mylogMongooseCache = cache;

mongoose.set("strictQuery", true);

export async function connectToDatabase(mongoUri: string): Promise<typeof mongoose> {
  if (!mongoUri) {
    throw new ApiError(
      503,
      "DATABASE_NOT_CONFIGURED",
      "Cloud database is not configured yet. Set MONGODB_URI in the API environment."
    );
  }

  if (cache.conn && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  if (!cache.promise) {
    cache.promise = mongoose
      .connect(mongoUri, {
        bufferCommands: false,
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 5000,
      })
      .then((instance) => {
        cache.conn = instance;
        return instance;
      })
      .catch((err) => {
        cache.promise = null;
        cache.conn = null;
        throw err;
      });
  }

  return cache.promise;
}

export function getDatabaseState(): "connected" | "connecting" | "disconnected" {
  switch (mongoose.connection.readyState) {
    case 1:
      return "connected";
    case 2:
      return "connecting";
    default:
      return "disconnected";
  }
}
