import CoreGraphics

/// Finds blank parts of a screenshot, where notes will not cover anything.
public enum EmptySpace {
    /// `luma` is row-major brightness. Returns up to `limit` separate areas in
    /// unit coordinates (0...1, from the top left), largest first.
    public static func find(luma: [UInt8], width: Int, height: Int, cell: Int = 8, limit: Int = 4,
                            minimum: CGSize = CGSize(width: 0.12, height: 0.07)) -> [CGRect] {
        let columns = width / cell, rows = height / cell
        guard columns > 0, rows > 0, luma.count >= width * height else { return [] }
        var busy = [Bool](repeating: false, count: columns * rows)
        for row in 0..<rows {
            for column in 0..<columns {
                var low = UInt8.max, high = UInt8.min
                for y in row * cell..<(row + 1) * cell {
                    for x in column * cell..<(column + 1) * cell { let v = luma[y * width + x]; low = min(low, v); high = max(high, v) }
                }
                busy[row * columns + column] = high - low > 18
            }
        }
        var found: [CGRect] = []
        while found.count < limit, let best = largest(busy, columns: columns, rows: rows) {
            let area = CGRect(x: CGFloat(best.x) / CGFloat(columns), y: CGFloat(best.y) / CGFloat(rows),
                              width: CGFloat(best.w) / CGFloat(columns), height: CGFloat(best.h) / CGFloat(rows))
            for row in best.y..<best.y + best.h { for column in best.x..<best.x + best.w { busy[row * columns + column] = true } }
            guard best.w * best.h * 200 >= columns * rows else { break }
            if area.width >= minimum.width, area.height >= minimum.height { found.append(area) }
        }
        return found
    }

    /// Largest rectangle of free cells, by the histogram method.
    private static func largest(_ busy: [Bool], columns: Int, rows: Int) -> (x: Int, y: Int, w: Int, h: Int)? {
        var heights = [Int](repeating: 0, count: columns + 1), best: (x: Int, y: Int, w: Int, h: Int)?, area = 0
        for row in 0..<rows {
            for column in 0..<columns { heights[column] = busy[row * columns + column] ? 0 : heights[column] + 1 }
            var stack: [Int] = []
            for column in 0...columns {
                while let top = stack.last, heights[top] >= heights[column] {
                    stack.removeLast()
                    let left = (stack.last ?? -1) + 1, h = heights[top], w = column - left
                    if w * h > area { area = w * h; best = (left, row - h + 1, w, h) }
                }
                stack.append(column)
            }
        }
        return best
    }
}
