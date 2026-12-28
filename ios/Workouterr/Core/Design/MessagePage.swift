import SwiftUI

/// A page that says one thing, with its buttons under it. Scrolls when large text doesn't fit.
struct MessagePage<Actions: View>: View {
    var title: LocalizedStringResource
    var message: LocalizedStringResource
    @ViewBuilder var actions: Actions

    var body: some View {
        CenteredPage {
            VStack(spacing: 24) {
                Image(.logoFull)
                    .resizable()
                    .scaledToFit()
                    .frame(maxWidth: 160)
                    .accessibilityLabel(Text(.appLogo))
                VStack(spacing: 8) {
                    Text(title)
                        .font(.title2.bold())
                        .foregroundStyle(.textStrong)
                        .accessibilityAddTraits(.isHeader)
                    Text(message)
                        .foregroundStyle(.textDefault)
                }
                .multilineTextAlignment(.center)
                // Whole, however long: the page scrolls instead of cutting the text.
                .fixedSize(horizontal: false, vertical: true)
                VStack(spacing: 12) { actions }
            }
        }
    }
}

/// One column in the middle of the screen, which scrolls when it is higher than the screen.
struct CenteredPage<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        GeometryReader { screen in
            ScrollView {
                content
                    .frame(maxWidth: 380)
                    .padding(24)
                    .frame(maxWidth: .infinity, minHeight: screen.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(.surfaceApp)
    }
}
