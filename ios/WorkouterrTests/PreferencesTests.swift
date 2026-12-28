import Foundation
import SwiftUI
import Testing

@testable import Workouterr

struct PreferencesTests {
    @Test("AC-16: the account's language and theme win over the device's, and stay")
    func accountWins() async throws {
        let app = TestApp(deviceLanguages: ["en-GB"])
        app.answerSettings(language: "pl", theme: "dark")
        try await app.session.login(TestApp.credentials)
        expectPolishAndDark(app.session.preferences)

        try await app.session.logout()
        #expect(app.session.page == .login)
        expectPolishAndDark(app.session.preferences)

        // The next start, before any request.
        expectPolishAndDark(Preferences(defaults: app.defaults, deviceLanguages: ["en-GB"]))
    }

    @Test("AC-17: an account without a theme follows the device's, also after an account that had one")
    func noTheme() async throws {
        let app = TestApp()
        app.answerSettings(language: "en", theme: "dark")
        try await app.session.login(TestApp.credentials)
        #expect(app.session.preferences.colorScheme == .dark)
        try await app.session.logout()

        app.answerSettings(language: "en", theme: nil)
        try await app.session.login(TestApp.credentials)
        #expect(app.session.preferences.colorScheme == nil)
        #expect(Preferences(defaults: app.defaults, deviceLanguages: []).colorScheme == nil)
    }

    @Test("AC-18: a change made on the web arrives when the app comes back to the front")
    func changedOnTheWeb() async {
        let app = TestApp()
        await app.session.start()
        #expect(app.session.preferences.language == .english)
        app.answerSettings(language: "pl", theme: "dark")
        await app.session.comeToFront()
        expectPolishAndDark(app.session.preferences)
    }

    @Test(
        "AC-18: settings that can't be loaded change nothing",
        arguments: [StubServer.Answer.noConnection, .json(500, "{}"), .json(200, "{}")])
    func settingsFail(answer: StubServer.Answer) async throws {
        let app = TestApp()
        app.answerSettings(language: "pl", theme: "dark")
        await app.session.start()
        app.server.answer(.settings, answer)
        await app.session.comeToFront()
        expectPolishAndDark(app.session.preferences)
        #expect(app.session.page.isHome)

        try await app.session.logout()
        try await app.session.login(TestApp.credentials)
        expectPolishAndDark(app.session.preferences)
        #expect(app.session.page.isHome)
    }

    @Test("Nobody's settings are asked for without a login")
    func loggedOut() async {
        let app = TestApp()
        app.server.answer(.currentUser, .json(401, "{}"))
        await app.session.start()
        await app.session.comeToFront()
        #expect(app.server.requests(to: .settings).isEmpty)
    }

    @Test(
        "AC-19: a new device starts in Polish when it is in Polish, else in English",
        arguments: [
            (["pl-PL", "en-GB"], Language.polish), (["pl"], .polish), (["en-US"], .english),
            (["de-DE", "pl-PL"], .english),
            ([], .english),
        ])
    func newDevice(deviceLanguages: [String], language: Language) {
        let app = TestApp(deviceLanguages: deviceLanguages)
        #expect(app.session.preferences.language == language)
        #expect(app.session.preferences.colorScheme == nil)
    }

    @Test("Numbers follow the app's language")
    func numbers() {
        let polish = TestApp(deviceLanguages: ["pl-PL"]).session.preferences
        #expect(Decimal(string: "82.5")!.formatted(.number.locale(polish.locale)) == "82,5")
    }

    private func expectPolishAndDark(_ preferences: Preferences, sourceLocation: SourceLocation = #_sourceLocation) {
        #expect(preferences.language == .polish, sourceLocation: sourceLocation)
        #expect(preferences.locale.language.languageCode == .polish, sourceLocation: sourceLocation)
        #expect(preferences.colorScheme == .dark, sourceLocation: sourceLocation)
    }
}
