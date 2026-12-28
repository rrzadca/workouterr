import SwiftUI

@main
struct WorkouterrApp: App {
    // The unit tests run inside the app: it then stays empty and asks the API nothing.
    private static let isTesting = ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil

    var body: some Scene {
        WindowGroup {
            if !Self.isTesting {
                RootPage()
            }
        }
    }
}

/// Shows the page the session is on, in the account's language and theme.
private struct RootPage: View {
    @State private var session = AppSession()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        page
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(.surfaceApp)
            .tint(.accent)
            .environment(session)
            .environment(\.locale, session.preferences.locale)
            .preferredColorScheme(session.preferences.colorScheme)
            .task { await session.start() }
            .onChange(of: scenePhase) {
                if scenePhase == .active {
                    Task { await session.comeToFront() }
                }
            }
    }

    @ViewBuilder private var page: some View {
        switch session.page {
        case .starting: ProgressView().accessibilityLabel(Text(.appStarting))
        case .unreachable: UnreachablePage()
        case .login: LoginPage()
        case .newerVersion: NewerVersionPage()
        case .consent: ConsentPage()
        case .home(let user): HomePage(user: user)
        }
    }
}
