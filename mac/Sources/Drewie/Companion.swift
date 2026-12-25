import AppKit
import AVFoundation
import DrewieCore

/// What the learner was looking at when they asked.
struct Moment {
    let screen: NSScreen
    let canvas: Canvas
    let clean: Data
    let emptyAreas: [CGRect]
    let shown: Data
    let strokes: [[CGPoint]]
    let pointer: CGPoint
    let target: TargetWindow?
    let aboutDrawing: Bool
    let date = Date()
}

/// Connects gestures, capture, the service, speech and ink.
@MainActor
final class Companion {
    private let service = Service()
    private let speaker = Speaker(), recorder = Recorder(), escape = EscapeKey()
    /// One watches the drawing on screen, the other the content of a question not yet asked.
    private var watcher = StabilityWatcher(), pendingWatcher = StabilityWatcher()
    private let chip = Chip(), askBox = AskBox(), saved = SavedMoment()
    private let inkPanel = QuietPanel(frame: .zero, clickThrough: true), inkView = InkView()
    private lazy var lesson = LessonSurface(frame: NSScreen.underPointer.frame, clickThrough: true)

    private var inkScreen: NSScreen?
    private var trailMonitors: [Any] = []
    private var moment: Task<Moment, Error>?
    private var work: Task<Void, Never>?
    private var jobID: String?
    private var recording = false

    private var feed = LessonFeed()
    private var shownMoment: Moment?
    private var currentStep: Step?
    private var title = "", check = ""
    private var speaking = false, moved = false, pendingMoved = false, lessonVisible = false, pausedByPen = false
    private var turns: [Turn] = []
    private var lastAsked = Date.distantPast

    var muted = UserDefaults.standard.bool(forKey: "muted") { didSet { speaker.muted = muted; UserDefaults.standard.set(muted, forKey: "muted") } }
    var speed = UserDefaults.standard.object(forKey: "speed") as? Double ?? 1 { didSet { speaker.speed = speed; UserDefaults.standard.set(speed, forKey: "speed") } }
    var harness = UserDefaults.standard.string(forKey: "harness") ?? "claude" { didSet { UserDefaults.standard.set(harness, forKey: "harness") } }
    var remembers = UserDefaults.standard.object(forKey: "memory") as? Bool ?? true { didSet { UserDefaults.standard.set(remembers, forKey: "memory") } }
    var isPaused: Bool { speaker.paused }
    var canReplay: Bool { feed.finished && !feed.steps.isEmpty }
    var penOn: Bool { inkView.penOn }

    init() {
        speaker.muted = muted; speaker.speed = speed
        inkPanel.contentView = inkView
        EscapeKey.onPress = { [weak self] in self?.discardMarks() }
        askBox.onAsk = { [weak self] in self?.ask($0) }
        askBox.onCancel = { [weak self] in self?.discardMarks() }
        saved.onOpen = { [weak self] in self?.openCard() }
        _ = lesson // Load the drawing page now, so the first lesson is not delayed.
    }

    func perform(_ action: KeyGesture.Action) {
        switch action {
        case .startTalking: startTalking()
        case .stopTalking: stopTalking()
        case .cancelTalking: cancelTalking()
        case .togglePen: togglePen()
        case .singleTap: stopEverything()
        }
    }

    // MARK: Pen

    private func showInk(on screen: NSScreen) {
        inkScreen = screen
        inkPanel.setFrame(screen.frame, display: true)
        inkPanel.orderFrontRegardless()
    }

    func togglePen() { penOn ? finishPen() : startPen() }

    private func startPen() {
        askBox.dismiss(); moment = nil
        inkView.strokes = []; inkView.trail = []
        // Follow-up marks belong on the display that holds the drawing.
        showInk(on: lessonVisible && !moved ? shownMoment?.screen ?? .underPointer : .underPointer)
        if speaking && !speaker.paused { speaker.togglePause(); pausedByPen = true }
        inkView.penOn = true
        inkPanel.ignoresMouseEvents = false
        escape.claim()
        chip.show("Draw on the screen · double-tap Right ⌥ when done", for: 4)
    }

    private func penDown() {
        inkView.penOn = false
        inkPanel.ignoresMouseEvents = true
        escape.release()
    }

    private func finishPen() {
        penDown()
        guard let box = Marks.bounds(inkView.strokes), let screen = inkScreen else { discardMarks(); return }
        chip.dismiss()
        moment = captureMoment()
        askBox.show(near: NSPoint(x: screen.frame.minX + box.minX, y: screen.frame.maxY - box.maxY), focus: false)
    }

    private func discardMarks() {
        penDown()
        askBox.dismiss(); chip.dismiss()
        moment = nil
        inkView.strokes = []; inkView.trail = []
        inkPanel.orderOut(nil)
        pendingWatcher.stop()
        if pausedByPen, speaker.paused { speaker.togglePause() }
        pausedByPen = false
    }

    private func hideMarks() {
        inkView.strokes = []
        if !penOn { inkPanel.orderOut(nil) }
    }

    // MARK: Asking

    func typeQuestion() {
        guard moment == nil else { return }
        inkScreen = .underPointer
        moment = captureMoment()
        askBox.show(near: NSEvent.mouseLocation, focus: true)
    }

    private func startTalking() {
        guard AVCaptureDevice.authorizationStatus(for: .audio) == .authorized else {
            AVCaptureDevice.requestAccess(for: .audio) { _ in }
            chip.show("Allow the microphone, then hold Right ⌥ again", for: 5)
            return
        }
        cancelJob(); speaker.stop(); speaking = false
        askBox.dismiss()
        if inkView.strokes.isEmpty {
            showInk(on: .underPointer)
            inkView.trail = []
            let follow: (NSEvent) -> Void = { [weak self] _ in
                guard let self, let screen = self.inkScreen, self.inkView.trail.count < 1500 else { return }
                self.inkView.trail.append(ScreenSpace.local(NSEvent.mouseLocation, in: screen.frame))
            }
            // Observing only: the app underneath still receives every movement.
            if let monitor = NSEvent.addGlobalMonitorForEvents(matching: .mouseMoved, handler: follow) { trailMonitors.append(monitor) }
        }
        do {
            try recorder.start()
            recording = true
            chip.show("Listening…")
        } catch { stopTrail(); chip.show(error.localizedDescription, for: 5) }
    }

    private func stopTrail() { trailMonitors.forEach(NSEvent.removeMonitor); trailMonitors = [] }

    private func cancelTalking() {
        stopTrail(); _ = recorder.stop(); recording = false
        discardMarks()
    }

    private func stopTalking() {
        guard recording else { return }
        recording = false
        stopTrail()
        let audio = recorder.stop()
        if penOn { penDown() }
        if inkView.strokes.isEmpty, Marks.isLoop(inkView.trail) { inkView.strokes = [inkView.trail] }
        inkView.trail = []
        guard let audio else { discardMarks(); chip.show("I didn’t hear a question", for: 3); return }
        if moment == nil { moment = captureMoment() }
        chip.show("Understanding…")
        work = Task {
            do {
                let question = try await service.transcribe(audio)
                guard !Task.isCancelled else { return }
                ask(question)
            } catch { if !Task.isCancelled { fail(error) } }
        }
    }

    private func captureMoment() -> Task<Moment, Error> {
        let screen = inkScreen ?? .underPointer
        let strokes = inkView.strokes, canvas = Canvas(displaySize: screen.frame.size)
        let pointer = ScreenSpace.local(NSEvent.mouseLocation, in: screen.frame)
        let about = lessonVisible && !moved && shownMoment?.screen.displayID == screen.displayID
        let ink = about ? CGWindowID(lesson.panel.windowNumber) : nil
        let focus = Marks.bounds(strokes).map { CGPoint(x: $0.midX, y: $0.midY) } ?? pointer
        let corner = CGDisplayBounds(screen.displayID).origin
        let anchor = CGPoint(x: corner.x + focus.x, y: corner.y + focus.y)
        let target = TargetWindow.at(anchor)
        pendingMoved = false
        pendingWatcher.watch(anchor) { [weak self] in self?.pendingMoved = true; self?.hideMarks() }
        return Task {
            let capture = try await Screen.capture(screen.displayID, ink: ink)
            let base = capture.withInk ?? capture.clean
            let shown = strokes.isEmpty ? base : Screen.mark(base, strokes: strokes, displaySize: screen.frame.size) ?? base
            return Moment(screen: screen, canvas: canvas, clean: capture.clean, emptyAreas: Screen.emptyAreas(capture.clean, canvas: canvas), shown: shown, strokes: strokes, pointer: pointer, target: target, aboutDrawing: about)
        }
    }

    func ask(_ question: String) {
        cancelJob(); speaker.stop(); speaking = false; pausedByPen = false
        let pending = moment ?? captureMoment()
        moment = nil
        chip.show("Thinking…")
        work = Task {
            do {
                let moment = try await pending.value
                try Task.checkCancellation()
                let request = makeRequest(question, moment)
                let id = try await service.start(request)
                if Task.isCancelled { await service.cancel(id); return }
                jobID = id
                begin(moment)
                while true {
                    let job = try await service.job(id)
                    try Task.checkCancellation()
                    if job.status == "error" || job.status == "cancelled" { throw ServiceError(job.message ?? "Drewie couldn’t finish that drawing.") }
                    feed.update(job)
                    if let scene = job.scene, feed.finished { finishReceiving(question, scene); break }
                    playNext()
                    try await Task.sleep(for: .milliseconds(200))
                }
            } catch { if !Task.isCancelled { fail(error) } }
        }
    }

    private func makeRequest(_ question: String, _ moment: Moment) -> LessonRequest {
        if Date().timeIntervalSince(lastAsked) > 1800 { turns = [] }
        lastAsked = Date()
        func region(_ rect: CGRect) -> Region { Region(x: Int(rect.minX), y: Int(rect.minY), width: Int(rect.width), height: Int(rect.height)) }
        let marked = Marks.bounds(moment.strokes).map(moment.canvas.toCanvas)
        let whole = region(CGRect(origin: .zero, size: moment.canvas.size))
        let touched = moment.aboutDrawing ? marked.map { box in
            (currentStep?.shapes ?? []).filter {
                CGRect(x: min($0.x, $0.x + $0.w), y: min($0.y, $0.y + $0.h), width: max(1, abs($0.w)), height: max(1, abs($0.h))).intersects(box)
            }
        } : nil
        var conversation: LessonRequest.Conversation?
        if let step = currentStep, !turns.isEmpty, shownMoment?.canvas.height == moment.canvas.height {
            conversation = .init(title: title, drawing: step, turns: turns, sourceChanged: !moment.aboutDrawing)
        }
        let data = { (jpeg: Data) in "data:image/jpeg;base64," + jpeg.base64EncodedString() }
        return LessonRequest(harness: harness, question: String(question.prefix(2000)), canvas: .init(height: moment.canvas.height),
            context: .init(title: String((moment.target?.title ?? "").prefix(300)), app: moment.target?.app ?? "", capturedAt: ISO8601DateFormatter().string(from: moment.date),
                           viewport: whole, drawingSurface: whole, markedRegionOnDrawing: marked.map(region),
                           pointerOnDrawing: region(CGRect(origin: moment.canvas.toCanvas(moment.pointer), size: .zero)), markedDrawingShapes: touched, emptyAreas: moment.emptyAreas.map(region)),
            screenshot: data(moment.shown), baseScreenshot: data(moment.clean), conversation: conversation, memory: remembers)
    }

    // MARK: Teaching

    private func begin(_ moment: Moment) {
        // The old drawing stays up while Drewie thinks about a question on it.
        feed = LessonFeed(); shownMoment = moment; check = ""
        saved.dismiss()
        if !moment.aboutDrawing { lesson.call("clear"); lessonVisible = false }
        watcher.stop()
        (watcher, pendingWatcher) = (pendingWatcher, watcher)
        watcher.onMove = { [weak self] in self?.contentMoved() }
        moved = false
        if pendingMoved { contentMoved() }
    }

    private var surfaces: [LessonSurface] { [lesson] + [saved.card].compactMap { $0 } }

    private func finishReceiving(_ question: String, _ scene: Scene) {
        jobID = nil
        title = scene.title; check = scene.check
        let answer = ([scene.title] + scene.steps.map { "\($0.title): \($0.explanation)" }).joined(separator: "\n")
        turns = Array((turns + [Turn(question: question, answer: String(answer.prefix(4000)))]).suffix(200))
        playNext()
    }

    private func playNext() {
        guard !speaking, let moment = shownMoment else { return }
        guard let (_, step) = feed.takeNext() else {
            if feed.isOver { chip.dismiss() } else if currentStep != nil, lessonVisible { chip.show("Drawing the next part…") }
            return
        }
        speaking = true; currentStep = step
        chip.dismiss()
        inkView.strokes = []; inkPanel.orderOut(nil)
        lesson.panel.setFrame(moment.screen.frame, display: true)
        lesson.panel.orderFrontRegardless()
        lessonVisible = true
        surfaces.forEach { $0.call("show", step, moment.canvas.height) }
        if moved { lesson.call("away") }

        var spoken = step.explanation
        if feed.isOver, !check.isEmpty {
            spoken += " Quick check: " + check
            lesson.call("note", spoken)
        }
        let cues = SpeechCues(text: step.explanation, cues: step.shapes.map { $0.cue ?? "" })
        let reveal = { [weak self] (position: Int) in
            let visible = cues.visible(at: position)
            self?.surfaces.forEach { $0.call("reveal", visible) }
        }
        reveal(0)
        speaker.say(spoken, progress: reveal) { [weak self] in
            reveal(.max)
            self?.speaking = false
            self?.playNext()
        }
    }

    private func contentMoved() {
        guard !moved else { return }
        moved = true
        if moment == nil { hideMarks() }
        guard let moment = shownMoment else { return }
        lesson.call("away")
        saved.offer(on: moment.screen)
    }

    private func openCard() {
        guard let moment = shownMoment else { return }
        let card = saved.showCard(on: moment.screen, image: moment.clean)
        if let currentStep {
            card.call("show", currentStep, moment.canvas.height)
            card.call("reveal", Array(currentStep.shapes.indices))
        }
    }

    func togglePause() { speaker.togglePause() }

    func replay() {
        guard canReplay else { return }
        speaker.stop(); speaking = false
        let steps = feed.steps
        feed = LessonFeed()
        feed.update(Job(status: "done", scene: Scene(title: title, steps: steps, check: check)))
        playNext()
    }

    func newConversation() { stopEverything(); turns = []; currentStep = nil }

    private func cancelJob() {
        work?.cancel(); work = nil
        if let id = jobID { jobID = nil; Task { await service.cancel(id) } }
    }

    func stopEverything() {
        cancelJob(); speaker.stop(); speaking = false
        watcher.stop(); saved.dismiss()
        discardMarks()
        lesson.call("clear"); lesson.panel.orderOut(nil); lessonVisible = false
    }

    private func fail(_ error: Error) {
        cancelJob(); discardMarks()
        let offline = (error as? URLError).map { [.cannotConnectToHost, .networkConnectionLost, .cannotFindHost].contains($0.code) } ?? false
        chip.show(offline ? "Drewie’s service isn’t running yet. Try again in a moment." : error.localizedDescription, for: 7)
        if offline { Task { await service.launchIfNeeded() } }
    }

    func prepare() { Task { await service.launchIfNeeded() } }
}
