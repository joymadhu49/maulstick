// Saves an Apple SF Symbol as a tintable picture: symbol NAME WEIGHT OUT.png
import AppKit
let a = CommandLine.arguments
guard a.count == 4 else { exit(2) }
let weights: [String: NSFont.Weight] = ["100": .ultraLight, "200": .thin, "300": .light, "400": .regular, "500": .medium, "600": .semibold, "700": .bold, "800": .heavy, "900": .black]
guard let base = NSImage(systemSymbolName: a[1], accessibilityDescription: nil),
      let image = base.withSymbolConfiguration(.init(pointSize: 100, weight: weights[a[2]] ?? .regular)) else {
    FileHandle.standardError.write("unknown symbol\n".data(using: .utf8)!); exit(3)
}
let s = image.size
let b = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(ceil(s.width * 2)), pixelsHigh: Int(ceil(s.height * 2)), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
b.size = s
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: b)
image.draw(in: NSRect(origin: .zero, size: s))
NSGraphicsContext.restoreGraphicsState()
try! b.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[3]))
