import SwiftUI

/// Log out, with a message when it fails: the user then stays logged in.
struct LogoutButton: View {
    @Environment(AppSession.self) private var session
    @State private var failureMessage: LocalizedStringResource?
    @State private var isSending = false

    var body: some View {
        VStack(spacing: 12) {
            if let failureMessage {
                FailureMessage(message: failureMessage)
            }
            Button(action: logout) { Text(.logoutButton) }
                .buttonStyle(QuietButtonStyle())
                .disabled(isSending)
        }
    }

    private func logout() {
        isSending = true
        failureMessage = nil
        Task {
            defer { isSending = false }
            do throws(ApiError) {
                try await session.logout()
            } catch {
                failureMessage = error.message
            }
        }
    }
}
