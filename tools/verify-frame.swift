import Foundation
import CoreGraphics
import ImageIO

// A simulator launch returns before SwiftUI draws. Ignore system bars and sample
// the center of the screen so an empty launch frame cannot count as evidence.
guard CommandLine.arguments.count == 2,
      let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL, nil),
      let frame = CGImageSourceCreateImageAtIndex(source, 0, nil),
      let canvas = CGContext(data: nil, width: 128, height: 240, bitsPerComponent: 8,
                             bytesPerRow: 128 * 4, space: CGColorSpaceCreateDeviceRGB(),
                             bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
      let pixels = canvas.data?.assumingMemoryBound(to: UInt8.self)
else { exit(2) }
canvas.interpolationQuality = .medium
canvas.draw(frame, in: CGRect(x: 0, y: 0, width: 128, height: 240))
// A busy runner can show the underlying directory for several seconds
// before the business sheet appears. Require the dimmed status bar as
// well as the content below it, so a frame of the directory won't pass.
if ProcessInfo.processInfo.environment["EXPECT_BUSINESS_SHEET"] == "1" {
    var shaded = 0
    for y in 2..<8 {
        for x in 10..<118 {
            let i = 4 * (128 * y + x)
            if pixels[i] < 231 && pixels[i+1] < 230 && pixels[i+2] < 226 { shaded += 1 }
        }
    }
    guard shaded > 320 else { exit(1) }
}
var ink = 0
var paper = 0
var bands = Set<Int>()
for y in 24..<216 {
    for x in 6..<122 {
        let i = 4 * (128 * y + x)
        let r = Int(pixels[i]), g = Int(pixels[i+1]), b = Int(pixels[i+2])
        if r < 168 && g < 185 && b < 185 {
            ink += 1
            bands.insert(y / 32)
        }
        if r > 215 && g > 215 && b > 195 { paper += 1 }
    }
}
guard ink > 90 && paper > 1400 && bands.count >= 3 else { exit(1) }
