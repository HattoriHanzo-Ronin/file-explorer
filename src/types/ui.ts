import type { AppContextType } from "./context";
import type { LocalDirectoryUpdate } from "./files";
import type { ResponseError, ValidationErrorDetail } from "./response";

export type OperationAction = "copy" | "move" | "upload" | "download";

export type ListViewMode = "LIST" | "SMALL_ICONS" | "LARGE_ICONS";

export type ValidationErrors<T extends object> = Partial<Record<keyof T, string[]>>;

export interface MessageParams {
    message: string;
    code?: ResponseError["code"];
    details?: ValidationErrorDetail[];
}

export interface LocalDirectoryUpdatesParams {
    setLocalDirectory: AppContextType["setLocalDirectory"];
    updates: LocalDirectoryUpdate[];
}
