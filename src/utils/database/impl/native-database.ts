import { NativeModules } from "react-native";
import type {
    DatabaseDeleteParams,
    DatabaseGetByIdParams,
    DatabaseInsertParams,
    DatabaseMutation,
    DatabaseQueryParams,
    DatabaseRow,
    DatabaseUpdateParams,
    NativeDatabaseModule
} from "../../../types/database";
import type Database from "../database";

/**
 * Native database implementation
 *
 * @author HattoriHanzo-Ronin
 */
export default class NativeDatabase implements Database {
    private readonly module: NativeDatabaseModule;

    constructor() {
        this.module = NativeModules.Database as NativeDatabaseModule;
    }

    async insert(params: DatabaseInsertParams) {
        const { table, values } = params;
        return this.module.insert(table, values);
    }

    async update(params: DatabaseUpdateParams) {
        const { table, values, where } = params;
        return this.module.update(table, values, where);
    }

    async delete(params: DatabaseDeleteParams) {
        const { table, where } = params;
        return this.module.delete(table, where);
    }

    async query<T extends DatabaseRow>(params: DatabaseQueryParams) {
        const { table, options } = params;
        return (await this.module.query(table, options ?? null)) as T[];
    }

    async getById<T extends DatabaseRow>(params: DatabaseGetByIdParams) {
        const { table, id, column } = params;
        return (await this.module.getById(table, { value: id }, column ?? "id")) as T | null;
    }

    async executeTransaction(operations: DatabaseMutation[]) {
        return this.module.executeTransaction(operations);
    }
}
