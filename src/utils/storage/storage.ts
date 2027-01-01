import type { StorageSetParams } from "../../types/storage";

/**
 * Persistent key-value storage contract
 *
 * @author HattoriHanzo-Ronin
 */
export default interface Storage {
    /**
     * Returns a stored value
     *
     * @param key Storage key
     * @returns Stored value or null
     */
    get<T>(key: string): Promise<T | null>;

    /**
     * Stores a value
     *
     * @param params.key Storage key
     * @param params.payload Value to store
     */
    set<T>(params: StorageSetParams<T>): Promise<void>;

    /**
     * Deletes a stored value
     *
     * @param key Storage key
     */
    delete(key: string): Promise<void>;
}
