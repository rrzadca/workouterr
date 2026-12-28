import Foundation

/// The login page's fields and messages.
@Observable
final class LoginForm {
    var email = "" { didSet { failure = nil } }
    var password = "" { didSet { failure = nil } }
    private(set) var isSending = false

    private var failure: ApiError?
    // The fields say what is missing only once the user has tried to log in.
    private var wasSubmitted = false

    var emailProblem: LocalizedStringResource? {
        wasSubmitted ? emailError : nil
    }

    var passwordProblem: LocalizedStringResource? {
        wasSubmitted ? passwordError : nil
    }

    var failureMessage: LocalizedStringResource? {
        switch failure {
        case .unauthorized: .loginInvalidCredentials
        case .tooManyAttempts: .loginTooManyAttempts
        case let other: other?.message
        }
    }

    func submit(to session: AppSession) async {
        guard !isSending else { return }
        wasSubmitted = true
        failure = nil
        guard emailError == nil, passwordError == nil else { return }

        isSending = true
        defer { isSending = false }
        do throws(ApiError) {
            try await session.login(LoginRequest(email: trimmedEmail, password: password))
        } catch {
            failure = error
        }
    }

    // The keyboard's suggestions add a space after an email.
    private var trimmedEmail: String {
        email.trimmingCharacters(in: .whitespaces)
    }

    private var emailError: LocalizedStringResource? {
        if trimmedEmail.isEmpty { return .loginEmailRequired }
        // The API counts UTF-16 units, as C# does.
        return trimmedEmail.utf16.count > LoginRequest.emailMaxLength ? .loginEmailTooLong : nil
    }

    private var passwordError: LocalizedStringResource? {
        password.isEmpty ? .loginPasswordRequired : nil
    }
}
