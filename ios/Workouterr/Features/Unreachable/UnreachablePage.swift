import SwiftUI

struct UnreachablePage: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        MessagePage(title: .unreachableTitle, message: .unreachableDescription) {
            Button {
                Task { await session.start() }
            } label: {
                Text(.unreachableTryAgain)
            }
            .buttonStyle(PrimaryButtonStyle())
        }
    }
}
