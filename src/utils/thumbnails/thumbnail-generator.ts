/**
 * Local thumbnail generation contract
 *
 * @author HattoriHanzo-Ronin
 */
export default interface ThumbnailGenerator {
    /**
     * Returns a cached thumbnail for a local image or video
     *
     * @param path Local file path
     * @returns Thumbnail URI or null when the file is unsupported
     */
    generate(path: string): Promise<string | null>;
}
