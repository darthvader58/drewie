// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Drewie",
    platforms: [.macOS(.v14)],
    targets: [
        // Pure logic with no windows or permissions, so it can be tested anywhere.
        .target(name: "DrewieCore"),
        .executableTarget(name: "Drewie", dependencies: ["DrewieCore"]),
        .testTarget(name: "DrewieCoreTests", dependencies: ["DrewieCore"]),
    ],
    swiftLanguageModes: [.v5]
)
