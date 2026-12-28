import SwiftUI

/// The app's main button: the whole width, at least 44 points high, with a spinner while its action runs.
struct PrimaryButtonStyle: ButtonStyle {
    var isBusy = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .multilineTextAlignment(.center)
            .font(.headline)
            .foregroundStyle(.textOnAccent)
            .opacity(isBusy ? 0 : 1)
            .overlay { if isBusy { ProgressView().tint(.textOnAccent) } }
            .padding(.vertical, 14)
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(.accent.opacity(configuration.isPressed ? 0.8 : 1), in: .rect(cornerRadius: 10))
            .contentShape(.rect)
    }
}

/// A button without a background, still 44 points high to tap.
struct QuietButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .multilineTextAlignment(.center)
            .font(.body.weight(.medium))
            .foregroundStyle(.accent)
            .opacity(configuration.isPressed ? 0.6 : 1)
            .frame(minWidth: 44, minHeight: 44)
            .contentShape(.rect)
    }
}

/// What went wrong with a request. VoiceOver reads it out when it appears.
struct FailureMessage: View {
    var message: LocalizedStringResource
    @Environment(\.locale) private var locale

    var body: some View {
        Label {
            Text(message)
        } icon: {
            Image(systemName: "exclamationmark.circle")
        }
        .font(.callout)
        .foregroundStyle(.statusDanger)
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.statusDangerSoft, in: .rect(cornerRadius: 8))
        .onAppear {
            AccessibilityNotification.Announcement(message.text(in: locale)).post()
        }
    }
}

extension LocalizedStringResource {
    /// The text itself, for what isn't a view. A `Text` follows the page's language by itself.
    func text(in locale: Locale) -> String {
        var resource = self
        resource.locale = locale
        return String(localized: resource)
    }
}
