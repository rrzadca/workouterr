import SwiftUI

/// For an account that hasn't accepted the current terms: it does so on the website, where the texts and checkboxes are.
struct ConsentPage: View {
    @Environment(AppSession.self) private var session
    @State private var message: LocalizedStringResource?
    @State private var isChecking = false

    var body: some View {
        MessagePage(title: .consentTitle, message: .consentMessage) {
            if let message {
                FailureMessage(message: message)
            }
            Link(destination: Website.url) { Text(.consentOpenWebsite) }
                .buttonStyle(PrimaryButtonStyle())
            Button(action: check) { Text(.consentCheckAgain) }
                .buttonStyle(QuietButtonStyle())
                .disabled(isChecking)
            LogoutButton()
        }
    }

    private func check() {
        isChecking = true
        message = nil
        Task {
            defer { isChecking = false }
            do throws(ApiError) {
                try await session.checkConsent()
                // Once accepted, another page has replaced this one.
                message = .consentStillDue
            } catch {
                message = error.message
            }
        }
    }
}
