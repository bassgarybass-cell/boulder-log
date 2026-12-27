// Local Apple Vision text boxes. Coordinates are normalized, top-left origin.
// This is optional artifact rejection, not a geometry source.
import Foundation
import Vision
import ImageIO

var output: [String: Any] = [:]
for path in CommandLine.arguments.dropFirst() {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    let start = Date()
    do {
        try VNImageRequestHandler(url: URL(fileURLWithPath: path)).perform([request])
        let boxes: [[String: Any]] = (request.results ?? []).compactMap { observation in
            guard let candidate = observation.topCandidates(1).first, candidate.confidence > 0.2 else { return nil }
            let b = observation.boundingBox
            return ["text": candidate.string, "confidence": candidate.confidence,
                    "box": [b.minX, 1 - b.maxY, b.maxX, 1 - b.minY]]
        }
        output[URL(fileURLWithPath: path).deletingPathExtension().lastPathComponent] =
            ["boxes": boxes, "seconds": Date().timeIntervalSince(start)]
    } catch {
        fputs("OCR failed for \(path): \(error)\n", stderr)
        exit(1)
    }
}
let data = try JSONSerialization.data(withJSONObject: output, options: [.prettyPrinted, .sortedKeys])
print(String(data: data, encoding: .utf8)!)
