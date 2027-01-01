export interface NativeThumbnailModule {
    configure(idleTimeoutMs: number): void;
    generate(path: string): Promise<string | null>;
}

export interface ThumbnailGeneratorOptions {
    readonly idleTimeoutMs: number;
}
