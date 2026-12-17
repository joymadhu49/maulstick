// Lifts the foreground subject out of a picture using Apple Vision, fully offline.
import AppKit
import CoreImage
import Vision

let args = CommandLine.arguments
guard args.count == 4, let tighten = Double(args[3]) else { FileHandle.standardError.write("usage: cutout in out.png tighten\n".data(using: .utf8)!); exit(2) }
guard let input = CIImage(contentsOf: URL(fileURLWithPath: args[1]), options: [.applyOrientationProperty: true]) else {
    FileHandle.standardError.write("cannot read image\n".data(using: .utf8)!); exit(1)
}
let handler = VNImageRequestHandler(ciImage: input)
let request = VNGenerateForegroundInstanceMaskRequest()
do {
    try handler.perform([request])
    guard let found = request.results?.first, !found.allInstances.isEmpty else {
        FileHandle.standardError.write("no clear subject found\n".data(using: .utf8)!); exit(3)
    }
    // Pull the edge in a little, so no sliver of the old background comes along.
    var mask = CIImage(cvPixelBuffer: try found.generateScaledMaskForImage(forInstances: found.allInstances, from: handler))
    let extent = input.extent
    if tighten > 0 {
        mask = mask.clampedToExtent().applyingFilter("CIMorphologyMinimum", parameters: ["inputRadius": tighten])
            .applyingFilter("CIGaussianBlur", parameters: ["inputRadius": 0.6]).cropped(to: extent)
    }
    let lifted = input.applyingFilter("CIBlendWithMask", parameters: ["inputBackgroundImage": CIImage(color: .clear).cropped(to: extent), "inputMaskImage": mask])
    let space = CGColorSpace(name: CGColorSpace.sRGB)!
    try CIContext().writePNGRepresentation(of: lifted, to: URL(fileURLWithPath: args[2]), format: .RGBA8, colorSpace: space)
} catch {
    FileHandle.standardError.write("\(error.localizedDescription)\n".data(using: .utf8)!); exit(1)
}
