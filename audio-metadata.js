(function () {
    const MAX_TAG_SIZE = 8 * 1024 * 1024;
    const SAMPLE_SIZE = 64;

    function readSynchsafeInteger(bytes, offset) {
        for (let index = 0; index < 4; index++) {
            if (bytes[offset + index] & 0x80) return null;
        }
        return (bytes[offset] << 21)
            | (bytes[offset + 1] << 14)
            | (bytes[offset + 2] << 7)
            | bytes[offset + 3];
    }

    function readBigEndianInteger(bytes, offset) {
        return bytes[offset] * 0x1000000
            + (bytes[offset + 1] << 16)
            + (bytes[offset + 2] << 8)
            + bytes[offset + 3];
    }

    function readFrameId(bytes, offset) {
        return String.fromCharCode(
            bytes[offset],
            bytes[offset + 1],
            bytes[offset + 2],
            bytes[offset + 3]
        );
    }

    function identifyImage(bytes) {
        if (bytes.length >= 8
            && bytes[0] === 0x89
            && bytes[1] === 0x50
            && bytes[2] === 0x4e
            && bytes[3] === 0x47
            && bytes[4] === 0x0d
            && bytes[5] === 0x0a
            && bytes[6] === 0x1a
            && bytes[7] === 0x0a) {
            return "image/png";
        }
        if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
            return "image/jpeg";
        }
        if (bytes.length >= 6
            && bytes[0] === 0x47
            && bytes[1] === 0x49
            && bytes[2] === 0x46
            && bytes[3] === 0x38
            && (bytes[4] === 0x37 || bytes[4] === 0x39)
            && bytes[5] === 0x61) {
            return "image/gif";
        }
        if (bytes.length >= 12
            && bytes[0] === 0x52
            && bytes[1] === 0x49
            && bytes[2] === 0x46
            && bytes[3] === 0x46
            && bytes[8] === 0x57
            && bytes[9] === 0x45
            && bytes[10] === 0x42
            && bytes[11] === 0x50) {
            return "image/webp";
        }
        return null;
    }

    function parsePictureFrame(bytes, start, end) {
        const encoding = bytes[start];
        if (encoding > 3) return null;

        let mimeEnd = start + 1;
        while (mimeEnd < end && bytes[mimeEnd] !== 0) mimeEnd++;
        if (mimeEnd >= end || mimeEnd + 1 >= end) return null;

        const descriptionStart = mimeEnd + 2;
        let imageStart = descriptionStart;
        if (encoding === 1 || encoding === 2) {
            while (imageStart + 1 < end
                && (bytes[imageStart] !== 0 || bytes[imageStart + 1] !== 0)) {
                imageStart += 2;
            }
            if (imageStart + 1 >= end) return null;
            imageStart += 2;
        } else {
            while (imageStart < end && bytes[imageStart] !== 0) imageStart++;
            if (imageStart >= end) return null;
            imageStart++;
        }

        const imageBytes = bytes.slice(imageStart, end);
        const mimeType = identifyImage(imageBytes);
        if (!mimeType) return null;
        return { mimeType, bytes: imageBytes };
    }

    function extractEmbeddedCover(buffer) {
        if (!buffer || Object.prototype.toString.call(buffer) !== "[object ArrayBuffer]") return null;
        const bytes = new Uint8Array(buffer);
        if (bytes.length < 10
            || bytes[0] !== 0x49
            || bytes[1] !== 0x44
            || bytes[2] !== 0x33) {
            return null;
        }

        const version = bytes[3];
        if (version !== 3 && version !== 4) return null;

        const tagSize = readSynchsafeInteger(bytes, 6);
        if (tagSize === null || tagSize > MAX_TAG_SIZE || tagSize > bytes.length - 10) {
            return null;
        }

        const flags = bytes[5];
        if (flags & 0x80) return null;
        const tagEnd = 10 + tagSize;
        let position = 10;

        if (flags & 0x40) {
            if (position + 4 > tagEnd) return null;
            const extendedHeaderSize = version === 4
                ? readSynchsafeInteger(bytes, position)
                : readBigEndianInteger(bytes, position);
            if (extendedHeaderSize === null) return null;
            position += version === 4 ? extendedHeaderSize : 4 + extendedHeaderSize;
            if (position > tagEnd) return null;
        }

        while (position + 10 <= tagEnd) {
            if (bytes[position] === 0) break;

            const frameId = readFrameId(bytes, position);
            const frameSize = version === 4
                ? readSynchsafeInteger(bytes, position + 4)
                : readBigEndianInteger(bytes, position + 4);
            if (frameSize === null) return null;

            const frameStart = position + 10;
            const frameEnd = frameStart + frameSize;
            if (frameEnd > tagEnd) return null;

            const frameFormatFlags = bytes[position + 9];
            const hasUnsupportedFormat = version === 3
                ? (frameFormatFlags & 0xe0) !== 0
                : (frameFormatFlags & 0x4f) !== 0;
            if (frameId === "APIC" && !hasUnsupportedFormat) {
                const picture = parsePictureFrame(bytes, frameStart, frameEnd);
                if (picture) return picture;
            }

            position = frameEnd;
        }
        return null;
    }

    function averageColor(rgba) {
        if (!rgba || rgba.length === 0 || rgba.length % 4 !== 0) return null;

        let red = 0;
        let green = 0;
        let blue = 0;
        let alphaTotal = 0;
        for (let index = 0; index < rgba.length; index += 4) {
            const alpha = rgba[index + 3] / 255;
            red += rgba[index] * alpha;
            green += rgba[index + 1] * alpha;
            blue += rgba[index + 2] * alpha;
            alphaTotal += alpha;
        }
        if (alphaTotal === 0) return null;

        return `rgb(${Math.round(red / alphaTotal)}, ${Math.round(green / alphaTotal)}, ${Math.round(blue / alphaTotal)})`;
    }

    async function getEmbeddedCoverColor(file) {
        const buffer = await file.slice(0, MAX_TAG_SIZE + 10).arrayBuffer();
        const cover = extractEmbeddedCover(buffer);
        if (!cover || cover.bytes.length > MAX_TAG_SIZE) return null;

        const bitmap = await createImageBitmap(
            new Blob([cover.bytes], { type: cover.mimeType }),
            { resizeWidth: SAMPLE_SIZE, resizeHeight: SAMPLE_SIZE, resizeQuality: "low" }
        );
        try {
            const sampleCanvas = document.createElement("canvas");
            sampleCanvas.width = bitmap.width;
            sampleCanvas.height = bitmap.height;
            const context = sampleCanvas.getContext("2d", { willReadFrequently: true });
            if (!context) throw new Error("Could not create a canvas context for cover art.");
            context.drawImage(bitmap, 0, 0);
            return averageColor(context.getImageData(0, 0, bitmap.width, bitmap.height).data);
        } finally {
            bitmap.close();
        }
    }

    window.extractEmbeddedCover = extractEmbeddedCover;
    window.averageColor = averageColor;
    window.getEmbeddedCoverColor = getEmbeddedCoverColor;
})();
