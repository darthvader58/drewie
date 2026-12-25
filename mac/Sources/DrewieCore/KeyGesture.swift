import Foundation

/// Turns presses of one modifier key into Drewie's gestures.
/// Hold = talk, double tap = pen, single tap = stop.
/// Typing with the key (⌥e for é) must never trigger anything.
public struct KeyGesture {
    public enum Action: Equatable { case startTalking, stopTalking, cancelTalking, togglePen, singleTap }

    public var holdDelay: TimeInterval = 0.3
    public var doubleTapWindow: TimeInterval = 0.35

    private var pressedAt: TimeInterval?
    private var typedAtPress = 0
    private var talking = false
    private var lastTap: TimeInterval?

    public init() {}

    /// `typed` is a running count of ordinary key presses, never which keys.
    public mutating func press(at time: TimeInterval, typed: Int) {
        guard pressedAt == nil else { return }
        pressedAt = time
        typedAtPress = typed
    }

    public mutating func release(at time: TimeInterval, typed: Int) -> Action? {
        guard pressedAt != nil else { return nil }
        pressedAt = nil
        if talking {
            talking = false
            return .stopTalking
        }
        guard typed == typedAtPress else { lastTap = nil; return nil }
        if let previous = lastTap, time - previous <= doubleTapWindow {
            lastTap = nil
            return .togglePen
        }
        lastTap = time
        return nil
    }

    /// Call regularly while a press or a tap is pending.
    public mutating func tick(at time: TimeInterval, typed: Int) -> Action? {
        if let start = pressedAt {
            if typed != typedAtPress {
                pressedAt = nil; lastTap = nil
                if talking { talking = false; return .cancelTalking }
                return nil
            }
            if !talking, time - start >= holdDelay {
                talking = true; lastTap = nil
                return .startTalking
            }
            return nil
        }
        if let tap = lastTap, time - tap > doubleTapWindow {
            lastTap = nil
            return .singleTap
        }
        return nil
    }

    public var needsTicks: Bool { pressedAt != nil || lastTap != nil }
}
