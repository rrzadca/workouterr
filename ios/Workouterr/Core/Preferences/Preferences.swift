import SwiftUI

/// The language and the theme on screen: the account's, copied to the device for the login page and the next start.
/// Before the first login they are the device's.
@Observable
final class Preferences {
    private static let languageKey = "language"
    private static let themeKey = "theme"

    private(set) var language: Language
    /// Null follows the device's theme.
    private(set) var theme: Theme?

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard, deviceLanguages: [String] = Locale.preferredLanguages) {
        self.defaults = defaults
        language =
            defaults.string(forKey: Self.languageKey).flatMap(Language.init)
            ?? Self.deviceLanguage(deviceLanguages)
        theme = defaults.string(forKey: Self.themeKey).flatMap(Theme.init)
    }

    var locale: Locale {
        Locale(identifier: language.rawValue)
    }

    var colorScheme: ColorScheme? {
        switch theme {
        case .light: .light
        case .dark: .dark
        case nil: nil
        }
    }

    func use(_ settings: AccountSettings) {
        language = settings.language
        theme = settings.theme
        defaults.set(language.rawValue, forKey: Self.languageKey)
        // Null removes the copy that an earlier account may have left.
        defaults.set(theme?.rawValue, forKey: Self.themeKey)
    }

    private static func deviceLanguage(_ deviceLanguages: [String]) -> Language {
        let code = deviceLanguages.first.flatMap { Locale(identifier: $0).language.languageCode?.identifier }
        return code.flatMap(Language.init) ?? .english
    }
}
