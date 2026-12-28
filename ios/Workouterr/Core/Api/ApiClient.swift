import Foundation

/// An operation of the API that the app calls. `ContractTests` checks each one against the contract.
nonisolated struct ApiEndpoint {
    var method: String
    var path: String

    static let login = ApiEndpoint(method: "POST", path: "/api/auth/login")
    static let logout = ApiEndpoint(method: "POST", path: "/api/auth/logout")
    static let currentUser = ApiEndpoint(method: "GET", path: "/api/auth/me")
    static let settings = ApiEndpoint(method: "GET", path: "/api/settings")
}

nonisolated enum ApiHeader {
    static let version = "X-Client-Version"
    static let platform = "X-Client-Platform"
}

/// Talks to the API: one method per operation, each failing with an `ApiError`. The login is the cookie the API sets,
/// which the system stores and sends back by itself.
final class ApiClient {
    static let encoder = JSONEncoder()
    static let decoder = JSONDecoder()

    /// The version the API compares with `Clients:MinimumIosVersion`.
    static let buildVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""

    static var configuration: URLSessionConfiguration {
        let configuration = URLSessionConfiguration.default
        // No cache on the disk: answers can hold health data.
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 20
        return configuration
    }

    /// A request found that the login has ended. A 401 while logging in, or while asking who is logged in, isn't one.
    var onLoginEnded: () -> Void = {}
    /// The API no longer accepts this build.
    var onUpgradeRequired: () -> Void = {}

    private let baseUrl: URL
    private let version: String
    private let urlSession: URLSession

    init(
        baseUrl: URL = Website.url, version: String = ApiClient.buildVersion,
        configuration: URLSessionConfiguration = ApiClient.configuration
    ) {
        self.baseUrl = baseUrl
        self.version = version
        urlSession = URLSession(configuration: configuration)
    }

    func login(_ credentials: LoginRequest) async throws(ApiError) -> CurrentUser {
        guard let body = try? Self.encoder.encode(credentials) else { throw .server }
        return try read(await send(.login, body: body, handlesUnauthorized: true))
    }

    func logout() async throws(ApiError) {
        _ = try await send(.logout, handlesUnauthorized: true)
    }

    func currentUser() async throws(ApiError) -> CurrentUser {
        try read(await send(.currentUser, handlesUnauthorized: true))
    }

    func settings() async throws(ApiError) -> AccountSettings {
        try read(await send(.settings))
    }

    /// - Parameter handlesUnauthorized: the caller deals with a 401 itself, so it doesn't count as the login's end.
    private func send(
        _ endpoint: ApiEndpoint, body: Data? = nil, handlesUnauthorized: Bool = false
    ) async throws(ApiError) -> Data {
        var request = URLRequest(url: baseUrl.appending(path: endpoint.path))
        request.httpMethod = endpoint.method
        request.httpBody = body
        request.setValue(version, forHTTPHeaderField: ApiHeader.version)
        request.setValue("ios", forHTTPHeaderField: ApiHeader.platform)
        if endpoint.method != "GET" {
            // The API's CSRF guard takes only JSON from its own origin. A browser sends the Origin by itself; an app
            // has to set it.
            request.setValue(origin, forHTTPHeaderField: "Origin")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await urlSession.data(for: request)
        } catch {
            throw .unreachable
        }

        switch (response as? HTTPURLResponse)?.statusCode {
        case .some(200..<300):
            return data
        case 401:
            if !handlesUnauthorized { onLoginEnded() }
            throw .unauthorized
        case 426:
            onUpgradeRequired()
            throw .upgradeRequired
        case 429:
            throw .tooManyAttempts
        default:
            throw .server
        }
    }

    private func read<Answer: Decodable>(_ data: Data) throws(ApiError) -> Answer {
        do {
            return try Self.decoder.decode(Answer.self, from: data)
        } catch {
            throw .server
        }
    }

    /// The scheme, host and port, without a path.
    private var origin: String {
        var components = URLComponents()
        components.scheme = baseUrl.scheme
        components.host = baseUrl.host()
        components.port = baseUrl.port
        return components.string ?? ""
    }
}
