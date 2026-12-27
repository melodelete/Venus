(function (root) {
    function getBassEnergy(frequencyData, bassBinCount = 8) {
        if (!frequencyData || frequencyData.length < 2) return 0;

        const end = Math.min(frequencyData.length, Math.max(2, bassBinCount + 1));
        let total = 0;
        for (let index = 1; index < end; index++) {
            total += frequencyData[index];
        }
        return total / ((end - 1) * 255);
    }

    function createBeatDetector({
        minimumEnergy = 0.001,
        peakMultiplier = 1.2,
        cooldownMs = 280
    } = {}) {
        let baseline = 0.025;
        let previousEnergy = 0;
        let lastBeatAt = -Infinity;

        return {
            isBeat(energy, now) {
                const beat = energy >= minimumEnergy
                    && energy > baseline * peakMultiplier
                    && energy > previousEnergy * 1.08
                    && now - lastBeatAt >= cooldownMs;

                baseline += (energy - baseline) * (energy > baseline ? 0.015 : 0.08);
                previousEnergy = energy;
                if (beat) lastBeatAt = now;
                return beat;
            }
        };
    }

    const api = { createBeatDetector, getBassEnergy };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    if (root) root.SongAnalysis = api;
})(typeof window !== "undefined" ? window : globalThis);
