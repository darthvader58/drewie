import Foundation

public struct Shape: Codable, Equatable {
    public var kind: String, x: Double, y: Double, w: Double, h: Double, text: String, color: String
    public var cue: String?

    public init(kind: String, x: Double, y: Double, w: Double, h: Double, text: String = "", color: String = "purple", cue: String? = nil) {
        self.kind = kind; self.x = x; self.y = y; self.w = w; self.h = h; self.text = text; self.color = color; self.cue = cue
    }
}

public struct Step: Codable, Equatable {
    public var title: String, explanation: String, shapes: [Shape]

    public init(title: String, explanation: String, shapes: [Shape]) { self.title = title; self.explanation = explanation; self.shapes = shapes }
}

public struct Scene: Codable, Equatable {
    public var title: String, intro: String, steps: [Step], check: String

    public init(title: String, intro: String = "", steps: [Step], check: String) { self.title = title; self.intro = intro; self.steps = steps; self.check = check }
}

/// One reply from the service while a lesson is being written.
public struct Job: Decodable {
    public var status: String
    public var message: String?
    public var steps: [Step]?
    public var scene: Scene?

    public init(status: String, message: String? = nil, steps: [Step]? = nil, scene: Scene? = nil) {
        self.status = status; self.message = message; self.steps = steps; self.scene = scene
    }
}

/// Which step to play next while later ones may still be arriving.
public struct LessonFeed {
    public private(set) var steps: [Step] = []
    public private(set) var finished = false
    public private(set) var next = 0

    public init() {}

    public mutating func update(_ job: Job) {
        if let scene = job.scene, job.status == "done" {
            steps = Array(steps.prefix(next)) + scene.steps.dropFirst(next)
            finished = true
        } else if let arrived = job.steps, arrived.count > steps.count {
            steps += arrived.dropFirst(steps.count)
        }
    }

    public mutating func takeNext() -> (index: Int, step: Step)? {
        guard next < steps.count else { return nil }
        defer { next += 1 }
        return (next, steps[next])
    }

    public var isOver: Bool { finished && next >= steps.count }
}
