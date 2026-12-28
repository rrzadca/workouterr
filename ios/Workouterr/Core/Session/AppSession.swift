import Foundation

/// The page that covers the whole screen.
enum AppPage: Equatable {
    case starting, unreachable, login, newerVersion
    case consent(CurrentUser)
    case home(CurrentUser)
}

/// Who is logged in, and so which page is on screen. The login itself is a cookie out of the app's reach: the app learns
/// about it by asking the API, and about its end from a 401.
@Observable
final class AppSession {
    private enum LoginState {
        case starting, unreachable, loggedOut
        case loggedIn(CurrentUser)
    }

    let preferences: Preferences

    private var loginState = LoginState.starting
    private var isOutdated = false
    private let api: ApiClient

    init(api: ApiClient = ApiClient(), preferences: Preferences = Preferences()) {
        self.api = api
        self.preferences = preferences
        api.onLoginEnded = { [weak self] in self?.loginState = .loggedOut }
        api.onUpgradeRequired = { [weak self] in self?.isOutdated = true }
    }

    var page: AppPage {
        // Nothing gets past this page: a new build starts afresh.
        if isOutdated { return .newerVersion }
        return switch loginState {
        case .starting: .starting
        case .unreachable: .unreachable
        case .loggedOut: .login
        case .loggedIn(let user): Self.isConsentDue(user) ? .consent(user) : .home(user)
        }
    }

    /// Asks the API who is logged in. Only a 401 means nobody: without an answer the login is kept, and the unreachable
    /// page's "Try again" starts again.
    func start() async {
        loginState = .starting
        do throws(ApiError) {
            loginState = .loggedIn(try await api.currentUser())
        } catch {
            loginState = error == .unauthorized ? .loggedOut : .unreachable
            return
        }
        await loadSettings()
    }

    func login(_ credentials: LoginRequest) async throws(ApiError) {
        let user = try await api.login(credentials)
        // Before the page changes, so it opens in the account's language and theme.
        do throws(ApiError) {
            preferences.use(try await api.settings())
        } catch {
            // The API doesn't know the login it has just made, such as when its cookie wasn't stored. The user stays on
            // the login page, and it isn't their password that is wrong. After any other failure the login goes on.
            if error == .unauthorized { throw .server }
        }
        loginState = .loggedIn(user)
    }

    /// A failure leaves the user logged in, as the login still works on the server.
    func logout() async throws(ApiError) {
        try await api.logout()
        loginState = .loggedOut
    }

    /// The consent page's "Check again", after the user has accepted the terms on the website.
    func checkConsent() async throws(ApiError) {
        do throws(ApiError) {
            loginState = .loggedIn(try await api.currentUser())
        } catch {
            if error == .unauthorized { loginState = .loggedOut }
            throw error
        }
    }

    /// Takes over a language or theme changed on the web while the app was away.
    func comeToFront() async {
        await loadSettings()
    }

    // A failure is left out on purpose: the app goes on with the settings it has.
    private func loadSettings() async {
        guard case .loggedIn(let user) = loginState, let settings = try? await api.settings() else { return }
        // Another account may have logged in while the answer was on its way.
        guard case .loggedIn(let currentUser) = loginState, currentUser.id == user.id else { return }
        preferences.use(settings)
    }

    private static func isConsentDue(_ user: CurrentUser) -> Bool {
        if user.isDemo == true { return false }
        guard let accepted = user.acceptedTermsVersion else { return true }
        return accepted < Terms.currentVersion
    }
}
