import AppKit
import AVFoundation
import DrewieCore
import ServiceManagement

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private let companion = Companion(), keys = KeyWatcher()
    private var permissionTimer: Timer?

    func applicationDidFinishLaunching(_ notification: Notification) {
        status.button?.image = NSImage(systemSymbolName: "pencil.and.scribble", accessibilityDescription: "Drewie")
        let menu = NSMenu()
        menu.delegate = self
        status.menu = menu
        companion.prepare()
        keys.onAction = { [weak self] in self?.companion.perform($0) }
        if !keys.start() {
            CGRequestListenEventAccess()
            // Start as soon as access is granted, without asking for a relaunch.
            permissionTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] timer in
                MainActor.assumeIsolated { if self?.keys.start() == true { timer.invalidate() } }
            }
        }
        if !CGPreflightScreenCaptureAccess() { CGRequestScreenCaptureAccess() }
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        func add(_ title: String, _ action: Selector?, on: Bool = false, enabled: Bool = true, to target: NSMenu? = nil, value: Any? = nil) {
            let item = NSMenuItem(title: title, action: enabled ? action : nil, keyEquivalent: "")
            item.target = self; item.state = on ? .on : .off; item.representedObject = value
            (target ?? menu).addItem(item)
        }
        func submenu(_ title: String, _ action: Selector, _ choices: [(String, AnyHashable)], current: AnyHashable) {
            let child = NSMenu()
            for (name, value) in choices { add(name, action, on: value == current, to: child, value: value) }
            let item = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            item.submenu = child
            menu.addItem(item)
        }
        if !keys.isRunning { add("⚠️ Allow Input Monitoring for the Right ⌥ key…", #selector(openInputSettings)) }
        if !CGPreflightScreenCaptureAccess() { add("⚠️ Allow Screen Recording so Drewie can see…", #selector(openScreenSettings)) }
        if AVCaptureDevice.authorizationStatus(for: .audio) != .authorized { add("⚠️ Allow the microphone to ask aloud…", #selector(allowMicrophone)) }
        if menu.numberOfItems > 0 { menu.addItem(.separator()) }
        add("Hold Right ⌥ to ask · double-tap to draw · tap to stop", nil)
        add(companion.penOn ? "Finish drawing" : "Draw on the screen", #selector(pen))
        add("Type a question…", #selector(type))
        menu.addItem(.separator())
        add(companion.isPaused ? "Resume" : "Pause", #selector(pause))
        add("Replay", #selector(replay), enabled: companion.canReplay)
        add("Stop and clear", #selector(stop))
        add("Mute voice", #selector(mute), on: companion.muted)
        submenu("Speed", #selector(setSpeed), [("1×", 1.0), ("1.5×", 1.5), ("2×", 2.0)], current: companion.speed)
        submenu("Draw with", #selector(setHarness), [("Claude", "claude"), ("GPT · Codex", "codex"), ("GPT · OpenCode", "gpt-opencode"), ("NVIDIA · Nebius", "nebius")], current: companion.harness)
        menu.addItem(.separator())
        add("Start a new conversation", #selector(newConversation))
        add("Remember what I learn", #selector(memory), on: companion.remembers)
        add("Open at login", #selector(login), on: SMAppService.mainApp.status == .enabled)
        add("Model connections…", #selector(connections))
        menu.addItem(.separator())
        add("Quit Drewie", #selector(quit))
    }

    private func settings(_ pane: String) { NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?" + pane)!) }
    @objc private func openInputSettings() { CGRequestListenEventAccess(); settings("Privacy_ListenEvent") }
    @objc private func openScreenSettings() { CGRequestScreenCaptureAccess(); settings("Privacy_ScreenCapture") }
    @objc private func allowMicrophone() {
        if AVCaptureDevice.authorizationStatus(for: .audio) == .notDetermined { AVCaptureDevice.requestAccess(for: .audio) { _ in } } else { settings("Privacy_Microphone") }
    }
    @objc private func pen() { companion.togglePen() }
    @objc private func type() { companion.typeQuestion() }
    @objc private func pause() { companion.togglePause() }
    @objc private func replay() { companion.replay() }
    @objc private func stop() { companion.stopEverything() }
    @objc private func mute() { companion.muted.toggle() }
    @objc private func setSpeed(_ item: NSMenuItem) { if let value = item.representedObject as? Double { companion.speed = value } }
    @objc private func setHarness(_ item: NSMenuItem) { if let value = item.representedObject as? String { companion.harness = value } }
    @objc private func newConversation() { companion.newConversation() }
    @objc private func memory() { companion.remembers.toggle() }
    @objc private func login() {
        do { if SMAppService.mainApp.status == .enabled { try SMAppService.mainApp.unregister() } else { try SMAppService.mainApp.register() } }
        catch { NSSound.beep() }
    }
    @objc private func connections() { NSWorkspace.shared.open(URL(string: "http://127.0.0.1:4317/connections")!) }
    @objc private func quit() { companion.stopEverything(); NSApp.terminate(nil) }
}

// `Drewie --empty-areas <screenshot.jpg>` prints what the app would call blank.
if let flag = CommandLine.arguments.firstIndex(of: "--empty-areas"), let data = FileManager.default.contents(atPath: CommandLine.arguments[flag + 1]),
   let image = NSBitmapImageRep(data: data) {
    let canvas = Canvas(displaySize: CGSize(width: image.pixelsWide, height: image.pixelsHigh))
    let areas = Screen.emptyAreas(data, canvas: canvas).map { ["x": Int($0.minX), "y": Int($0.minY), "width": Int($0.width), "height": Int($0.height)] }
    print(String(decoding: try JSONEncoder().encode(areas), as: UTF8.self))
    exit(0)
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let selfTest = CommandLine.arguments.firstIndex(of: "--self-test")
let delegate: NSApplicationDelegate = MainActor.assumeIsolated {
    if let selfTest { return SelfTest(output: URL(fileURLWithPath: CommandLine.arguments[selfTest + 1])) }
    return AppDelegate()
}
app.delegate = delegate
app.run()
