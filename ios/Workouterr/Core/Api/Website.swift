import Foundation

/// The website, which serves the API too.
nonisolated enum Website {
    // Debug builds use the local stack (`deploy/compose.yaml`): the login cookie is `Secure`, so it needs HTTPS.
    #if DEBUG
        static let url = URL(string: "https://localhost")!
    #else
        static let url = URL(string: "https://workouterr.app")!
    #endif

    static let forgotPassword = url.appending(path: "forgot-password")
}
