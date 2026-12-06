// Cuts the subject out of a picture with macOS's own subject lifting (Vision), keeping the original pixels.
//
//   swiftc -O tools/look/cutout.swift -o /tmp/cutout     (build once)
//   cutout IN.png OUT.png [--flat-grey]
//
// OUT.png is the same size as IN with everything but the subject see-through. Nothing is redrawn, so a design
// picture stays exactly the design: an image model asked to "remove the background" repaints the character.
// Prints the subject's bounding box in pixels (x y width height, from the top left) as JSON.
//
// --flat-grey: for a picture on a plain, flat, light-grey background with no cast shadow. Subject lifting alone
// drops things it takes for scenery (a pack frame behind a man, a bag standing beside a woman). With this flag
// every pixel that is clearly not background (coloured, or much darker than the corners) is kept as well, so
// the cut-out is the lifted subject plus whatever it carries. Light neutral parts (white hair, a grey shawl)
// still come from the lifted subject. Don't use it on pictures with a ground shadow.
import CoreImage
import CoreML
import Foundation
import ImageIO
import Vision

let args = CommandLine.arguments
guard args.count >= 3 else {
    FileHandle.standardError.write("usage: cutout IN OUT.png [--flat-grey]\n".data(using: .utf8)!)
    exit(2)
}
let inURL = URL(fileURLWithPath: args[1])
let outURL = URL(fileURLWithPath: args[2])
let flatGrey = args.contains("--flat-grey")

guard let input = CIImage(contentsOf: inURL) else {
    FileHandle.standardError.write("cannot read \(args[1])\n".data(using: .utf8)!)
    exit(1)
}
let handler = VNImageRequestHandler(ciImage: input, options: [:])
// Subject lifting runs on the Neural Engine by default. On 2026-12-06 at about 5:15 AM the Neural Engine refused to
// load the model ("Could not build inference plan - ANECF error: failed to load ANE model", on pictures that had cut
// cleanly an hour before), so on any failure the same request is tried again on the GPU, then the CPU.
// --device ane|gpu|cpu picks one and tries no other.
func pickDevice(_ request: VNRequest, _ want: String) -> Bool {
    guard let stages = try? request.supportedComputeStageDevices, let devices = stages[.main] else { return false }
    for d in devices {
        var kind = "?"
        switch d {
        case .cpu: kind = "cpu"
        case .gpu: kind = "gpu"
        case .neuralEngine: kind = "ane"
        @unknown default: kind = "?"
        }
        if kind == want { request.setComputeDevice(d, for: .main); return true }
    }
    return false
}
var wantDevice: String? = nil
if let i = args.firstIndex(of: "--device"), i + 1 < args.count { wantDevice = args[i + 1] }
var request = VNGenerateForegroundInstanceMaskRequest()
var lastError: Error? = nil
var ran = false
for device in wantDevice.map({ [$0] }) ?? ["default", "gpu", "cpu"] {
    request = VNGenerateForegroundInstanceMaskRequest()
    if device != "default" && !pickDevice(request, device) {
        FileHandle.standardError.write("no \(device) device for subject lifting\n".data(using: .utf8)!)
        continue
    }
    do {
        try handler.perform([request])
        if device != "default" { FileHandle.standardError.write("subject lifting ran on: \(device)\n".data(using: .utf8)!) }
        ran = true
        break
    } catch {
        lastError = error
        FileHandle.standardError.write("vision failed on \(device): \(error)\n".data(using: .utf8)!)
    }
}
guard ran else {
    FileHandle.standardError.write("vision failed: \(String(describing: lastError))\n".data(using: .utf8)!)
    exit(1)
}
guard let obs = request.results?.first, !obs.allInstances.isEmpty else {
    FileHandle.standardError.write("no subject found\n".data(using: .utf8)!)
    exit(1)
}
let ctx = CIContext(options: [.workingColorSpace: NSNull()])
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
let gray = CGColorSpace(name: CGColorSpace.linearGray)!
do {
    let maskBuf = try obs.generateScaledMaskForImage(forInstances: obs.allInstances, from: handler)
    let mask = CIImage(cvPixelBuffer: maskBuf)
    let w = Int(input.extent.width), h = Int(input.extent.height)
    var rgba = [UInt8](repeating: 0, count: w * h * 4)
    ctx.render(input, toBitmap: &rgba, rowBytes: w * 4, bounds: input.extent, format: .RGBA8, colorSpace: srgb)
    var alpha = [UInt8](repeating: 0, count: w * h)
    let scaled = mask.transformed(by: CGAffineTransform(scaleX: CGFloat(w) / mask.extent.width, y: CGFloat(h) / mask.extent.height))
    ctx.render(scaled, toBitmap: &alpha, rowBytes: w, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .L8, colorSpace: gray)
    if flatGrey {
        // the background's brightness: the median of the four corner patches
        var lum = [Int]()
        for (cx, cy) in [(0, 0), (w - 24, 0), (0, h - 24), (w - 24, h - 24)] {
            for y in cy..<(cy + 24) { for x in cx..<(cx + 24) {
                let i = (y * w + x) * 4
                lum.append((Int(rgba[i]) + Int(rgba[i + 1]) + Int(rgba[i + 2])) / 3)
            } }
        }
        lum.sort()
        let bg = lum[lum.count / 2]
        var key = [UInt8](repeating: 0, count: w * h)
        for p in 0..<(w * h) {
            let r = Int(rgba[p * 4]), g = Int(rgba[p * 4 + 1]), b = Int(rgba[p * 4 + 2])
            let sat = max(r, max(g, b)) - min(r, min(g, b))
            let l = (r + g + b) / 3
            if sat > 20 || l < bg - 48 { key[p] = 255 }
        }
        // drop specks: a kept pixel needs at least 5 kept neighbours of 8; then soften the edge with a 3x3 mean
        var clean = key
        for y in 1..<(h - 1) { for x in 1..<(w - 1) where key[y * w + x] == 255 {
            var n = 0
            for dy in -1...1 { for dx in -1...1 where !(dx == 0 && dy == 0) { if key[(y + dy) * w + x + dx] == 255 { n += 1 } } }
            if n < 5 { clean[y * w + x] = 0 }
        } }
        for y in 1..<(h - 1) { for x in 1..<(w - 1) {
            var sum = 0
            for dy in -1...1 { for dx in -1...1 { sum += Int(clean[(y + dy) * w + x + dx]) } }
            let soft = UInt8(sum / 9)
            if soft > alpha[y * w + x] { alpha[y * w + x] = soft }
        } }
    }
    // write straight RGB with the alpha, premultiplied for CoreGraphics
    var out = [UInt8](repeating: 0, count: w * h * 4)
    var minX = w, minY = h, maxX = -1, maxY = -1
    for y in 0..<h { for x in 0..<w {
        let p = y * w + x
        let a = Int(alpha[p])
        out[p * 4] = UInt8(Int(rgba[p * 4]) * a / 255)
        out[p * 4 + 1] = UInt8(Int(rgba[p * 4 + 1]) * a / 255)
        out[p * 4 + 2] = UInt8(Int(rgba[p * 4 + 2]) * a / 255)
        out[p * 4 + 3] = UInt8(a)
        if a > 127 {
            if x < minX { minX = x }
            if x > maxX { maxX = x }
            if y < minY { minY = y }
            if y > maxY { maxY = y }
        }
    } }
    let provider = CGDataProvider(data: Data(out) as CFData)!
    let cg = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: srgb,
                     bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: provider,
                     decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
    let dest = CGImageDestinationCreateWithURL(outURL as CFURL, "public.png" as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, cg, nil)
    guard CGImageDestinationFinalize(dest) else {
        FileHandle.standardError.write("cannot write \(args[2])\n".data(using: .utf8)!)
        exit(1)
    }
    print("{\"width\": \(w), \"height\": \(h), \"x\": \(minX), \"y\": \(minY), \"w\": \(maxX - minX + 1), \"h\": \(maxY - minY + 1), \"instances\": \(obs.allInstances.count)}")
} catch {
    FileHandle.standardError.write("cut failed: \(error)\n".data(using: .utf8)!)
    exit(1)
}
