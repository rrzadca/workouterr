import Foundation
import Testing

@testable import Workouterr

struct ApiClientTests {
    let server = StubServer()

    @Test("AC-1: a login carries the Origin, JSON, the version and the platform")
    func loginRequest() async throws {
        server.answer(.login, .json(200, TestApp.userJson))

        let user = try await server.client().login(TestApp.credentials)

        let request = try #require(server.requests.first)
        #expect(request.method == "POST")
        #expect(request.path == "/api/auth/login")
        #expect(request.headers["Origin"] == "https://workouterr.test")
        #expect(request.headers["Content-Type"] == "application/json")
        #expect(request.headers["X-Client-Version"] == "1.2.3")
        #expect(request.headers["X-Client-Platform"] == "ios")
        let body = try JSONDecoder().decode([String: String].self, from: request.body)
        #expect(body == ["email": "anna@example.com", "password": "correct horse battery"])
        #expect(user.email == "anna@example.com")
    }

    @Test("The Origin keeps a port, as the API compares it with the Host")
    func originWithPort() async throws {
        server.answer(.logout, .json(204, ""))
        try await server.client(baseUrl: "https://localhost:8443").logout()
        #expect(server.requests.first?.headers["Origin"] == "https://localhost:8443")
    }

    @Test(
        "Every failure becomes one error",
        arguments: [
            (StubServer.Answer.noConnection, ApiError.unreachable), (.json(401, "{}"), .unauthorized),
            (.json(429, "{}"), .tooManyAttempts), (.json(426, "{}"), .upgradeRequired), (.json(500, "{}"), .server),
            (.json(502, ""), .server), (.json(403, "{}"), .server), (.json(200, "not json"), .server),
            (.json(200, "{}"), .server),
        ])
    func failures(answer: StubServer.Answer, error: ApiError) async {
        server.answer(.currentUser, answer)
        await #expect(throws: error) { try await server.client().currentUser() }
    }

    @Test("The build's version has three parts: .NET counts 1.0 as older than 1.0.0")
    func versionParts() {
        #expect(ApiClient.buildVersion.split(separator: ".").count == 3)
    }

    @Test("No answer is kept on the disk, as it can hold health data")
    func noDiskCache() {
        #expect(ApiClient.configuration.urlCache == nil)
    }
}
