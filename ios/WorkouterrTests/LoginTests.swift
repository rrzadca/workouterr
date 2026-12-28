import Foundation
import Testing

@testable import Workouterr

struct LoginTests {
    let app = TestApp()
    let form = LoginForm()

    @Test("AC-1: after a login the first page has the email")
    func login() async {
        fill()
        await form.submit(to: app.session)
        guard case .home(let user) = app.session.page else {
            Issue.record("The page is \(app.session.page)")
            return
        }
        #expect(user.email == "anna@example.com")
        #expect(!form.isSending)
    }

    @Test(
        "AC-2: each failure has its own message, and the email stays",
        arguments: [
            (StubServer.Answer.json(401, "{}"), LocalizedStringResource.loginInvalidCredentials),
            (.json(429, "{}"), .loginTooManyAttempts), (.noConnection, .errorUnreachable),
            (.json(503, "{}"), .errorServerError),
        ])
    func failures(answer: StubServer.Answer, message: LocalizedStringResource) async {
        app.server.answer(.currentUser, .json(401, "{}"))
        await app.session.start()
        app.server.answer(.login, answer)
        fill()
        await form.submit(to: app.session)
        #expect(form.failureMessage?.key == message.key)
        #expect(form.email == "anna@example.com")
        #expect(app.session.page == .login)
        #expect(!form.isSending)
    }

    @Test("A failure's message goes once a field changes")
    func failureCleared() async {
        app.server.answer(.login, .json(401, "{}"))
        fill()
        await form.submit(to: app.session)
        #expect(form.failureMessage != nil)
        form.password += "!"
        #expect(form.failureMessage == nil)
    }

    @Test("AC-3: nothing is sent without an email and a password, and each field says so")
    func emptyFields() async {
        #expect(form.emailProblem == nil)
        #expect(form.passwordProblem == nil)
        form.email = "  "
        await form.submit(to: app.session)
        #expect(form.emailProblem?.key == LocalizedStringResource.loginEmailRequired.key)
        #expect(form.passwordProblem?.key == LocalizedStringResource.loginPasswordRequired.key)
        #expect(app.server.requests.isEmpty)

        fill()
        #expect(form.emailProblem == nil)
        #expect(form.passwordProblem == nil)
    }

    @Test("An email over the contract's limit isn't sent")
    func longEmail() async {
        fill()
        form.email = String(repeating: "a", count: LoginRequest.emailMaxLength + 1)
        await form.submit(to: app.session)
        #expect(form.emailProblem?.key == LocalizedStringResource.loginEmailTooLong.key)
        #expect(app.server.requests.isEmpty)
    }

    @Test("Spaces around the email, which the keyboard adds, aren't sent; the password goes as typed")
    func spaces() async throws {
        form.email = " anna@example.com "
        form.password = " secret "
        await form.submit(to: app.session)
        let request = try #require(app.server.requests(to: .login).first)
        let body = try JSONDecoder().decode([String: String].self, from: request.body)
        #expect(body == ["email": "anna@example.com", "password": " secret "])
    }

    private func fill() {
        form.email = TestApp.credentials.email
        form.password = TestApp.credentials.password
    }
}
