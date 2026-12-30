import LoadingManager from "../../src/ui/loading-manager";

describe("LoadingManager", () => {
    const setIsLoading = jest.fn();
    const loadingManager = new LoadingManager(setIsLoading);

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("returns the operation result and clears loading after completion", async () => {
        await expect(loadingManager.run(async () => "result")).resolves.toBe("result");
        expect(setIsLoading.mock.calls).toEqual([[true], [false]]);
    });

    it("keeps loading active until concurrent operations finish", async () => {
        let completeFirst!: () => void;
        let completeSecond!: () => void;
        const first = loadingManager.run(() => new Promise<void>((resolve) => (completeFirst = resolve)));
        const second = loadingManager.run(() => new Promise<void>((resolve) => (completeSecond = resolve)));
        expect(setIsLoading.mock.calls).toEqual([[true]]);
        completeFirst();
        await first;
        expect(setIsLoading.mock.calls).toEqual([[true]]);
        completeSecond();
        await second;
        expect(setIsLoading.mock.calls).toEqual([[true], [false]]);
    });
});
