import Foundation

/// Decides when each shape appears while a step is being spoken.
public struct SpeechCues {
    /// Character position in the spoken text at which each shape appears.
    public let offsets: [Int]

    public init(text: String, cues: [String]) {
        let spoken = text as NSString
        var positions = [Int?](), from = 0
        for cue in cues {
            let phrase = cue.trimmingCharacters(in: .whitespacesAndNewlines.union(.punctuationCharacters))
            var found = NSNotFound
            if !phrase.isEmpty {
                let options: NSString.CompareOptions = [.caseInsensitive, .diacriticInsensitive]
                found = spoken.range(of: phrase, options: options, range: NSRange(location: from, length: spoken.length - from)).location
                if found == NSNotFound { found = spoken.range(of: phrase, options: options).location }
            }
            positions.append(found == NSNotFound ? nil : found)
            if found != NSNotFound { from = max(from, found) }
        }
        // A shape whose words are missing appears with the one before it,
        // or spread through the text when no cue in the step matches.
        if positions.allSatisfy({ $0 == nil }) {
            offsets = cues.indices.map { spoken.length * $0 / max(1, cues.count) }
        } else {
            var previous = 0
            offsets = positions.map { position in previous = position ?? previous; return previous }
        }
    }

    /// Shapes that should be visible once speech reaches `location`.
    public func visible(at location: Int) -> [Int] { offsets.indices.filter { offsets[$0] <= location } }
}
