import SwiftUI

/// The first page after login. Tasks 114 and 115 fill it.
struct HomePage: View {
    var user: CurrentUser

    var body: some View {
        CenteredPage {
            VStack(spacing: 24) {
                Image(.logoFull)
                    .resizable()
                    .scaledToFit()
                    .frame(maxWidth: 160)
                    .accessibilityLabel(Text(.appLogo))
                VStack(spacing: 4) {
                    Text(.homeLoggedInAs)
                        .foregroundStyle(.textMuted)
                    Text(verbatim: user.email)
                        .font(.headline)
                        .foregroundStyle(.textStrong)
                }
                .multilineTextAlignment(.center)
                .accessibilityElement(children: .combine)
                LogoutButton()
            }
        }
    }
}
