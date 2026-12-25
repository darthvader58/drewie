import XCTest
@testable import DrewieCore

final class KeyGestureTests: XCTestCase {
    func testHoldTalksUntilRelease() {
        var key = KeyGesture()
        key.press(at: 0, typed: 5)
        XCTAssertNil(key.tick(at: 0.2, typed: 5))
        XCTAssertEqual(key.tick(at: 0.31, typed: 5), .startTalking)
        XCTAssertNil(key.tick(at: 1, typed: 5))
        XCTAssertEqual(key.release(at: 2, typed: 5), .stopTalking)
        XCTAssertNil(key.tick(at: 3, typed: 5))
    }

    func testDoubleTapTogglesPenWithoutASingleTap() {
        var key = KeyGesture()
        key.press(at: 0, typed: 0); XCTAssertNil(key.release(at: 0.08, typed: 0))
        key.press(at: 0.2, typed: 0); XCTAssertEqual(key.release(at: 0.28, typed: 0), .togglePen)
        XCTAssertNil(key.tick(at: 1, typed: 0)); XCTAssertFalse(key.needsTicks)
    }

    func testOneTapIsReportedOnceTheSecondCanNoLongerCome() {
        var key = KeyGesture()
        key.press(at: 0, typed: 0); XCTAssertNil(key.release(at: 0.1, typed: 0))
        XCTAssertNil(key.tick(at: 0.3, typed: 0)); XCTAssertEqual(key.tick(at: 0.5, typed: 0), .singleTap)
        XCTAssertNil(key.tick(at: 0.6, typed: 0))
    }

    func testTypingAccentsNeverTriggersDrewie() {
        var key = KeyGesture()
        key.press(at: 0, typed: 0); XCTAssertNil(key.release(at: 0.1, typed: 1))
        XCTAssertNil(key.tick(at: 1, typed: 1))
        key.press(at: 2, typed: 1); XCTAssertNil(key.tick(at: 2.2, typed: 2))
        XCTAssertNil(key.tick(at: 2.6, typed: 2)); XCTAssertNil(key.release(at: 3, typed: 2))
        key.press(at: 4, typed: 2); XCTAssertEqual(key.tick(at: 4.4, typed: 2), .startTalking)
        XCTAssertEqual(key.tick(at: 5, typed: 3), .cancelTalking)
    }
}

final class CanvasTests: XCTestCase {
    func testCirclesStayRoundOnEveryDisplay() {
        for size in [CGSize(width: 1512, height: 982), CGSize(width: 3440, height: 1440), CGSize(width: 1080, height: 1920)] {
            let canvas = Canvas(displaySize: size)
            let box = canvas.toCanvas(CGRect(x: 100, y: 100, width: 200, height: 200))
            XCTAssertEqual(box.width / box.height, 1, accuracy: 0.01)
        }
    }

    func testScreenPointsFlipWithinTheirOwnDisplay() {
        let second = CGRect(x: 1512, y: -300, width: 1920, height: 1080)
        XCTAssertEqual(ScreenSpace.local(CGPoint(x: 1512, y: 780), in: second), .zero)
        XCTAssertEqual(ScreenSpace.local(CGPoint(x: 1612, y: 680), in: second), CGPoint(x: 100, y: 100))
    }

    func testOnlyADeliberateLoopCountsAsPointing() {
        let circle = (0...30).map { i -> CGPoint in
            let a = Double(i) / 30 * 2 * .pi; return CGPoint(x: 200 + 60 * cos(a), y: 200 + 40 * sin(a))
        }
        XCTAssertTrue(Marks.isLoop(circle))
        XCTAssertFalse(Marks.isLoop((0...30).map { CGPoint(x: Double($0) * 10, y: Double($0) * 6) }))
        let wiggle = (0...30).map { i -> CGPoint in let t = Double(i <= 15 ? i : 30 - i); return CGPoint(x: t * 10, y: t * 6) }
        XCTAssertFalse(Marks.isLoop(wiggle)); XCTAssertFalse(Marks.isLoop([]))
        XCTAssertEqual(Marks.bounds([[CGPoint(x: 5, y: 9)], [CGPoint(x: 1, y: 20)]]), CGRect(x: 1, y: 9, width: 4, height: 11))
    }
}

final class EmptySpaceTests: XCTestCase {
    func testNotesOnlyGoWhereNothingIsShown() {
        let width = 320, height = 200
        var luma = [UInt8](repeating: 30, count: width * height)
        for y in 0..<120 { for x in 0..<160 where (x + y) % 3 == 0 { luma[y * width + x] = 220 } }
        let areas = EmptySpace.find(luma: luma, width: width, height: height)
        XCTAssertEqual(areas.first, CGRect(x: 0.5, y: 0, width: 0.5, height: 1))
        let content = CGRect(x: 0, y: 0, width: 0.49, height: 0.59)
        XCTAssertFalse(areas.contains { $0.intersects(content) })
        for (i, a) in areas.enumerated() { for b in areas.dropFirst(i + 1) { XCTAssertTrue(a.intersection(b).width * a.intersection(b).height < 1e-9) } }
    }

    func testABusyScreenHasNoEmptySpace() {
        let noise = (0..<320 * 200).map { UInt8($0 % 2 * 255) }
        XCTAssertTrue(EmptySpace.find(luma: noise, width: 320, height: 200).isEmpty)
    }
}

final class LessonTests: XCTestCase {
    func testShapesAppearWithTheirWords() {
        let text = "Start at the long side. Then the short side meets it, and the long side wins."
        let cues = SpeechCues(text: text, cues: ["The long side", "short side,", "not spoken", "long side wins"])
        XCTAssertEqual(cues.visible(at: 0), [])
        XCTAssertEqual(cues.visible(at: 9), [0])
        XCTAssertEqual(cues.visible(at: 33), [0, 1, 2])
        XCTAssertEqual(cues.visible(at: text.count), [0, 1, 2, 3])
    }

    func testMissingCuesAreSpreadThroughTheSpeech() {
        XCTAssertEqual(SpeechCues(text: String(repeating: "a", count: 90), cues: ["", "", ""]).offsets, [0, 30, 60])
    }

    func testPlaybackStartsBeforeTheLessonIsComplete() throws {
        func job(_ json: String) throws -> Job { try JSONDecoder().decode(Job.self, from: Data(json.utf8)) }
        let a = #"{"title":"a","explanation":"","shapes":[]}"#, b = #"{"title":"b","explanation":"","shapes":[]}"#
        var feed = LessonFeed()
        feed.update(try job(#"{"status":"running","steps":[]}"#)); XCTAssertNil(feed.takeNext())
        feed.update(try job(#"{"status":"running","steps":[\#(a)]}"#))
        XCTAssertEqual(feed.takeNext()?.step.title, "a"); XCTAssertNil(feed.takeNext()); XCTAssertFalse(feed.isOver)
        feed.update(try job(#"{"status":"done","scene":{"title":"t","intro":"","check":"","steps":[\#(a),\#(b)]}}"#))
        XCTAssertEqual(feed.takeNext()?.step.title, "b"); XCTAssertTrue(feed.isOver)
    }

    func testRecordingsBecomeValidWav() {
        let wav = WavEncoder.encode([0, 1, -1], sampleRate: 16000)
        XCTAssertEqual(wav.count, 50); XCTAssertEqual(String(decoding: wav.prefix(4), as: UTF8.self), "RIFF")
        XCTAssertEqual(Array(wav.suffix(4)), [1, 0, 255, 255])
    }
}
