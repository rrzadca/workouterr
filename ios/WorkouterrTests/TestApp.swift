import Foundation

@testable import Workouterr

/// The app without its pages: a session on a stub server, with preferences of its own.
struct TestApp {
    static let userJson =
        #"{"id":"7d9e3a52-6f0b-4c1e-9a55-0c2f4b8f1d11","email":"anna@example.com","acceptedTermsVersion":"\#(Terms.currentVersion)"}"#
    static let credentials = LoginRequest(email: "anna@example.com", password: "correct horse battery")

    let server = StubServer()
    let defaults: UserDefaults
    let session: AppSession

    init(deviceLanguages: [String] = ["en-GB"]) {
        defaults = UserDefaults(suiteName: "tests.\(UUID().uuidString)")!
        session = AppSession(
            api: server.client(), preferences: Preferences(defaults: defaults, deviceLanguages: deviceLanguages))
        server.answer(.login, .json(200, Self.userJson))
        server.answer(.currentUser, .json(200, Self.userJson))
        server.answer(.logout, .json(204, ""))
        answerSettings(language: "en", theme: nil)
    }

    func answerSettings(language: String, theme: String?) {
        let themeJson = theme.map { "\"\($0)\"" } ?? "null"
        server.answer(
            .settings,
            .json(200, #"{"language":"\#(language)","theme":\#(themeJson),"displayName":null,"restTimerSound":true}"#))
    }

    static func user(terms: String?, isDemo: Bool? = nil) -> String {
        let termsJson = terms.map { "\"\($0)\"" } ?? "null"
        let demoJson = isDemo.map(String.init) ?? "null"
        return
            #"{"id":"7d9e3a52-6f0b-4c1e-9a55-0c2f4b8f1d11","email":"anna@example.com","isDemo":\#(demoJson),"acceptedTermsVersion":\#(termsJson)}"#
    }
}

extension AppPage {
    var isHome: Bool { if case .home = self { true } else { false } }
    var isConsent: Bool { if case .consent = self { true } else { false } }
}
