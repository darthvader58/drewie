import AppKit
import DrewieCore

/// `Drewie --self-test <folder>`: shows a short silent drawing on the real
/// screen and checks that nothing about your own work changed.
@MainActor
final class SelfTest: NSObject, NSApplicationDelegate {
    private let output: URL
    private var failed = false
    init(output: URL) { self.output = output }

    private func check(_ name: String, _ passed: Bool, _ detail: String = "") {
        print(passed ? "PASS" : "FAIL", name, detail); failed = failed || !passed
    }

    func applicationDidFinishLaunching(_ notification: Notification) { Task { await run(); exit(failed ? 1 : 0) } }

    private func hit(_ point: NSPoint) -> Int { NSWindow.windowNumber(at: point, belowWindowWithWindowNumber: 0) }

    private func run() async {
        let front = NSWorkspace.shared.frontmostApplication?.processIdentifier
        let screen = NSScreen.underPointer, canvas = Canvas(displaySize: screen.frame.size)
        let middle = NSPoint(x: screen.frame.midX, y: screen.frame.midY), before = hit(middle)
        let lesson = LessonSurface(frame: screen.frame, clickThrough: true)
        lesson.panel.orderFrontRegardless()
        for _ in 0..<100 where !lesson.ready { try? await Task.sleep(for: .milliseconds(50)) }
        check("the drawing page loaded", lesson.ready)
        let circle = Shape(kind: "circle", x: 420, y: 160, w: 160, h: 160, text: "", color: "purple", cue: "circle")
        let label = Shape(kind: "text", x: 620, y: 120, w: 260, h: 50, text: "stays round", color: "ink", cue: "round")
        let arrow = Shape(kind: "arrow", x: 640, y: 190, w: -60, h: 40, text: "", color: "blue", cue: "arrow")
        let step = Step(title: "Check", explanation: "This circle stays round, and the arrow comes last.", shapes: [circle, label, arrow])
        lesson.call("show", step, canvas.height)
        let cues = SpeechCues(text: step.explanation, cues: step.shapes.map { $0.cue ?? "" })
        lesson.call("reveal", cues.visible(at: 20))
        try? await Task.sleep(for: .milliseconds(900))
        let shapes = try? await lesson.web.evaluateJavaScript("""
          (() => { const b = document.querySelector('ellipse').getBoundingClientRect();
          return [b.width / b.height, document.querySelectorAll('.sketch-shape.on').length, document.querySelectorAll('.sketch-shape').length] })()
          """) as? [Double]
        check("circle is round on this display", abs((shapes?[0] ?? 0) - 1) < 0.02, "ratio \(shapes?[0] ?? 0)")
        check("ink follows the words", shapes?[1] == 2 && shapes?[2] == 3, "\(shapes ?? [])")
        check("clicks reach the app under the drawing", hit(middle) == before)
        lesson.call("reveal", cues.visible(at: .max))
        try? await Task.sleep(for: .milliseconds(700))
        if let image = try? await lesson.web.takeSnapshot(configuration: nil), let tiff = image.tiffRepresentation {
            try? NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])?.write(to: output.appendingPathComponent("ink.png"))
        }

        let pen = QuietPanel(frame: screen.frame, clickThrough: true), ink = InkView()
        pen.contentView = ink
        pen.orderFrontRegardless()
        check("clicks pass through while the pen is off", hit(middle) == before)
        ink.penOn = true; pen.ignoresMouseEvents = false
        try? await Task.sleep(for: .milliseconds(150))
        check("the pen catches drawing while it is on", hit(middle) == pen.windowNumber)
        ink.penOn = false; pen.ignoresMouseEvents = true
        try? await Task.sleep(for: .milliseconds(100))
        check("clicks pass through again afterwards", hit(middle) == before)
        check("Drewie never became the active app", !NSApp.isActive && NSApp.keyWindow == nil)
        check("your front app did not change", NSWorkspace.shared.frontmostApplication?.processIdentifier == front)

        if CGPreflightScreenCaptureAccess() {
            do {
                let shot = try await Screen.capture(screen.displayID, ink: CGWindowID(lesson.panel.windowNumber))
                let strokes = [[CGPoint(x: 0, y: 0), CGPoint(x: screen.frame.width, y: screen.frame.height)]]
                let marked = Screen.mark(shot.clean, strokes: strokes, displaySize: screen.frame.size)
                check("a clean and an annotated view were captured", shot.withInk != nil && shot.withInk != shot.clean && marked != nil)
            } catch { check("screen capture", false, error.localizedDescription) }
        } else { print("SKIP screen capture (permission not granted)") }
        lesson.panel.orderOut(nil); pen.orderOut(nil)
    }
}
