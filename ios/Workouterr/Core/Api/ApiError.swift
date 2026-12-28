import Foundation

/// Everything that can go wrong with a request, as the app tells the cases apart.
nonisolated enum ApiError: Error, Equatable {
    /// No answer at all: no connection, or nothing at the server's address.
    case unreachable
    /// 401: a wrong email or password, or a login that has ended.
    case unauthorized
    /// 429: too many failed attempts.
    case tooManyAttempts
    /// 426: the API no longer accepts this build.
    case upgradeRequired
    /// Anything else: a server error, or an answer that the contract doesn't allow.
    case server
}

extension ApiError {
    /// What a page says about a failed request. A 401 and a 426 have no message: another page takes over.
    var message: LocalizedStringResource? {
        switch self {
        case .unreachable: .errorUnreachable
        case .unauthorized, .upgradeRequired: nil
        case .tooManyAttempts, .server: .errorServerError
        }
    }
}
