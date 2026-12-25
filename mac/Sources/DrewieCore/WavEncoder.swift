import Foundation

public enum WavEncoder {
    /// 16-bit mono PCM in memory; recordings never touch the disk.
    public static func encode(_ samples: [Int16], sampleRate: Int) -> Data {
        var data = Data()
        func text(_ value: String) { data.append(contentsOf: value.utf8) }
        func number<T: FixedWidthInteger>(_ value: T) { withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) } }
        let bytes = samples.count * 2
        text("RIFF"); number(UInt32(36 + bytes)); text("WAVEfmt ")
        number(UInt32(16)); number(UInt16(1)); number(UInt16(1))
        number(UInt32(sampleRate)); number(UInt32(sampleRate * 2)); number(UInt16(2)); number(UInt16(16))
        text("data"); number(UInt32(bytes))
        samples.withUnsafeBytes { data.append(contentsOf: $0) }
        return data
    }
}
