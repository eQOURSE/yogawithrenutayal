/** DI token for the shared MongoClient. Prefer MONGO_DB or a repository. */
export const MONGO_CLIENT = Symbol('MONGO_CLIENT');
/** DI token for the application database (`Db`). */
export const MONGO_DB = Symbol('MONGO_DB');
