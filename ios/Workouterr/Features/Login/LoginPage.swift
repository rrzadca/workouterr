import SwiftUI

struct LoginPage: View {
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    var body: some View {
        GeometryReader { screen in
            if horizontalSizeClass == .regular {
                HStack(spacing: 0) {
                    BrandPanel(showsTagline: true)
                        .frame(width: screen.size.width * 0.44)
                    CenteredPage { LoginFields() }
                }
            } else {
                ScrollView {
                    VStack(spacing: 0) {
                        BrandPanel(showsTagline: false)
                            .frame(height: 200)
                        LoginFields()
                            .frame(maxWidth: 380)
                            .padding(24)
                    }
                    .frame(maxWidth: .infinity)
                }
                .scrollBounceBehavior(.basedOnSize)
                .background(alignment: .top) {
                    // The brand's navy goes on under the status bar.
                    Color.brandNavy.frame(height: 100).ignoresSafeArea()
                }
                .background(.surfaceApp)
            }
        }
        .background(.surfaceApp)
    }
}

/// Navy in both themes, as on the web.
private struct BrandPanel: View {
    var showsTagline: Bool

    var body: some View {
        VStack(spacing: 20) {
            Image(.logoFull)
                .resizable()
                .scaledToFit()
                .frame(maxWidth: 260)
                .accessibilityLabel(Text(.appLogo))
            if showsTagline {
                Text(.authLayoutTagline)
                    .foregroundStyle(.white.opacity(0.7))
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 280)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background { Color.brandNavy.ignoresSafeArea() }
    }
}

private struct LoginFields: View {
    private enum Field {
        case email, password
    }

    @Environment(AppSession.self) private var session
    @State private var form = LoginForm()
    @FocusState private var focusedField: Field?

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 6) {
                Text(.loginTitle)
                    .font(.title.weight(.semibold))
                    .foregroundStyle(.textStrong)
                    .accessibilityAddTraits(.isHeader)
                Text(.loginSubtitle)
                    .foregroundStyle(.textMuted)
            }

            LabeledField(label: .loginEmail, problem: form.emailProblem, isFocused: focusedField == .email) {
                TextField(text: $form.email) { Text(.loginEmail) }
                    .textContentType(.username)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.next)
                    .focused($focusedField, equals: .email)
                    .onSubmit { focusedField = .password }
            }

            LabeledField(label: .loginPassword, problem: form.passwordProblem, isFocused: focusedField == .password) {
                SecureField(text: $form.password) { Text(.loginPassword) }
                    .textContentType(.password)
                    .submitLabel(.go)
                    .focused($focusedField, equals: .password)
                    .onSubmit(submit)
            }

            if let message = form.failureMessage {
                FailureMessage(message: message)
            }

            Button(action: submit) { Text(.loginSubmit) }
                .buttonStyle(PrimaryButtonStyle(isBusy: form.isSending))
                .disabled(form.isSending)

            Link(destination: Website.forgotPassword) { Text(.loginForgotPassword) }
                .buttonStyle(QuietButtonStyle())
                .frame(maxWidth: .infinity)
        }
    }

    private func submit() {
        Task {
            await form.submit(to: session)
            if form.emailProblem != nil {
                focusedField = .email
            } else if form.passwordProblem != nil {
                focusedField = .password
            }
        }
    }
}

/// A field with its label above and what is wrong with it below.
private struct LabeledField<Input: View>: View {
    var label: LocalizedStringResource
    var problem: LocalizedStringResource?
    var isFocused: Bool
    @ViewBuilder var input: Input

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(.textDefault)
                // The input has the same name for VoiceOver.
                .accessibilityHidden(true)
            input
                .foregroundStyle(.textStrong)
                .padding(.horizontal, 14)
                .frame(minHeight: 50)
                .background(.surfaceCard, in: .rect(cornerRadius: 10))
                .overlay {
                    RoundedRectangle(cornerRadius: 10)
                        .strokeBorder(borderColor, lineWidth: isFocused ? 2 : 1)
                }
                .accessibilityLabel(Text(label))
                .accessibilityHint(problem.map { Text($0) } ?? Text(verbatim: ""))
            if let problem {
                Text(problem)
                    .font(.footnote)
                    .foregroundStyle(.statusDanger)
            }
        }
    }

    private var borderColor: Color {
        if problem != nil { return .statusDanger }
        return isFocused ? .accent : .borderField
    }
}
