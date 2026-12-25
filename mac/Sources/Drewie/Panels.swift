import AppKit
import DrewieCore
import WebKit

extension NSScreen {
    var displayID: CGDirectDisplayID {
        (deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? CGMainDisplayID()
    }
    static var underPointer: NSScreen {
        screens.first { NSMouseInRect(NSEvent.mouseLocation, $0.frame, false) } ?? main ?? screens[0]
    }
}

/// A floating layer that can never take focus from the app you are using.
class QuietPanel: NSPanel {
    var mayTakeKeys = false
    override var canBecomeKey: Bool { mayTakeKeys }
    override var canBecomeMain: Bool { false }

    init(frame: NSRect, clickThrough: Bool) {
        super.init(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        hidesOnDeactivate = false
        isReleasedWhenClosed = false
        animationBehavior = .none
        ignoresMouseEvents = clickThrough
        level = NSWindow.Level(Int(CGWindowLevelForKey(.assistiveTechHighWindow)))
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    }

    // Allow the layer to cover the menu bar on the display it explains.
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

/// The transparent page that draws a lesson step, shape by shape.
@MainActor
final class LessonSurface: NSObject, WKNavigationDelegate {
    let panel: QuietPanel
    let web: WKWebView
    private(set) var ready = false
    private var waiting: [String] = []

    init(frame: NSRect, clickThrough: Bool) {
        panel = QuietPanel(frame: frame, clickThrough: clickThrough)
        web = WKWebView(frame: NSRect(origin: .zero, size: frame.size))
        super.init()
        web.setValue(false, forKey: "drawsBackground")
        web.underPageBackgroundColor = .clear
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        panel.contentView = web
        let page = AppPaths.resources.appendingPathComponent("lesson.html")
        web.loadFileURL(page, allowingReadAccessTo: AppPaths.resources)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready = true
        waiting.forEach { web.evaluateJavaScript($0) }
        waiting = []
    }

    /// Arguments always travel as JSON, never as code.
    func call(_ function: String, _ arguments: Encodable...) {
        let list = arguments.compactMap { value in
            (try? JSONEncoder().encode(AnyEncodable(value))).map { String(decoding: $0, as: UTF8.self) }
        }
        let script = "drewie.\(function)(\(list.joined(separator: ",")));0"
        if ready { web.evaluateJavaScript(script) } else { waiting.append(script) }
    }
}

struct AnyEncodable: Encodable {
    let value: Encodable
    init(_ value: Encodable) { self.value = value }
    func encode(to encoder: Encoder) throws { try value.encode(to: encoder) }
}

/// Pen strokes, and the faint trail left while you point with the key held.
final class InkView: NSView {
    var strokes: [[CGPoint]] = [] { didSet { needsDisplay = true } }
    var trail: [CGPoint] = [] { didSet { needsDisplay = true } }
    var penOn = false { didSet { needsDisplay = true } }
    private var pointer: CGPoint?

    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func updateTrackingAreas() {
        trackingAreas.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .activeAlways, .inVisibleRect], owner: self))
    }

    private func position(_ event: NSEvent) -> CGPoint { convert(event.locationInWindow, from: nil) }
    override func mouseMoved(with event: NSEvent) { pointer = position(event); needsDisplay = true }

    override func mouseDown(with event: NSEvent) {
        guard penOn, strokes.count < 12 else { return }
        strokes.append([position(event)])
    }

    override func mouseDragged(with event: NSEvent) {
        let point = position(event)
        pointer = point
        guard penOn, let last = strokes.last?.last, strokes[strokes.count - 1].count < 1500,
              hypot(point.x - last.x, point.y - last.y) >= 2 else { return }
        strokes[strokes.count - 1].append(point)
    }

    static let ink = NSColor(red: 0.62, green: 0.36, blue: 0.88, alpha: 1)

    override func draw(_ dirtyRect: NSRect) {
        // A window that is fully transparent lets clicks fall through, even with the pen on.
        if penOn { NSColor(white: 1, alpha: 0.01).setFill(); bounds.fill() }
        for stroke in strokes {
            line(stroke, width: 8, color: NSColor.white.withAlphaComponent(0.75))
            line(stroke, width: 4, color: Self.ink)
        }
        if trail.count > 1 { line(trail, width: 3, color: Self.ink.withAlphaComponent(0.45)) }
        if penOn, let pointer {
            let dot = NSBezierPath(ovalIn: NSRect(x: pointer.x - 5, y: pointer.y - 5, width: 10, height: 10))
            Self.ink.setFill(); dot.fill()
            NSColor.white.setStroke(); dot.lineWidth = 2; dot.stroke()
        }
    }

    private func line(_ points: [CGPoint], width: CGFloat, color: NSColor) {
        guard let first = points.first else { return }
        let path = NSBezierPath()
        path.lineWidth = width; path.lineCapStyle = .round; path.lineJoinStyle = .round
        path.move(to: first)
        points.dropFirst().forEach { path.line(to: $0) }
        if points.count == 1 { path.line(to: first) }
        color.setStroke(); path.stroke()
    }
}

/// Drewie's face and a few words beside the pointer while something is happening.
@MainActor
final class Chip {
    private let panel = QuietPanel(frame: NSRect(x: 0, y: 0, width: 10, height: 34), clickThrough: true)
    private let label = NSTextField(labelWithString: "")
    private var follow: Timer?
    private var hide: DispatchWorkItem?

    init() {
        let box = NSView()
        box.wantsLayer = true
        box.layer?.backgroundColor = NSColor(red: 1, green: 0.99, blue: 0.975, alpha: 0.96).cgColor
        box.layer?.cornerRadius = 17
        let face = NSImageView(image: AppPaths.mascot)
        label.font = .systemFont(ofSize: 12, weight: .medium)
        label.textColor = NSColor(red: 0.3, green: 0.25, blue: 0.36, alpha: 1)
        label.lineBreakMode = .byTruncatingTail
        let row = NSStackView(views: [face, label])
        row.spacing = 5
        row.edgeInsets = NSEdgeInsets(top: 3, left: 7, bottom: 3, right: 13)
        row.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(row)
        NSLayoutConstraint.activate([
            face.widthAnchor.constraint(equalToConstant: 28), face.heightAnchor.constraint(equalToConstant: 28),
            label.widthAnchor.constraint(lessThanOrEqualToConstant: 340),
            row.leadingAnchor.constraint(equalTo: box.leadingAnchor), row.trailingAnchor.constraint(equalTo: box.trailingAnchor),
            row.topAnchor.constraint(equalTo: box.topAnchor), row.bottomAnchor.constraint(equalTo: box.bottomAnchor),
        ])
        panel.contentView = box
        panel.hasShadow = true
    }

    func show(_ text: String, for seconds: TimeInterval? = nil) {
        hide?.cancel()
        label.stringValue = text
        panel.setContentSize(panel.contentView!.fittingSize)
        place()
        panel.orderFrontRegardless()
        if follow == nil {
            follow = Timer.scheduledTimer(withTimeInterval: 1 / 30, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.place() }
            }
        }
        if let seconds {
            let work = DispatchWorkItem { [weak self] in self?.dismiss() }
            hide = work
            DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work)
        }
    }

    func dismiss() { hide?.cancel(); follow?.invalidate(); follow = nil; panel.orderOut(nil) }

    private func place() {
        let mouse = NSEvent.mouseLocation, area = NSScreen.underPointer.frame, size = panel.frame.size
        let x = mouse.x + 18 + size.width > area.maxX ? mouse.x - 18 - size.width : mouse.x + 18
        panel.setFrameOrigin(NSPoint(x: x, y: max(area.minY + 4, mouse.y - 22 - size.height)))
    }
}

/// Type a question. It takes the keyboard only after you click into it.
@MainActor
final class AskBox: NSObject, NSTextFieldDelegate {
    let panel = QuietPanel(frame: NSRect(x: 0, y: 0, width: 340, height: 44), clickThrough: false)
    private let field = NSTextField()
    var onAsk: ((String) -> Void)?
    var onCancel: (() -> Void)?

    override init() {
        super.init()
        panel.mayTakeKeys = true
        panel.becomesKeyOnlyIfNeeded = true
        panel.hasShadow = true
        let box = NSView(frame: NSRect(x: 0, y: 0, width: 340, height: 44))
        box.wantsLayer = true
        box.layer?.backgroundColor = NSColor(red: 1, green: 0.99, blue: 0.975, alpha: 0.98).cgColor
        box.layer?.cornerRadius = 14
        field.frame = NSRect(x: 14, y: 12, width: 312, height: 20)
        field.isBordered = false
        field.drawsBackground = false
        field.focusRingType = .none
        field.font = .systemFont(ofSize: 13)
        field.textColor = .black
        field.placeholderAttributedString = NSAttributedString(string: "Click to type, or hold Right ⌥ and ask", attributes: [
            .foregroundColor: NSColor(white: 0.45, alpha: 1), .font: NSFont.systemFont(ofSize: 13)])
        field.delegate = self
        box.addSubview(field)
        panel.contentView = box
    }

    /// `point` is in AppKit screen coordinates. `focus` is only for an explicit request to type.
    func show(near point: NSPoint, focus: Bool) {
        let area = (NSScreen.screens.first { $0.frame.contains(point) } ?? NSScreen.underPointer).visibleFrame
        panel.setFrameOrigin(NSPoint(x: min(max(area.minX + 8, point.x), area.maxX - 348),
                                     y: min(max(area.minY + 8, point.y - 56), area.maxY - 52)))
        field.stringValue = ""
        panel.orderFrontRegardless()
        if focus { panel.makeKey(); panel.makeFirstResponder(field) }
    }

    func dismiss() { panel.makeFirstResponder(nil); panel.orderOut(nil) }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy selector: Selector) -> Bool {
        if selector == #selector(NSResponder.insertNewline(_:)) {
            let question = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            dismiss()
            question.isEmpty ? onCancel?() : onAsk?(String(question.prefix(2000)))
            return true
        }
        if selector == #selector(NSResponder.cancelOperation(_:)) { dismiss(); onCancel?(); return true }
        return false
    }
}

/// Offered when the page moves on: a small button, then a small movable card.
@MainActor
final class SavedMoment {
    private let button = QuietPanel(frame: NSRect(x: 0, y: 0, width: 214, height: 34), clickThrough: false)
    private(set) var card: LessonSurface?
    var onOpen: (() -> Void)?

    init() {
        let control = NSButton(title: "Page moved · Show drawing", target: nil, action: #selector(open))
        control.target = self
        control.bezelStyle = .rounded
        button.contentView = control
    }

    func offer(on screen: NSScreen) {
        guard card == nil else { return }
        button.setFrameOrigin(NSPoint(x: screen.visibleFrame.maxX - 230, y: screen.visibleFrame.minY + 16))
        button.orderFrontRegardless()
    }

    @objc private func open() { button.orderOut(nil); onOpen?() }

    func showCard(on screen: NSScreen, image: Data) -> LessonSurface {
        let width: CGFloat = 520, height = width * screen.frame.height / screen.frame.width
        let area = screen.visibleFrame
        let surface = LessonSurface(frame: NSRect(x: area.maxX - width - 16, y: area.minY + 16, width: width, height: height), clickThrough: false)
        surface.panel.hasShadow = true
        surface.call("card", "data:image/jpeg;base64," + image.base64EncodedString())
        let cover = CardCover(frame: surface.web.bounds)
        cover.autoresizingMask = [.width, .height]
        cover.onClose = { [weak self] in self?.dismiss() }
        surface.web.addSubview(cover)
        surface.panel.orderFrontRegardless()
        card = surface
        return surface
    }

    func dismiss() { button.orderOut(nil); card?.panel.orderOut(nil); card = nil }
}

/// Drag anywhere on the card to move it; the corner button closes it.
final class CardCover: NSView {
    var onClose: (() -> Void)?
    override init(frame: NSRect) {
        super.init(frame: frame)
        let close = NSButton(image: NSImage(systemSymbolName: "xmark.circle.fill", accessibilityDescription: "Close drawing")!, target: self, action: #selector(closeCard))
        close.isBordered = false
        close.frame = NSRect(x: frame.width - 30, y: frame.height - 30, width: 24, height: 24)
        close.autoresizingMask = [.minXMargin, .minYMargin]
        addSubview(close)
    }
    required init?(coder: NSCoder) { nil }
    @objc private func closeCard() { onClose?() }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) { window?.performDrag(with: event) }
}
