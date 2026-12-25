import AppKit
import DrewieCore

struct ServiceError: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

enum AppPaths {
    private static func info(_ key: String) -> String? { Bundle.main.object(forInfoDictionaryKey: key) as? String }
    /// The build script records where the project and Node live.
    static let project = URL(fileURLWithPath: info("DrewieProject") ?? FileManager.default.currentDirectoryPath)
    static let node = info("DrewieNode") ?? "/opt/homebrew/bin/node"
    static let resources = Bundle.main.resourceURL!
    static let mascot: NSImage = NSImage(contentsOf: resources.appendingPathComponent("mascot.svg")) ?? NSImage()
}

struct Region: Encodable { let x, y, width, height: Int }
struct Turn: Codable { let question: String, answer: String }

struct LessonRequest: Encodable {
    struct CanvasSize: Encodable { let height: Int }
    struct Context: Encodable {
        let title: String, app: String, capturedAt: String
        let viewport: Region, drawingSurface: Region
        let markedRegionOnDrawing: Region?, pointerOnDrawing: Region?
        let markedDrawingShapes: [Shape]?
        let emptyAreas: [Region]
    }
    struct Conversation: Encodable { let title: String, drawing: Step, turns: [Turn], sourceChanged: Bool }
    let harness: String, question: String, canvas: CanvasSize, context: Context
    let screenshot: String, baseScreenshot: String
    let conversation: Conversation?
    let memory: Bool
}

/// Drewie's local service: loopback only, authenticated with the pairing token.
struct Service {
    private let base = URL(string: "http://127.0.0.1:4317")!

    private func request<T: Decodable>(_ method: String, _ path: String, body: Data? = nil, timeout: TimeInterval = 15) async throws -> T {
        let file = AppPaths.project.appendingPathComponent(".runtime/pairing-token")
        guard let token = try? String(contentsOf: file, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines) else { throw ServiceError("Drewie’s local service hasn’t been set up yet.") }
        var request = URLRequest(url: base.appendingPathComponent(path), timeoutInterval: timeout)
        request.httpMethod = method
        request.httpBody = body
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) == true else {
            throw ServiceError((try? JSONDecoder().decode(Problem.self, from: data))?.error ?? "Drewie’s local service had a problem.")
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private struct Problem: Decodable { let error: String }
    private struct Ok: Decodable {}
    private struct Started: Decodable { let id: String }
    private struct Transcript: Decodable { let text: String }

    func isUp() async -> Bool { (try? await request("GET", "api/health", timeout: 2) as Ok) != nil }
    func start(_ lesson: LessonRequest) async throws -> String { (try await request("POST", "api/jobs", body: JSONEncoder().encode(lesson)) as Started).id }
    func job(_ id: String) async throws -> Job { try await request("GET", "api/jobs/" + id) }
    func cancel(_ id: String) async { _ = try? await request("DELETE", "api/jobs/" + id) as Ok }
    func transcribe(_ wav: Data) async throws -> String {
        let body = try JSONEncoder().encode(["mime": "audio/wav", "audio": wav.base64EncodedString()])
        return (try await request("POST", "api/voice/transcribe", body: body, timeout: 50) as Transcript).text
    }

    /// Starts the drawing service first, then memory and the other helpers.
    func launchIfNeeded() async {
        if await !isUp() { await run(["drewie"]) }
        await run([])
    }

    private func run(_ names: [String]) async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            let process = Process()
            process.executableURL = URL(fileURLWithPath: AppPaths.node)
            process.arguments = [AppPaths.project.appendingPathComponent("scripts/services.js").path, "start"] + names
            process.currentDirectoryURL = AppPaths.project
            let home = NSHomeDirectory()
            process.environment = ProcessInfo.processInfo.environment.merging(["PATH": "\(home)/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"]) { $1 }
            process.standardOutput = FileHandle.nullDevice
            process.standardError = FileHandle.nullDevice
            process.terminationHandler = { _ in done.resume() }
            do { try process.run() } catch { process.terminationHandler = nil; done.resume() }
        }
    }
}
