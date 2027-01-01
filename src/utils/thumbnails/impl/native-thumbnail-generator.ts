import { NativeModules } from "react-native";
import type ThumbnailGenerator from "../thumbnail-generator";
import type { NativeThumbnailModule, ThumbnailGeneratorOptions } from "../../../types/thumbnails";

/**
 * Generates local thumbnails through the native platform
 *
 * @author HattoriHanzo-Ronin
 */
export default class NativeThumbnailGenerator implements ThumbnailGenerator {
    private readonly thumbnailModule: NativeThumbnailModule;

    constructor(options: ThumbnailGeneratorOptions) {
        this.thumbnailModule = NativeModules.ThumbnailGenerator as NativeThumbnailModule;
        this.thumbnailModule.configure(options.idleTimeoutMs);
    }

    async generate(path: string) {
        return this.thumbnailModule.generate(path);
    }
}
