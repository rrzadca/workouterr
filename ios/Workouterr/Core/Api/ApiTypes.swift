import Foundation

/// A type of the API's contract. `ContractTests` compares each one with the schema of that name in
/// `contracts/openapi/workouterr.json`: a new type goes on its list.
nonisolated protocol ContractType {
    associatedtype CodingKeys: CodingKey, CaseIterable
    static var schemaName: String { get }
}

nonisolated struct LoginRequest: Encodable, ContractType {
    static let schemaName = "LoginRequest"
    static let emailMaxLength = 256

    var email: String
    var password: String

    enum CodingKeys: String, CodingKey, CaseIterable {
        case email, password
    }
}

nonisolated struct CurrentUser: Decodable, Equatable, Identifiable, ContractType {
    static let schemaName = "CurrentUserResponse"

    var id: UUID
    var email: String
    var isDemo: Bool?
    /// An ISO date (`2026-12-27`), so the order of the texts is the order of the dates.
    var acceptedTermsVersion: String?

    enum CodingKeys: String, CodingKey, CaseIterable {
        case id, email, isDemo, acceptedTermsVersion
    }
}

nonisolated enum Language: String, Decodable, CaseIterable {
    case english = "en"
    case polish = "pl"
}

nonisolated enum Theme: String, Decodable, CaseIterable {
    case light, dark
}

/// The settings the app uses. The others (sound, body details) are left out until a feature needs them.
nonisolated struct AccountSettings: Decodable, Equatable, ContractType {
    static let schemaName = "SettingsResponse"

    var language: Language
    /// Null until the user first picks a theme on the web: the device's applies.
    var theme: Theme?

    enum CodingKeys: String, CodingKey, CaseIterable {
        case language, theme
    }
}
