import SwiftUI

/// Workouterr's logo with its name, as wide as the page allows up to `maxWidth`.
struct AppLogo: View {
    var maxWidth: CGFloat = 160

    var body: some View {
        Image(.logoFull)
            .resizable()
            .scaledToFit()
            .frame(maxWidth: maxWidth)
            .accessibilityLabel(Text(.appLogo))
    }
}
