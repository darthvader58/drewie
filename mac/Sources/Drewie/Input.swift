import AppKit
import Carbon.HIToolbox
import DrewieCore

/// Watches one modifier key. The event tap is listen-only and sees modifier
/// changes, not typing; whether anything was typed comes from a system counter.
@MainActor
final class KeyWatcher {
    static let rightOption: Int64 = 61
    var onAction: ((KeyGesture.Action) -> Void)?
    private var gesture = KeyGesture()
    private var tap: CFMachPort?
    private var ticker: Timer?

    private var typed: Int { Int(CGEventSource.counterForEventType(.combinedSessionState, eventType: .keyDown)) }
    private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }
    var isRunning: Bool { tap != nil }

    func start() -> Bool {
        if tap != nil { return true }
        guard CGPreflightListenEventAccess() else { return false }
        let callback: CGEventTapCallBack = { _, type, event, info in
            let watcher = Unmanaged<KeyWatcher>.fromOpaque(info!).takeUnretainedValue()
            let code = event.getIntegerValueField(.keyboardEventKeycode), flags = event.flags.rawValue
            MainActor.assumeIsolated { watcher.handle(type, code: code, flags: flags) }
            return Unmanaged.passUnretained(event)
        }
        guard let port = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .tailAppendEventTap, options: .listenOnly,
                                           eventsOfInterest: 1 << CGEventType.flagsChanged.rawValue, callback: callback,
                                           userInfo: Unmanaged.passUnretained(self).toOpaque()) else { return false }
        tap = port
        CFRunLoopAddSource(CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(nil, port, 0), .commonModes)
        return true
    }

    private func handle(_ type: CGEventType, code: Int64, flags: UInt64) {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if let tap { CGEvent.tapEnable(tap: tap, enable: true) }
            return
        }
        guard code == Self.rightOption else { return }
        // Bit 0x40 is the right Option key itself, so the left one cannot confuse it.
        if flags & 0x40 != 0 { gesture.press(at: now, typed: typed) }
        else if let action = gesture.release(at: now, typed: typed) { onAction?(action) }
        if gesture.needsTicks, ticker == nil {
            let timer = Timer(timeInterval: 0.03, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.tick() } }
            RunLoop.main.add(timer, forMode: .common)
            ticker = timer
        }
    }

    private func tick() {
        if let action = gesture.tick(at: now, typed: typed) { onAction?(action) }
        if !gesture.needsTicks { ticker?.invalidate(); ticker = nil }
    }
}

/// Claims Escape only while the pen is on, so it still works normally elsewhere.
@MainActor
final class EscapeKey {
    static var onPress: (() -> Void)?
    private var key: EventHotKeyRef?
    private static var handlerInstalled = false

    func claim() {
        guard key == nil else { return }
        if !Self.handlerInstalled {
            var kind = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
            InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
                MainActor.assumeIsolated { EscapeKey.onPress?() }
                return noErr
            }, 1, &kind, nil, nil)
            Self.handlerInstalled = true
        }
        RegisterEventHotKey(UInt32(kVK_Escape), 0, EventHotKeyID(signature: 0x44524557, id: 1), GetApplicationEventTarget(), 0, &key)
    }

    func release() { if let key { UnregisterEventHotKey(key) }; key = nil }
}
