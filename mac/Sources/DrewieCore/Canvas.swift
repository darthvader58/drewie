import CoreGraphics
import Foundation

/// The drawing grid for one display: 1000 units wide, with the display's own
/// proportions so a circle stays a circle. Origin is top left, like the screenshot.
public struct Canvas: Equatable {
    public static let width: CGFloat = 1000
    public let size: CGSize
    public let height: Int

    public init(displaySize: CGSize) {
        size = displaySize
        height = min(2400, max(300, Int((Self.width * displaySize.height / displaySize.width).rounded())))
    }

    /// Display points (top-left origin) to canvas units.
    public func toCanvas(_ point: CGPoint) -> CGPoint {
        CGPoint(x: point.x * Self.width / size.width, y: point.y * CGFloat(height) / size.height)
    }

    public func toCanvas(_ rect: CGRect) -> CGRect {
        let origin = toCanvas(rect.origin), corner = toCanvas(CGPoint(x: rect.maxX, y: rect.maxY))
        return CGRect(x: origin.x, y: origin.y, width: corner.x - origin.x, height: corner.y - origin.y)
    }
}

public enum ScreenSpace {
    /// AppKit measures up from the bottom of the main display. Everything else in
    /// Drewie measures down from the top left of the display being explained.
    public static func local(_ point: CGPoint, in frame: CGRect) -> CGPoint {
        CGPoint(x: point.x - frame.minX, y: frame.maxY - point.y)
    }
}

public enum Marks {
    public static func bounds(_ strokes: [[CGPoint]]) -> CGRect? {
        let points = strokes.flatMap { $0 }
        guard let first = points.first else { return nil }
        return points.reduce(CGRect(origin: first, size: .zero)) { $0.union(CGRect(origin: $1, size: .zero)) }
    }

    /// Did the pointer deliberately go around something, or was it only passing by?
    public static func isLoop(_ path: [CGPoint]) -> Bool {
        guard path.count >= 8, let box = bounds([path]), let first = path.first, let last = path.last else { return false }
        let diagonal = hypot(box.width, box.height)
        guard min(box.width, box.height) >= 12, diagonal >= 40 else { return false }
        guard hypot(last.x - first.x, last.y - first.y) <= diagonal * 0.4 else { return false }
        // A there-and-back wiggle closes too, but encloses almost nothing.
        var doubledArea: CGFloat = 0
        for (a, b) in zip(path, path.dropFirst() + [first]) { doubledArea += a.x * b.y - b.x * a.y }
        return abs(doubledArea) / 2 >= box.width * box.height * 0.3
    }
}
