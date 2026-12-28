import Foundation
import Testing

@testable import Workouterr

struct AppSessionTests {
    let app = TestApp()
    var session: AppSession { app.session }

    @Test("AC-4: with a stored login the app opens the first page")
    func startLoggedIn() async {
        #expect(session.page == .starting)
        await session.start()
        #expect(session.page.isHome)
        #expect(app.server.requests.first?.path == "/api/auth/me")
    }

    @Test("AC-4: without a login the app opens the login page")
    func startLoggedOut() async {
        app.server.answer(.currentUser, .json(401, "{}"))
        await session.start()
        #expect(session.page == .login)
    }

    @Test(
        "AC-4: without an answer the app offers to try again, and the login is kept",
        arguments: [StubServer.Answer.noConnection, .json(502, ""), .json(500, "{}")])
    func startUnreachable(answer: StubServer.Answer) async {
        app.server.answer(.currentUser, answer)
        await session.start()
        #expect(session.page == .unreachable)
        #expect(app.server.requests(to: .logout).isEmpty)

        app.server.answer(.currentUser, .json(200, TestApp.userJson))
        await session.start()
        #expect(session.page.isHome)
    }

    @Test("AC-5: a 401 to any later request shows the login page")
    func loginEnded() async {
        await session.start()
        app.server.answer(.settings, .json(401, "{}"))
        await session.comeToFront()
        #expect(session.page == .login)
    }

    @Test("AC-5: a 401 to the settings right after a login keeps the login page")
    func loginNotKept() async {
        app.server.answer(.currentUser, .json(401, "{}"))
        await session.start()
        app.server.answer(.settings, .json(401, "{}"))
        let error = await #expect(throws: ApiError.self) { try await session.login(TestApp.credentials) }
        #expect(error == .server)
        #expect(session.page == .login)
    }

    @Test("AC-6: Log out shows the login page once the API has answered")
    func logout() async throws {
        await session.start()
        try await session.logout()
        #expect(app.server.requests(to: .logout).count == 1)
        #expect(session.page == .login)
    }

    @Test(
        "AC-6: a Log out that fails says so and leaves the user logged in",
        arguments: [
            (StubServer.Answer.noConnection, LocalizedStringResource.errorUnreachable),
            (.json(500, "{}"), .errorServerError),
        ])
    func logoutFails(answer: StubServer.Answer, message: LocalizedStringResource) async {
        await session.start()
        app.server.answer(.logout, answer)
        let error = await #expect(throws: ApiError.self) { try await session.logout() }
        #expect(error?.message?.key == message.key)
        #expect(session.page.isHome)
    }

    @Test(
        "AC-7: an account without the current terms stays on the consent page",
        arguments: [nil, "2025-01-01"] as [String?])
    func consentDue(terms: String?) async throws {
        app.server.answer(.currentUser, .json(200, TestApp.user(terms: terms)))
        await session.start()
        #expect(session.page.isConsent)

        try await session.checkConsent()
        #expect(session.page.isConsent)

        app.server.answer(.currentUser, .json(200, TestApp.user(terms: Terms.currentVersion)))
        try await session.checkConsent()
        #expect(session.page.isHome)
    }

    @Test("AC-7: the consent page shows right after a login too")
    func consentAfterLogin() async throws {
        app.server.answer(.login, .json(200, TestApp.user(terms: nil)))
        try await session.login(TestApp.credentials)
        #expect(session.page.isConsent)
    }

    @Test("AC-7: a demo isn't asked, nor an account with newer terms than the build's")
    func consentNotDue() async {
        app.server.answer(.currentUser, .json(200, TestApp.user(terms: nil, isDemo: true)))
        await session.start()
        #expect(session.page.isHome)

        app.server.answer(.currentUser, .json(200, TestApp.user(terms: "2999-01-01")))
        await session.start()
        #expect(session.page.isHome)
    }

    @Test("AC-5: a login that ended while on the consent page shows the login page")
    func consentLoginEnded() async {
        app.server.answer(.currentUser, .json(200, TestApp.user(terms: nil)))
        await session.start()
        app.server.answer(.currentUser, .json(401, "{}"))
        try? await session.checkConsent()
        #expect(session.page == .login)
    }

    @Test(
        "AC-8: a 426 to any request shows the newer version page, for good",
        arguments: [ApiEndpoint.currentUser.path, ApiEndpoint.settings.path, ApiEndpoint.login.path])
    func upgradeRequired(path: String) async {
        app.server.answer(ApiEndpoint(method: "", path: path), .json(426, "{}"))
        await session.start()
        try? await session.login(TestApp.credentials)
        #expect(session.page == .newerVersion)

        app.server.answer(ApiEndpoint(method: "", path: path), .json(200, TestApp.userJson))
        await session.start()
        #expect(session.page == .newerVersion)
    }
}
