import AppKit
import DrewieCore
import ScreenCaptureKit

struct Capture {
    let clean: Data
    let withInk: Data?
}

enum Screen {
    enum Failure: LocalizedError {
        case unavailable
        var errorDescription: String? { "Drewie couldn’t see this display. Check Screen Recording in System Settings." }
    }

    /// One picture of one display. Drewie's own windows are left out, except
    /// `ink` when you are asking about a drawing that is on screen.
    static func capture(_ display: CGDirectDisplayID, ink: CGWindowID?) async throws -> Capture {
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        guard let target = content.displays.first(where: { $0.displayID == display }) else { throw Failure.unavailable }
        let own = content.applications.filter { $0.processID == getpid() }
        let config = SCStreamConfiguration()
        let scale = min(2, 1600 / CGFloat(max(target.width, target.height)))
        config.width = Int(CGFloat(target.width) * scale)
        config.height = Int(CGFloat(target.height) * scale)
        config.showsCursor = false
        func shot(_ visible: [SCWindow]) async throws -> Data {
            let filter = SCContentFilter(display: target, excludingApplications: own, exceptingWindows: visible)
            let image = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
            guard let data = NSBitmapImageRep(cgImage: image).representation(using: .jpeg, properties: [.compressionFactor: 0.8]) else { throw Failure.unavailable }
            return data
        }
        let clean = try await shot([])
        guard let ink, let window = content.windows.first(where: { $0.windowID == ink }) else { return Capture(clean: clean, withInk: nil) }
        return Capture(clean: clean, withInk: try await shot([window]))
    }

    /// Blank areas of a capture, in canvas units.
    static func emptyAreas(_ jpeg: Data, canvas: Canvas) -> [CGRect] {
        guard let source = NSBitmapImageRep(data: jpeg)?.cgImage else { return [] }
        let width = 800, height = max(8, width * source.height / source.width)
        var luma = [UInt8](repeating: 0, count: width * height)
        let drawn = luma.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width,
                                          space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
            context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        guard drawn else { return [] }
        return EmptySpace.find(luma: luma, width: width, height: height).map {
            CGRect(x: $0.minX * Canvas.width, y: $0.minY * CGFloat(canvas.height), width: $0.width * Canvas.width, height: $0.height * CGFloat(canvas.height))
        }
    }

    /// Adds the learner's marks. Points are display points from the top left.
    static func mark(_ jpeg: Data, strokes: [[CGPoint]], displaySize: CGSize) -> Data? {
        guard let source = NSBitmapImageRep(data: jpeg)?.cgImage,
              let context = CGContext(data: nil, width: source.width, height: source.height, bitsPerComponent: 8, bytesPerRow: 0,
                                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        context.draw(source, in: CGRect(x: 0, y: 0, width: source.width, height: source.height))
        let scaleX = CGFloat(source.width) / displaySize.width, scaleY = CGFloat(source.height) / displaySize.height
        context.setStrokeColor(InkView.ink.cgColor)
        context.setLineWidth(4 * scaleX); context.setLineCap(.round); context.setLineJoin(.round)
        for stroke in strokes where !stroke.isEmpty {
            context.addLines(between: (stroke + [stroke[stroke.count - 1]]).map { CGPoint(x: $0.x * scaleX, y: CGFloat(source.height) - $0.y * scaleY) })
            context.strokePath()
        }
        return context.makeImage().flatMap { NSBitmapImageRep(cgImage: $0).representation(using: .jpeg, properties: [.compressionFactor: 0.8]) }
    }
}

/// The ordinary app window under a point: what the learner is asking about.
struct TargetWindow: Equatable {
    let id: CGWindowID
    let bounds: CGRect
    let app: String
    let title: String

    static func == (a: Self, b: Self) -> Bool { a.id == b.id && a.bounds == b.bounds }

    /// `point` is measured from the top left of the main display, as window bounds are.
    static func at(_ point: CGPoint) -> TargetWindow? {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        for info in list {
            guard info[kCGWindowLayer as String] as? Int == 0, info[kCGWindowOwnerPID as String] as? Int32 != getpid(),
                  let raw = info[kCGWindowBounds as String] as? NSDictionary, let bounds = CGRect(dictionaryRepresentation: raw),
                  bounds.contains(point), let id = info[kCGWindowNumber as String] as? CGWindowID else { continue }
            return TargetWindow(id: id, bounds: bounds, app: info[kCGWindowOwnerName as String] as? String ?? "",
                                title: info[kCGWindowName as String] as? String ?? "")
        }
        return nil
    }
}

/// Notices when the content under the ink is no longer where it was.
@MainActor
final class StabilityWatcher {
    private var monitor: Any?
    private var timer: Timer?
    var onMove: (() -> Void)?

    func watch(_ point: CGPoint, onMove: @escaping () -> Void) {
        stop()
        self.onMove = onMove
        guard let original = TargetWindow.at(point) else { return }
        let moved = { [weak self] in self?.stop(); self?.onMove?() }
        monitor = NSEvent.addGlobalMonitorForEvents(matching: .scrollWheel) { event in
            guard abs(event.scrollingDeltaY) + abs(event.scrollingDeltaX) > 1, let mouse = CGEvent(source: nil)?.location,
                  TargetWindow.at(mouse)?.id == original.id else { return }
            moved()
        }
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { _ in
            MainActor.assumeIsolated { if TargetWindow.at(point) != original { moved() } }
        }
    }

    func stop() {
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil; timer?.invalidate(); timer = nil
    }
}
