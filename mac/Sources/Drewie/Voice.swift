import AVFoundation
import DrewieCore

/// Records a question in memory only.
final class Recorder {
    static let rate = 16000, limit = 90 * 16000
    private let engine = AVAudioEngine()
    private let lock = NSLock()
    private var samples: [Int16] = []

    func start() throws {
        let input = engine.inputNode, source = input.outputFormat(forBus: 0)
        guard source.sampleRate > 0, let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: Double(Self.rate), channels: 1, interleaved: true),
              let converter = AVAudioConverter(from: source, to: format) else { throw ServiceError("No microphone is available.") }
        lock.withLock { samples = [] }
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 4096, format: source) { [weak self] buffer, _ in
            guard let self, let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(Double(buffer.frameLength) * format.sampleRate / source.sampleRate) + 32) else { return }
            var used = false
            converter.convert(to: out, error: nil) { _, status in
                status.pointee = used ? .noDataNow : .haveData
                defer { used = true }
                return used ? nil : buffer
            }
            guard let data = out.int16ChannelData else { return }
            self.lock.withLock {
                let room = max(0, Self.limit - self.samples.count)
                self.samples.append(contentsOf: UnsafeBufferPointer(start: data[0], count: min(room, Int(out.frameLength))))
            }
        }
        try engine.start()
    }

    /// Returns nil when nothing meaningful was said into it.
    func stop() -> Data? {
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        let recorded = lock.withLock { defer { samples = [] }; return samples }
        return recorded.count > Self.rate / 3 ? WavEncoder.encode(recorded, sampleRate: Self.rate) : nil
    }
}

/// Speaks a step and reports how far it has got, so ink can follow the words.
@MainActor
final class Speaker: NSObject, AVSpeechSynthesizerDelegate {
    private let synthesizer = AVSpeechSynthesizer()
    private var current: AVSpeechUtterance?
    private var onProgress: ((Int) -> Void)?
    private var onDone: (() -> Void)?
    private var silent: Timer?
    private var silentPosition = 0.0
    private(set) var paused = false
    var muted = false
    var speed = 1.0

    /// The best installed English voice, avoiding novelty ones.
    private lazy var voice: AVSpeechSynthesisVoice? = {
        let better = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.language.hasPrefix("en") && $0.quality != .default && !$0.voiceTraits.contains(.isNoveltyVoice)
        }
        return better.max { ($0.quality.rawValue, $0.language == "en-US" ? 1 : 0) < ($1.quality.rawValue, $1.language == "en-US" ? 1 : 0) }
            ?? AVSpeechSynthesisVoice(language: "en-US")
    }()

    override init() { super.init(); synthesizer.delegate = self }

    func say(_ text: String, progress: @escaping (Int) -> Void, done: @escaping () -> Void) {
        stop()
        onProgress = progress; onDone = done
        if muted {
            let length = (text as NSString).length
            silentPosition = 0
            silent = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated {
                    guard let self, !self.paused else { return }
                    self.silentPosition += 1.5 * self.speed
                    self.onProgress?(Int(self.silentPosition))
                    if Int(self.silentPosition) >= length + 12 { self.finish() }
                }
            }
            return
        }
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = voice
        utterance.rate = Self.rate(for: speed)
        current = utterance
        synthesizer.speak(utterance)
    }

    nonisolated static func rate(for speed: Double) -> Float { AVSpeechUtteranceDefaultSpeechRate + Float(speed - 1) * 0.12 }

    private func finish() {
        silent?.invalidate(); silent = nil; current = nil
        let done = onDone
        onDone = nil; onProgress = nil
        done?()
    }

    func stop() {
        silent?.invalidate(); silent = nil
        current = nil; onDone = nil; onProgress = nil; paused = false
        synthesizer.stopSpeaking(at: .immediate)
    }

    func togglePause() {
        paused.toggle()
        if paused { synthesizer.pauseSpeaking(at: .word) } else { synthesizer.continueSpeaking() }
    }

    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange, utterance: AVSpeechUtterance) {
        let id = ObjectIdentifier(utterance)
        DispatchQueue.main.async { MainActor.assumeIsolated { if self.current.map(ObjectIdentifier.init) == id { self.onProgress?(range.location) } } }
    }
    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        let id = ObjectIdentifier(utterance)
        DispatchQueue.main.async { MainActor.assumeIsolated { if self.current.map(ObjectIdentifier.init) == id { self.finish() } } }
    }
}
