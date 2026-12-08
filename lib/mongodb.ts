import mongoose from "mongoose";

type MongooseCache = {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
};

declare global {
  // eslint-disable-next-line no-var
  var mongooseCache: MongooseCache | undefined;
}

const cached = global.mongooseCache ?? { conn: null, promise: null };

if (!global.mongooseCache) {
  global.mongooseCache = cached;
}

export const connectToDatabase = async () => {
  const mongodbUri = process.env.MONGODB_URI;
  if (!mongodbUri) {
    throw new Error("La variable d'environnement MONGODB_URI est manquante.");
  }

  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(mongodbUri, {
      dbName: process.env.MONGODB_DB || "zwanga_admin",
      bufferCommands: false,
      serverSelectionTimeoutMS: 5000,
    });
  }

  const pending = cached.promise;
  try {
    cached.conn = await pending;
    return cached.conn;
  } catch (error) {
    // Do not keep a rejected promise forever after a transient initial outage.
    // A late waiter must not clear a newer connection attempt.
    if (cached.promise === pending) cached.promise = null;
    throw error;
  }
};
